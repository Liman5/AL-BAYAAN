# AL-BAYAAN pour Android

Portail scolaire Android léger. Utilise le site AL-BAYAAN officiel avec les mêmes comptes et les mêmes données. Il ne remplace pas le terminal QR de présence. Une connexion est nécessaire ; la saisie hors ligne et les notifications push ne sont pas incluses.

- Application : `org.albayaan.ecole`, Android 7 ou plus récent.
- Compilation : JDK, Android SDK Platform 35, Build Tools 35.0.0 et zip. Exécuter `./build.sh` ; indiquer `ANDROID_SDK_ROOT`, `ALBAYAAN_KEYSTORE` et `ALBAYAAN_KEYSTORE_PASS`.
- Les mises à jour doivent être signées avec le même keystore privé (alias `albayaan-portal`). Ne jamais inclure ce fichier ou son mot de passe dans Git, dans les fichiers publics ou dans l’APK.
- Aucun accès Android aux contacts, à la caméra ou au microphone n'est exigé. Les liens hors du site s'ouvrent dans une application externe après une action de l'utilisateur.

## Bouton « Installer l’application »

Le site propose le téléchargement Android sur l’accueil, à la connexion et dans les menus des espaces Enseignant et Administration. Une invitation légère peut aussi s’afficher dans ces deux espaces sur Android. Le fichier signé doit être livré à `public/downloads/al-bayaan.apk`. Le terminal QR garde son propre APK et son lien d’installation séparé.

## Imprimer un relevé de présence (1.1.0+)

Dans l’aperçu du relevé, « Imprimer » ouvre le panneau d’impression Android. Choisissez une imprimante ou « Enregistrer au format PDF », selon les options proposées par Android. Le portail ne téléverse pas le relevé lors de cette action. Pour les autres exports, privilégier le site dans Chrome ou sur ordinateur.

Le portail annonce sa capacité d’impression avec `ALBAYAAN-NativePrint/1`. Il consomme le lien exact `/__native/print-attendance` seulement après une action de l’utilisateur dans une page du portail, sans navigation vers un autre site et sans pont JavaScript.

## Version 1.2.0

- L’icône reprend le logo officiel du site, conservé dans l’APK, sans dépendre d’une image distante au démarrage.
- L’APK déclare le lien entre l’origine officielle et le paquet `org.albayaan.ecole` pour les navigateurs Android compatibles. Les invitations sont aussi masquées dans le portail natif. Si un navigateur ne sait pas vérifier l’installation, « Déjà installée » permet de masquer l’invitation sur cet appareil.
- L’application ouvre la reprise de session sur le site officiel. Les cookies WebView sont enregistrés lorsque l’application passe en arrière-plan ; les mots de passe ne sont pas mémorisés par le portail.

### Mise à jour obligatoire

Le minimum du **portail** Android est publié dans `lib/androidPortalRelease.ts`. Pour une nouvelle version obligatoire, incrémenter le `versionCode` du manifeste, aligner le `versionName` et le marqueur `ALBAYAAN-Android/x.y.z` de la WebView, signer avec la même clé et vérifier le certificat ainsi que la version de `public/downloads/al-bayaan.apk`. Publier le fichier, `minimum` et `latest` dans le **même déploiement**, après vérification des métadonnées de l’APK et de l’URL sur la préversion. Vérifier avec les deux versions que seule l’ancienne voit l’écran obligatoire. Versionner le lien par `?v=` évite un téléchargement mis en cache sous l’ancienne version.

Le portail vérifie aussi le minimum dès qu’il reprend au premier plan et chaque minute lorsqu’il est visible. Une version déjà ouverte sur un écran chargé **avant** ce déploiement ne peut recevoir le nouveau contrôle côté client qu’au prochain chargement ; les routes protégées et l’API du site bloquent dès qu’elles reçoivent une requête de l’ancien portail. L’écran obligatoire requiert le réseau. Ce contrôle distingue les versions du portail, mais n’est ni un contrôle de sécurité de l’API, ni une mesure de gestion du terminal QR.
