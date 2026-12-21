# Stockage des images publiques d’AL-BAYAAN

## Contrat

- Écran « Images du site » : un administrateur actif et authentifié choisit un fichier JPEG/PNG/WebP. Le navigateur recadre et compresse le fichier. Le serveur valide le fichier et l’écrit dans Cloudflare R2 sans envoyer le binaire à Supabase, puis publie uniquement sa référence URL.
- Objets publics : `site-images-v1/assets/<slot>-<uuid>.<ext>`. La carte des références est `site-images-v1/config/overrides.json`. L’URL même origine `/api/site-images/file/<fichier>` ne sait lire que le préfixe public. Les objets immuables sont mis en cache ; la carte est lue sans cache pour afficher les changements immédiatement.
- Laissez le bucket R2 privé (ni `r2.dev` ni domaine de bucket public). Le préfixe des portraits de personnel est distinct et n’est jamais exposé par la route publique des images du site. Les variables `R2_*` restent des secrets serveur.
- Lecture historique : si aucun objet R2 correspondant n’existe, le code lit l’ancien fichier de l’application, s’il existe. En production, une absence de configuration ou un échec R2 empêche une nouvelle publication ; il n’y a pas d’enregistrement éphémère sur Vercel ni de remplacement des références par une carte vide.
- Les photos importées destinées au public doivent respecter les autorisations de publication, en particulier celles concernant des élèves. Les portraits et dossiers scolaires n’appartiennent pas à ce module.

## Reprise des images publiques existantes

1. Sauvegarder la carte actuelle (GET `/api/site-images`) et l’inventaire des références du dépôt. Distinguer les surcharges des images par défaut, encore externes même lorsque la carte est vide.
2. Pour chaque image publique validée, relever sa source et ses emplacements. Récupérer seulement les images dont les droits de republication ont été confirmés, contrôler le format, le rendu et la taille. Le même fichier peut servir à plusieurs emplacements : il n’est pas nécessaire de le réimporter pour chaque référence.
3. Importer dans le préfixe public via la route d’upload authentifiée et vérifier le nouvel objet par son URL de lecture avant de toucher à la carte. Vérifier l’aperçu mobile et le résultat publié, puis enregistrer la totalité de la nouvelle carte en conservant les emplacements non concernés. En cas de panne, garder ou rétablir la carte sauvegardée. Ne pas supprimer les anciennes ressources lors de la bascule.
4. Tester sur Vercel qu’un redéploiement conserve la carte et qu’un visiteur peut lire les nouveaux fichiers, alors qu’une écriture sans session est refusée. Les fichiers historiques du dépôt ou de l’ancien hébergeur ne sont supprimés qu’après validation de toutes les références et approbation explicite.

## Portraits scolaires : chantier distinct

Le téléversement des portraits du personnel utilise déjà R2 quand il est configuré. La base reçoit les champs de référence `teacher_profiles.photo_url` et `users.avatar_url`, pas les binaires de ce flux. L’URL historique des portraits et les fichiers importés du dépôt ne sont pas modifiés par ce lot.

Avant toute migration privée : sauvegarder et inventorier uniquement les références exactes, choisir un bucket privé et une lecture côté serveur avec contrôle d’autorisation pour les rôles/terminaux légitimes, copier sans supprimer, vérifier chaque taille/empreinte SHA-256 puis basculer les seules références confirmées. Recetter les cartes PDF, le portrait de profil et le terminal avant retrait éventuel des fichiers historiques, sans publier d’URL publique de bucket ni de données d’identité.
