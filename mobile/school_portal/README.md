# AL-BAYAAN pour Android

Portail scolaire Android léger. Utilise le site AL-BAYAAN officiel avec les mêmes comptes et les mêmes données. Il ne remplace pas le terminal QR de présence. Une connexion est nécessaire ; la saisie hors ligne et les notifications push ne sont pas incluses.

- Application : `org.albayaan.ecole`, Android 7 ou plus récent.
- Compilation : JDK, Android SDK Platform 35, Build Tools 35.0.0 et zip. Exécuter `./build.sh` ; indiquer `ANDROID_SDK_ROOT`, `ALBAYAAN_KEYSTORE` et `ALBAYAAN_KEYSTORE_PASS`.
- Les mises à jour doivent être signées avec le même keystore privé (alias `albayaan-portal`). Ne jamais inclure ce fichier ou son mot de passe dans Git, dans les fichiers publics ou dans l’APK.
- Aucun accès Android aux contacts, à la caméra ou au microphone n'est exigé. Les liens hors du site s'ouvrent dans une application externe après une action de l'utilisateur.

## Bouton « Installer l’application »

Le site affiche un lien de téléchargement Android sur l’accueil et la connexion, sans attendre de requête de vérification. Le fichier et le bouton sont livrés ensemble. Il ne montre pas le bouton dans l’APK déjà installé. Le fichier signé doit être livré à `public/downloads/al-bayaan.apk`. Le terminal QR garde son propre APK et son lien d’installation séparé.

## Imprimer un relevé de présence (1.1.0+)

Dans l’aperçu du relevé, « Imprimer » ouvre le panneau d’impression Android. Choisissez une imprimante ou « Enregistrer au format PDF », selon les options proposées par Android. Le portail ne téléverse pas le relevé lors de cette action. Pour les autres exports, privilégier le site dans Chrome ou sur ordinateur.

Le portail annonce sa capacité d’impression avec `ALBAYAAN-NativePrint/1`. Il consomme le lien exact `/__native/print-attendance` seulement après une action de l’utilisateur dans une page du portail, sans navigation vers un autre site et sans pont JavaScript.
