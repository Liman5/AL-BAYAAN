# AL-BAYAAN pour Android

Portail scolaire Android léger. Utilise le site AL-BAYAAN officiel avec les mêmes comptes et les mêmes données. Il ne remplace pas le terminal QR de présence. Une connexion est nécessaire ; la saisie hors ligne, les notifications push et les exports PDF dans l'appli ne sont pas inclus. Pour ces exports, privilégier le site dans Chrome ou sur ordinateur.

- Application : `org.albayaan.ecole`, Android 7 ou plus récent.
- Compilation : JDK, Android SDK Platform 35, Build Tools 35.0.0 et zip. Exécuter `./build.sh` ; indiquer `ANDROID_SDK_ROOT`, `ALBAYAAN_KEYSTORE` et `ALBAYAAN_KEYSTORE_PASS`.
- Les mises à jour doivent être signées avec le même keystore privé (alias `albayaan-portal`). Ne jamais inclure ce fichier ou son mot de passe dans Git, dans les fichiers publics ou dans l’APK.
- Aucun accès Android aux contacts, à la caméra ou au microphone n'est exigé. Les liens hors du site s'ouvrent dans une application externe après une action de l'utilisateur.

## Bouton « Installer l’application »

Le site affiche un lien de téléchargement Android sur l’accueil et la connexion, sans attendre de requête de vérification. Le fichier et le bouton sont livrés ensemble. Il ne montre pas le bouton dans l’APK déjà installé. Le fichier signé doit être livré à `public/downloads/al-bayaan.apk`. Le terminal QR garde son propre APK et son lien d’installation séparé.
