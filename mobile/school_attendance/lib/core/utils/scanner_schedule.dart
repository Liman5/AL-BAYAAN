import 'dart:convert';

import 'app_time.dart';

const scannerSessions = ['morning', 'afternoon', 'evening'];
const scannerSessionLabels = {
  'morning': 'Matin',
  'afternoon': 'Après-midi',
  'evening': 'Soir',
};

class ScannerWindow {
  const ScannerWindow({required this.start, required this.lateAfter});

  final String start;
  final String lateAfter;

  ScannerWindow withTimes({String? start, String? lateAfter}) => ScannerWindow(
      start: start ?? this.start, lateAfter: lateAfter ?? this.lateAfter);

  Map<String, String> toJson() => {'start': start, 'lateAfter': lateAfter};

  static const presets = {
    'morning': ScannerWindow(start: '07:00', lateAfter: '07:30'),
    'afternoon': ScannerWindow(start: '13:30', lateAfter: '14:00'),
    'evening': ScannerWindow(start: '17:00', lateAfter: '17:30'),
  };
}

String? scannerScheduleError(Map<String, ScannerWindow> windows) {
  if (windows.isEmpty) return 'Activez au moins une session.';
  if (windows.keys.any((key) => !scannerSessions.contains(key))) {
    return 'Session inconnue.';
  }
  int? previousLate;
  for (final slot in scannerSessions) {
    final window = windows[slot];
    if (window == null) continue;
    final start = AppTime.parseHhMm(window.start);
    final late = AppTime.parseHhMm(window.lateAfter);
    final label = scannerSessionLabels[slot];
    if (start == null || late == null || start >= late) {
      return '$label : l’ouverture doit précéder le début des retards.';
    }
    if (previousLate != null && start <= previousLate) {
      return '$label : l’ouverture doit suivre le seuil de retard de la session précédente.';
    }
    previousLate = late;
  }
  return null;
}

Map<String, ScannerWindow>? parseScannerSchedule(Object? raw) {
  if (raw == null) return null;
  try {
    final value = raw is String ? jsonDecode(raw) : raw;
    if (value is! Map<String, dynamic>) return null;
    final result = <String, ScannerWindow>{};
    for (final entry in value.entries) {
      final slot = entry.value;
      if (slot is! Map<String, dynamic> ||
          slot['start'] is! String ||
          slot['lateAfter'] is! String) {
        return null;
      }
      result[entry.key] = ScannerWindow(
        start: slot['start'] as String,
        lateAfter: slot['lateAfter'] as String,
      );
    }
    return scannerScheduleError(result) == null ? result : null;
  } on FormatException {
    return null;
  }
}

String serializeScannerSchedule(Map<String, ScannerWindow> windows) =>
    jsonEncode(windows.map((key, value) => MapEntry(key, value.toJson())));
