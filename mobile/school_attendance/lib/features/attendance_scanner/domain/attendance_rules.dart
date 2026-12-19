import '../../../core/database/app_database.dart';
import '../../../core/utils/app_time.dart';
import '../../../core/utils/scanner_schedule.dart';

/// Statut de présence calculé localement.
enum AttendanceStatus {
  present('present'),
  late('late');

  const AttendanceStatus(this.value);

  final String value;

  static AttendanceStatus fromValue(String value) {
    return value == late.value ? late : present;
  }
}

/// Règles de présence — entièrement configurables, jamais codées en dur.
class AttendanceRules {
  const AttendanceRules({
    required this.lateAfterMinutes,
    this.session = 'morning',
    this.schedule,
  });

  /// Construit les règles à partir des paramètres du terminal.
  factory AttendanceRules.fromSettings(TerminalSettings settings) {
    final minutes = AppTime.parseHhMm(settings.lateAfterTime) ?? 7 * 60 + 30;
    return AttendanceRules(
      lateAfterMinutes: minutes,
      session: scannerSessions.contains(settings.legacySession)
          ? settings.legacySession
          : 'morning',
      schedule: parseScannerSchedule(settings.sessionSchedules),
    );
  }

  /// Heure limite en minutes depuis minuit (ex. 07:30 → 450).
  final int lateAfterMinutes;
  final String session;
  final Map<String, ScannerWindow>? schedule;

  /// The most recently opened session owns a scan until the next opening.
  /// A historical single schedule retains compatibility with legacy scans.
  AttendanceRules? forTime(DateTime localNow) {
    final windows = schedule;
    if (windows == null) return this;
    final minutes = AppTime.minutesOfDay(localNow);
    AttendanceRules? active;
    for (final key in scannerSessions) {
      final window = windows[key];
      if (window == null || minutes < AppTime.parseHhMm(window.start)!) {
        continue;
      }
      active = AttendanceRules(
        lateAfterMinutes: AppTime.parseHhMm(window.lateAfter)!,
        session: key,
      );
    }
    return active;
  }

  /// Avant l'heure limite : présent. À partir de l'heure limite : en retard.
  AttendanceStatus statusFor(DateTime localNow) {
    final minutes = AppTime.minutesOfDay(localNow);
    return minutes >= lateAfterMinutes
        ? AttendanceStatus.late
        : AttendanceStatus.present;
  }
}
