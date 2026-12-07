import 'dart:io';

import 'package:dio/dio.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';

import '../../../app/config/app_config.dart';
import '../../../core/sync/sync_models.dart';
import 'staff_repository.dart';

/// Cache local des photos du personnel (celles des cartes d'identité).
///
/// La synchronisation descendante fournit l'URL **absolue** de la photo.
/// Elle est téléchargée une seule fois, stockée dans les documents de
/// l'application puis associée au membre (`photoLocalPath`), afin que le
/// scanner puisse afficher la photo même sans réseau.
class StaffPhotoService {
  StaffPhotoService(this._staff, {Dio? dio})
      : _dio = dio ??
            Dio(
              BaseOptions(
                connectTimeout: const Duration(seconds: 15),
                receiveTimeout: const Duration(seconds: 30),
                responseType: ResponseType.bytes,
              ),
            );

  final StaffRepository _staff;
  final Dio _dio;

  Future<Directory> photosDirectory() async {
    final documents = await getApplicationDocumentsDirectory();
    final directory = Directory(
      p.join(documents.path, AppConfig.staffPhotosFolder),
    );
    if (!await directory.exists()) {
      await directory.create(recursive: true);
    }
    return directory;
  }

  /// Télécharge les photos manquantes pour la liste reçue du serveur.
  /// Retourne le nombre de photos récupérées. N'échoue jamais.
  Future<int> syncPhotos(List<StaffSyncDto> staff) async {
    if (staff.isEmpty) return 0;

    final directory = await photosDirectory();
    var downloaded = 0;

    for (final dto in staff) {
      final url = dto.photoRemoteUrl;
      if (dto.staffCode.isEmpty || url == null || url.isEmpty) continue;

      final member = await _staff.findByCode(dto.staffCode);
      if (member == null) continue;

      final currentPath = member.photoLocalPath;
      if (currentPath != null &&
          currentPath.isNotEmpty &&
          await File(currentPath).exists()) {
        continue;
      }

      try {
        final response = await _dio.get<List<int>>(url);
        final bytes = response.data;
        if (bytes == null || bytes.isEmpty) continue;

        final safeCode = dto.staffCode.replaceAll(
          RegExp(r'[^A-Za-z0-9._-]'),
          '_',
        );
        final file = File(p.join(directory.path, '$safeCode.jpg'));
        await file.writeAsBytes(bytes, flush: true);
        await _staff.setPhotoPath(member.id, file.path);
        downloaded += 1;
      } catch (_) {
        // Photo indisponible : le scanner retombe sur les initiales.
      }
    }

    return downloaded;
  }

  /// Taille totale du cache local (octets) — affichage éventuel en admin.
  Future<int> storageBytes() async {
    try {
      final directory = await photosDirectory();
      var total = 0;
      await for (final entity in directory.list()) {
        if (entity is File) total += await entity.length();
      }
      return total;
    } catch (_) {
      return 0;
    }
  }
}
