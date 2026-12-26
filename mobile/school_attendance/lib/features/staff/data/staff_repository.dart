import 'package:drift/drift.dart';
import 'package:uuid/uuid.dart';

import '../../../core/database/app_database.dart';
import '../../../core/sync/sync_models.dart';

/// Accès local au personnel (enseignants + administration).
class StaffRepository {
  StaffRepository(this._db);

  final AppDatabase _db;

  Future<StaffMember?> findByQrToken(String token) async {
    final matches = await (_db.select(_db.staffMembers)
          ..where((t) => t.qrToken.equals(token)))
        .get();
    if (matches.length <= 1) return matches.firstOrNull;
    final active = matches.where((row) => row.isActive && !row.badgeRevoked);
    // Never arbitrarily pick between two active identities.
    if (active.length == 1 &&
        active.single.staffUuid != null &&
        matches.every((row) => row.staffUuid == active.single.staffUuid)) {
      return active.single;
    }
    throw const AmbiguousStaffBadgeException();
  }

  Future<StaffMember?> findByCode(String code) {
    return (_db.select(_db.staffMembers)
          ..where((t) => t.staffCode.equals(code)))
        .getSingleOrNull();
  }

  Future<int> countStaff() async {
    final count = _db.staffMembers.id.count();
    final row = await (_db.selectOnly(_db.staffMembers)..addColumns([count]))
        .getSingle();
    return row.read(count) ?? 0;
  }

  Stream<int> watchStaffCount() {
    final count = _db.staffMembers.id.count();
    return (_db.selectOnly(_db.staffMembers)..addColumns([count]))
        .map((row) => row.read(count) ?? 0)
        .watchSingle();
  }

  /// Applique la liste du personnel reçue d'AL-BAYAAN.
  ///
  /// - identifiant local conservé (aucun doublon) ;
  /// - photo locale jamais écrasée ;
  /// - badge révoqué → `badgeRevoked` (le scan est refusé), sans suppression.
  Future<int> applyServerStaff(
    List<StaffSyncDto> staff, {
    required DateTime syncedAt,
  }) async {
    return _db.transaction(() async {
      final rows = <StaffMembersCompanion>[];
      final revokedCodes = <String>[];
      final usable = staff.where((dto) => dto.staffCode.isNotEmpty).toList();
      final codeCounts = <String, int>{};
      final uuidCounts = <String, int>{};
      final tokenCounts = <String, int>{};
      for (final dto in usable) {
        codeCounts.update(dto.staffCode, (n) => n + 1, ifAbsent: () => 1);
        final uuid = dto.staffUuid;
        if (uuid != null && uuid.isNotEmpty) {
          uuidCounts.update(uuid, (n) => n + 1, ifAbsent: () => 1);
        }
        if (dto.qrToken.isNotEmpty) {
          tokenCounts.update(dto.qrToken, (n) => n + 1, ifAbsent: () => 1);
        }
      }

      for (final dto in usable) {
        // Duplicate keys within the response must never assign a badge
        // arbitrarily. A valid server snapshot has distinct codes and tokens.
        if (codeCounts[dto.staffCode] != 1 ||
            (dto.qrToken.isNotEmpty && tokenCounts[dto.qrToken] != 1)) {
          throw const AmbiguousStaffBadgeException();
        }
        final uuid = dto.staffUuid;
        final sameIdentity =
            uuid != null && uuid.isNotEmpty && uuidCounts[uuid] == 1;
        final exact = await (_db.select(_db.staffMembers)
              ..where((t) => t.staffCode.equals(dto.staffCode)))
            .get();
        if (exact.any((row) =>
            row.staffUuid != null && uuid != null && row.staffUuid != uuid)) {
          throw const AmbiguousStaffBadgeException();
        }

        if (dto.qrToken.isEmpty) {
          revokedCodes.add(dto.staffCode);
          if (sameIdentity) {
            // Revocation applies to the immutable user, including old aliases.
            await (_db.update(_db.staffMembers)
                  ..where((t) => t.staffUuid.equals(uuid!)))
                .write(StaffMembersCompanion(
              isActive: const Value(false),
              badgeRevoked: const Value(true),
              updatedAt: Value(syncedAt),
            ));
          }
          continue;
        }

        // Older versions created staff_members without unique indexes. They
        // may have kept an old matricule for this same immutable server user.
        // Update the canonical row, quarantine only aliases with proven same
        // identity, and preserve all attendance and unsent queue entries.
        final aliases = sameIdentity
            ? await (_db.select(_db.staffMembers)
                  ..where((t) => t.staffUuid.equals(uuid!)))
                .get()
            : const <StaffMember>[];
        if (exact.length > 1 && !sameIdentity) {
          throw const AmbiguousStaffBadgeException();
        }
        if (exact.length > 1 && exact.any((row) => row.staffUuid != uuid)) {
          throw const AmbiguousStaffBadgeException();
        }
        final existing = exact.isNotEmpty ? exact.first : null;
        for (final alias in aliases) {
          if (alias.id == existing?.id) continue;
          // A former alias is retained for safety, but its badge cannot scan.
          // The reserved prefix is outside the valid QR token alphabet.
          final retiredCode = alias.staffCode == dto.staffCode
              ? '!retired:${alias.id}'
              : alias.staffCode;
          await (_db.update(_db.staffMembers)
                ..where((t) => t.id.equals(alias.id)))
              .write(StaffMembersCompanion(
            staffCode: Value(retiredCode),
            qrToken: Value('!retired:${alias.id}'),
            isActive: const Value(false),
            badgeRevoked: const Value(true),
            updatedAt: Value(syncedAt),
          ));
        }
        final naturalId = 'staff-${dto.staffCode}';
        final occupied = await (_db.select(_db.staffMembers)
              ..where((t) => t.id.equals(naturalId)))
            .getSingleOrNull();
        rows.add(StaffMembersCompanion.insert(
          id: existing?.id ??
              (occupied == null ? naturalId : 'staff-${const Uuid().v4()}'),
          staffUuid: Value(dto.staffUuid),
          staffCode: dto.staffCode,
          firstName: Value(dto.firstName),
          lastName: Value(dto.lastName),
          staffType: Value(dto.staffType),
          roleLabel: Value(dto.roleLabel),
          photoRemoteUrl: Value(dto.photoRemoteUrl),
          qrToken: dto.qrToken,
          isActive: Value(dto.isActive),
          badgeRevoked: Value(dto.badgeRevoked),
          updatedAt: syncedAt,
          lastSyncedAt: Value(syncedAt),
        ));
      }

      if (rows.isNotEmpty) {
        await _db.batch((batch) {
          batch.insertAllOnConflictUpdate(_db.staffMembers, rows);
        });
      }
      if (revokedCodes.isNotEmpty) {
        await deactivateStaffByCodes(revokedCodes, badgeRevoked: true);
      }
      await _db.ensureStaffIndexes();
      return rows.length;
    });
  }

  /// Désactive des membres du personnel (sortie, badge révoqué).
  Future<int> deactivateStaffByCodes(
    List<String> codes, {
    bool badgeRevoked = false,
  }) async {
    if (codes.isEmpty) return 0;
    var updated = 0;
    for (final code in codes) {
      updated += await (_db.update(_db.staffMembers)
            ..where((t) => t.staffCode.equals(code)))
          .write(
        StaffMembersCompanion(
          isActive: const Value(false),
          badgeRevoked: Value(badgeRevoked),
          updatedAt: Value(DateTime.now().toUtc()),
        ),
      );
    }
    return updated;
  }

  Future<int> deleteAllStaff() => _db.delete(_db.staffMembers).go();

  /// Liste complète du personnel synchronisé (photos incluses).
  Future<List<StaffMember>> listStaff() => _db.select(_db.staffMembers).get();

  /// Enregistre le chemin local de la photo (cache hors ligne).
  Future<void> setPhotoPath(String id, String path) async {
    await (_db.update(_db.staffMembers)..where((t) => t.id.equals(id)))
        .write(StaffMembersCompanion(photoLocalPath: Value(path)));
  }
}

/// Ambiguous local identity or server roster: never guess which person scanned.
class AmbiguousStaffBadgeException implements Exception {
  const AmbiguousStaffBadgeException();
}
