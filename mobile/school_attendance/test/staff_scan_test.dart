import 'dart:io';
import 'package:drift/drift.dart' show Value;
import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:school_attendance/core/database/app_database.dart';
import 'package:school_attendance/core/sync/sync_models.dart';
import 'package:school_attendance/core/utils/app_time.dart';
import 'package:school_attendance/features/attendance_scanner/data/attendance_repository.dart';
import 'package:school_attendance/features/attendance_scanner/domain/scan_outcome.dart';
import 'package:school_attendance/features/attendance_scanner/domain/scan_service.dart';
import 'package:school_attendance/features/staff/data/staff_repository.dart';
import 'package:school_attendance/features/students/data/student_repository.dart';
import 'package:school_attendance/features/sync/data/log_repository.dart';
import 'package:school_attendance/features/terminal_settings/data/settings_repository.dart';

class MutableClock implements Clock {
  DateTime value = DateTime(2026, 12, 19, 7, 15);

  @override
  DateTime now() => value;
}

/// Pointage des **enseignants et de l'administration** (badge QR).
void main() {
  late AppDatabase db;
  late StaffRepository staff;
  late ScanService service;
  late MutableClock clock;
  late SettingsRepository settings;

  setUp(() async {
    db = AppDatabase(NativeDatabase.memory());
    staff = StaffRepository(db);
    settings = SettingsRepository(db);
    clock = MutableClock();
    await settings.ensureSettings();

    service = ScanService(
      database: db,
      students: StudentRepository(db),
      staff: staff,
      attendance: AttendanceRepository(db),
      settings: settings,
      logs: LogRepository(db),
      clock: clock,
    );
  });

  tearDown(() async {
    await db.close();
  });

  Future<void> addStaff({
    String code = 'ENS-0001',
    String token = 'STAFF-TOKEN-0001-ABCDEF',
    bool isActive = true,
    bool revoked = false,
  }) async {
    await staff.applyServerStaff(
      [
        StaffSyncDto(
          staffCode: code,
          qrToken: token,
          staffUuid: 'user-$code',
          firstName: 'Mariam',
          lastName: 'Diallo',
          staffType: 'teacher',
          roleLabel: 'Enseignant · Mathématiques',
          isActive: isActive,
          badgeRevoked: revoked,
        ),
      ],
      syncedAt: DateTime.utc(2026, 11, 27),
    );
  }

  test('un enseignant est identifié par son badge', () async {
    await addStaff();

    final outcome = await service.handleRawQr('STAFF-TOKEN-0001-ABCDEF');

    expect(outcome.type, ScanResultType.success);
    expect(outcome.staff, isNotNull);
    expect(outcome.staff!.firstName, 'Mariam');
    expect(outcome.staff!.roleLabel, contains('Mathématiques'));
    expect(outcome.record, isNotNull);
    expect(outcome.record!.personType, 'staff');
    expect(outcome.record!.studentCode, 'ENS-0001');
  });

  test('un second scan le même jour est un doublon', () async {
    await addStaff();

    await service.handleRawQr('STAFF-TOKEN-0001-ABCDEF');
    final second = await service.handleRawQr('STAFF-TOKEN-0001-ABCDEF');

    expect(second.type, ScanResultType.alreadyRegistered);
    expect(second.staff, isNotNull);
    expect(await db.select(db.attendanceRecords).get(), hasLength(1));
  });

  test('un badge du personnel révoqué est refusé', () async {
    await addStaff(revoked: true);

    final outcome = await service.handleRawQr('STAFF-TOKEN-0001-ABCDEF');
    expect(outcome.type, ScanResultType.badgeRevoked);
    expect(await db.select(db.attendanceRecords).get(), isEmpty);
  });

  test('un membre du personnel désactivé est refusé', () async {
    await addStaff(isActive: false);

    final outcome = await service.handleRawQr('STAFF-TOKEN-0001-ABCDEF');
    expect(outcome.type, ScanResultType.inactiveStudent);
    expect(await db.select(db.attendanceRecords).get(), isEmpty);
  });

  test('le pointage du personnel est mis en file de synchronisation', () async {
    await addStaff();
    await service.handleRawQr('STAFF-TOKEN-0001-ABCDEF');

    final queue = await db.select(db.syncQueue).get();
    expect(queue, hasLength(1));
    expect(queue.single.payloadJson, contains('"personType":"staff"'));
    expect(queue.single.payloadJson, contains('ENS-0001'));
  });

  test('un même enseignant peut pointer hors ligne au matin et au soir',
      () async {
    await addStaff();
    await settings.applyServerConfig(ScannerConfigDto.fromJson({
      'session_schedules': {
        'morning': {'start': '07:00', 'lateAfter': '07:30'},
        'evening': {'start': '17:00', 'lateAfter': '17:30'},
      },
    }));
    // Une réponse plus ancienne, sans le champ, n’efface pas les horaires.
    await settings.applyServerConfig(const ScannerConfigDto());
    expect((await settings.current()).sessionSchedules, isNotNull);

    clock.value = DateTime(2026, 12, 19, 6, 59);
    final early = await service.handleRawQr('STAFF-TOKEN-0001-ABCDEF');
    expect(early.type, ScanResultType.sessionNotOpen);
    expect(await db.select(db.syncQueue).get(), isEmpty);

    clock.value = DateTime(2026, 12, 19, 7, 15);
    final first = await service.handleRawQr('STAFF-TOKEN-0001-ABCDEF');
    expect(first.record?.session, 'morning');
    expect(first.record?.attendanceStatus, 'present');

    clock.value = DateTime(2026, 12, 19, 13, 30);
    final noon = await service.handleRawQr('STAFF-TOKEN-0001-ABCDEF');
    expect(noon.type, ScanResultType.alreadyRegistered);

    clock.value = DateTime(2026, 12, 19, 17, 30);
    final second = await service.handleRawQr('STAFF-TOKEN-0001-ABCDEF');
    expect(second.record?.session, 'evening');
    expect(second.record?.attendanceStatus, 'late');

    final duplicate = await service.handleRawQr('STAFF-TOKEN-0001-ABCDEF');
    expect(duplicate.type, ScanResultType.alreadyRegistered);
    final queue = await db.select(db.syncQueue).get();
    expect(queue, hasLength(2));
    expect(queue.map((row) => row.payloadJson),
        contains(contains('"session":"evening"')));
  });

  test('legacy duplicate badge after matricule changes is repaired safely',
      () async {
    // The v6 upgrade created staff_members but not its unique indexes.
    await db.customStatement('DROP INDEX IF EXISTS idx_staff_qr_token');
    await db.customStatement('DROP INDEX IF EXISTS idx_staff_code');
    const token = 'SYNTHETIC-TOKEN-013';
    const identity = 'synthetic-user-013';
    for (final code in ['OLD-013', 'NEW-013']) {
      await db.into(db.staffMembers).insert(StaffMembersCompanion.insert(
            id: 'staff-$code',
            staffCode: code,
            staffUuid: const Value(identity),
            qrToken: token,
            updatedAt: clock.value,
          ));
    }
    await addStaff(code: 'OTHER-014', token: 'SYNTHETIC-OTHER-014');

    final failed = await service.handleRawQr(token);
    expect(failed.type, ScanResultType.databaseError);
    expect(failed.message, contains('Plusieurs fiches'));
    final other = await service.handleRawQr('SYNTHETIC-OTHER-014');
    expect(other.type, ScanResultType.success);
    final originalQueue = await db.select(db.syncQueue).get();
    expect(originalQueue, hasLength(1));

    const roster = [
      StaffSyncDto(staffCode: 'NEW-013', qrToken: token, staffUuid: identity),
    ];
    for (var i = 0; i < 2; i++) {
      await staff.applyServerStaff(roster, syncedAt: clock.value);
    }
    final old = await staff.findByCode('OLD-013');
    expect(old?.isActive, false);
    expect(old?.badgeRevoked, true);
    expect(await db.select(db.syncQueue).get(), originalQueue);
    expect(await db.select(db.attendanceRecords).get(), hasLength(1));
    final indexes = await db
        .customSelect(
          "SELECT name FROM sqlite_master WHERE type='index' AND name LIKE 'idx_staff_%'",
        )
        .get();
    expect(
        indexes.map((r) => r.read<String>('name')).toSet(),
        containsAll(
            ['idx_staff_qr_token', 'idx_staff_code', 'idx_staff_name']));

    final accepted = await service.handleRawQr(token);
    expect(accepted.type, ScanResultType.success);
    expect(accepted.staff?.staffCode, 'NEW-013');
    expect(accepted.record?.studentUuid, identity);
    expect(await db.select(db.syncQueue).get(), hasLength(2));
    final second = await service.handleRawQr(token);
    expect(second.type, ScanResultType.alreadyRegistered);
  });

  test('renaming one staff badge on indexed database preserves old event',
      () async {
    const identity = 'synthetic-rename-001';
    const token = 'SYNTHETIC-RENAME-TOKEN';
    await staff.applyServerStaff(const [
      StaffSyncDto(staffCode: 'OLD-001', qrToken: token, staffUuid: identity),
    ], syncedAt: clock.value);
    final prior = await service.handleRawQr(token);
    expect(prior.type, ScanResultType.success);
    clock.value = clock.value.add(const Duration(days: 1));
    await staff.applyServerStaff(const [
      StaffSyncDto(staffCode: 'NEW-001', qrToken: token, staffUuid: identity),
    ], syncedAt: clock.value);
    final after = await service.handleRawQr(token);
    expect(after.type, ScanResultType.success);
    expect(after.staff?.staffCode, 'NEW-001');
    expect(after.record?.studentUuid, identity);
    expect(
        (await db.select(db.attendanceRecords).get()).map((r) => r.studentCode),
        containsAll(['OLD-001', 'NEW-001']));
    expect(await db.select(db.syncQueue).get(), hasLength(2));
  });

  test(
      'v5 database upgrade creates missing staff indexes and preserves history',
      () async {
    final dir = await Directory.systemTemp.createTemp('albayaan-migration-');
    final file = File('${dir.path}/terminal.sqlite');
    final previous = AppDatabase(NativeDatabase(file));
    try {
      // Create current schema, then roll back only the schema additions of
      // v6/v7, yielding a genuine v5-compatible SQLite structure on disk.
      await SettingsRepository(previous).ensureSettings();
      await previous.into(previous.attendanceRecords).insert(
            AttendanceRecordsCompanion.insert(
              id: 'historical-event',
              studentId: 'synthetic-student',
              studentCode: 'STUDENT-001',
              scannedAtUtc: clock.value.toUtc(),
              localDate: '2026-12-19',
              localMinutes: 435,
              attendanceStatus: 'present',
              terminalId: 'test-terminal',
              createdAt: clock.value.toUtc(),
            ),
          );
      await previous.customStatement('DROP TABLE staff_members');
      await previous.customStatement(
        'ALTER TABLE attendance_records DROP COLUMN person_type',
      );
      await previous.customStatement(
        'ALTER TABLE settings DROP COLUMN session_schedules',
      );
      await previous.customStatement(
        'ALTER TABLE settings DROP COLUMN legacy_session',
      );
      await previous.customStatement('PRAGMA user_version=5');
    } finally {
      await previous.close();
    }
    final upgraded = AppDatabase(NativeDatabase(file));
    try {
      final history = await upgraded.select(upgraded.attendanceRecords).get();
      expect(history.single.id, 'historical-event');
      expect(history.single.personType, 'student');
      final indexes = await upgraded
          .customSelect(
            "SELECT name FROM sqlite_master WHERE type='index' AND name LIKE 'idx_staff_%'",
          )
          .get();
      expect(
          indexes.map((r) => r.read<String>('name')).toSet(),
          containsAll(
              ['idx_staff_qr_token', 'idx_staff_code', 'idx_staff_name']));
    } finally {
      await upgraded.close();
      await dir.delete(recursive: true);
    }
  });

  test('un token inconnu reste refusé', () async {
    final outcome = await service.handleRawQr('TOTALLY-UNKNOWN-TOKEN');
    expect(outcome.type, ScanResultType.studentNotFound);
  });
}
