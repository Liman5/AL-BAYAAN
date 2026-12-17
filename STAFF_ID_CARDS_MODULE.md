# Module « Cartes d'identité » — AL-BAYAAN

Cartes CR80 (85,6 × 54 mm) du personnel : fond fourni par l'école + données lues en base,
recto/verso côte à côte, impression A4 (4 personnes par page).

## 1. Base de données

Migrations à exécuter une seule fois (scripts rejouables) :

```bash
npm run db:sql prisma/sql/32-staff-id-cards.sql        # colonnes de la carte
npm run db:sql prisma/sql/35-staff-card-cleanup.sql    # nouveau format d'ID (et nettoyage)
```

La migration 32 ajoute à `teacher_profiles` :

| Colonne         | Type          | Rôle                                                          |
| --------------- | ------------- | ------------------------------------------------------------- |
| `id_number`     | TEXT          | numéro d'ID imprimé (`ALBYN-TCHR-001`) — **clé unique**        |
| `date_of_birth` | DATE          | date de naissance imprimée (JJ/MM/AAAA)                       |
| `profession`    | TEXT          | profession imprimée                                           |
| `address`       | TEXT          | adresse imprimée                                              |
| `staff_role`    | TEXT          | `teacher` (fond `recto_teacher.png`) ou `headmaster`           |
| `photo_url`     | TEXT          | photo servie par `/api/staff-cards/photo/<fichier>`           |

La migration 35 supprime la table `staff_card_settings` (les mentions du verso sont dans
l'image) et convertit les anciens numéros `ALBYN/TCHR/25/02` → `ALBYN-TCHR-002`.

Le sexe utilise la colonne existante `teacher_profiles.gender` (`M` / `F`) et le téléphone
la colonne `users.phone`.

### Cadre photo (photo sous un cadre PNG)

La photo n'est **plus** positionnée à partir de `photo_box` (valeurs du PDF d'origine,
fausses pour le modèle). Sur le **recto**, trois couches sont empilées :

1. le fond (`recto_teacher.png` / `recto_headmaster.png`) ;
2. la photo dans une fenêtre **sans arrondi** (`.card-photo` dans `app/globals.css`) :
   `left: 63.8% ; top: 33.8% ; width: 29.2% ; height: 51.8% ; overflow: hidden`,
   avec `object-fit: cover` + `object-position: center top` (jamais d'étirement) ;
3. **par-dessus**, `photo_frame.png` (bordure verte, coins arrondis, intérieur transparent)
   sur toute la carte, en `pointer-events: none` (`.card-photo-frame`).

C'est donc le cadre qui masque les bords de la photo et crée les coins arrondis : aucun
`border-radius` ni bordure n'est appliqué à la photo. Mesures du cadre fourni
(1215 × 765) : bordure de **18 px** uniforme, x 63,05 % → 93,66 %, y 32,68 % → 86,67 % ;
la fenêtre photo passe ~9 px sous le cadre → **aucun vide blanc possible**.

### Recadrage avant téléversement

Dans le formulaire « Modifier la carte » (administration ou espace enseignant), choisir une
photo ouvre d'abord un **cadre de recadrage** au format exact de la fenêtre photo de la carte :

- format portrait `CARD_PHOTO_ASPECT` ≈ **0,895:1** (fenêtre `63,8 / 33,8 / 29,2 / 51,8 %` de la
  carte) ; déplacement à la souris/au doigt + zoom (1× à 4×) + grille des tiers ;
- l'image exportée fait **600 × 670 px** (`CARD_PHOTO_OUTPUT_PX`, ≈ 600 dpi sur la carte) et est
  envoyée en JPEG après validation du cadre ;
- elle remplit donc exactement le cadre vert, **sans déformation ni second rognage**
  (`object-fit: cover` reste en secours pour les anciennes photos).

Composant : `components/staff-cards/staff-photo-cropper.tsx`.

### Stockage des photos : Cloudflare R2

`POST /api/staff-cards/photo/upload` écrit la photo :

1. dans **Cloudflare R2** dès que les variables `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`,
   `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME` sont définies (préfixe optionnel `R2_PHOTO_PREFIX`,
   défaut `staff-cards/`) — stockage **persistant**, indispensable sur un hébergement serverless
   où le disque est en lecture seule ;
2. sinon dans `data/staff-photos/` (développement local uniquement).

La signature AWS SigV4 est calculée sans dépendance ajoutée (`lib/r2.ts`, module `crypto`).
La lecture reste toujours `GET /api/staff-cards/photo/<fichier>` : la route cherche d'abord le
fichier local (photos importées), puis l'objet R2. Comme l'URL est de même origine que
l'application, le rendu canvas (PDF aplati) ne rencontre aucun blocage CORS.

En cas d'échec, la réponse JSON contient désormais la cause exacte (statut HTTP R2, code
d'erreur disque `EROFS`/`EACCES`, session admin expirée, etc.).

## 2. Import du personnel (rejouable, sans doublon)

```bash
npm run db:import-staff-cards                # import / complète les champs manquants
npm run db:import-staff-cards -- --dry-run   # simulation, aucune écriture
npm run db:import-staff-cards -- --overwrite # réécrit tout depuis la source
```

- Source : `data/staff-cards/teachers.json` (copie de `cartes-al-bayaan/teachers.json`).
- Clé d'idempotence : `id_number`. Un second passage ne crée aucun doublon ; par défaut il ne
  remplit que les champs vides, ce qui préserve les corrections saisies dans l'interface.
- Photos : copiées dans `data/staff-photos/` (stockage de la plateforme), servies par
  `/api/staff-cards/photo/<fichier>`.
- Si `DATABASE_URL` est présent dans `.env.local`, la migration 32 est appliquée
  automatiquement avant l'import.

### E-mails (absents du fichier d'origine)

`teachers.json` ne contient aucune adresse e-mail. L'import ne fabrique donc **aucun mot de
passe** : chaque personne reçoit une ligne `users` avec un e-mail provisoire
(`albyn-tchr-25-02@albayan.local`) et `password_hash = 'imported-no-login'`. Résultat : les
cartes existent et sont modifiables immédiatement, mais aucun compte de connexion n'est créé
(pas d'identifiants inventés).

Pour renseigner les vrais e-mails plus tard :

- dans **Administration → Cartes d'identité → Modifier**, un champ « E-mail du compte »
  apparaît (réservé à l'administration) ;
- ou mettez à jour `data/staff-cards/teachers.json` puis relancez
  `npm run db:import-staff-cards` (les champs vides sont complétés, jamais écrasés).

Une fois l'e-mail réel saisi, le compte de connexion peut être créé normalement (réinitialisation
de mot de passe / inscription), sans créer de doublon : le profil est déjà rattaché à cette ligne
`users`.

## 3. Fichiers statiques

| Chemin                                    | Contenu                                  |
| ----------------------------------------- | ---------------------------------------- |
| `public/staff-cards/templates/recto_teacher.png`   | fond recto enseignant            |
| `public/staff-cards/templates/recto_headmaster.png`| fond recto direction             |
| `public/staff-cards/templates/photo_frame.png`     | cadre vert (coins arrondis, intérieur transparent) posé sur la photo |
| `public/staff-cards/templates/verso.png`           | fond verso (identique à tous, « Academic Year » inclus) |
| `public/fonts/*.woff2`                    | Alfa Slab One, Poppins (400/500), League Spartan (hébergées localement) |
| `data/staff-photos/`                      | photos importées du personnel (les nouvelles photos partent dans Cloudflare R2) |
| `data/staff-cards/verso-avec-textes.png`  | ancien verso (sauvegarde, avec la date d'expiration) |

## 3 bis. Numéro d'ID automatique

Format : **`ALBYN-TCHR-001`**, `ALBYN-TCHR-002`, … (3 chiffres, tirets).

- `NNN` = **premier numéro libre** (`001`…`012` existent → le prochain est `013`).
- Attribué automatiquement :
  - à l'inscription d'un enseignant (`/api/auth/register`) ;
  - à la création d'un membre du personnel par l'administration
    (`POST /api/admin/staff-cards`, utilisé par « Ajouter Enseignant ») ;
  - à l'ouverture du module / de sa carte, pour tout profil encore sans numéro
    (`POST /api/admin/staff-cards/assign-ids`, idempotent).
- **Jamais de doublon** : index unique `uq_teacher_profiles_id_number` + nouvelle tentative
  avec le numéro suivant en cas de collision.
- Le numéro reste **modifiable à la main** dans le formulaire d'édition (administration).
- Correspondance 12 personnes d'origine (cf. `teachers.json`) :

| Ancien            | Nouveau           | Personne                |
| ----------------- | ----------------- | ----------------------- |
| `ALBYN/TCHR/25/01`| `ALBYN-TCHR-001`  | SEIDOU LIMAN (directeur)|
| `ALBYN/TCHR/25/02`| `ALBYN-TCHR-002`  | ABDOULFATAOU MOUMOUNI SEYBOU |
| …                 | …                 | …                       |
| `ALBYN/TCHR/25/12`| `ALBYN-TCHR-012`  | KOMLAN DEGBE            |

## 3 ter. Verso

Le verso est une image fournie par l'école : elle contient déjà
« Academic Year: 2026–2027 ». **Aucune date d'expiration** n'est affichée (les cartes peuvent
être renouvelées sans date). Rien n'est donc rendu par le code sur le verso, hormis le QR code.

## 3 quater. Téléphone : un ou deux numéros

Le recto affiche le premier numéro sur la ligne du libellé « MOBILE » ;
**un second numéro s'imprime automatiquement en dessous** (saisie :
deux numéros séparés par « / », « | », « ; », « , », un retour à la ligne
ou « et »).

| Cas | Corps | Ligne 1 | Ligne 2 | Numéro d'ID |
|---|---|---|---|---|
| 1 numéro | 5,3 pt | 117,3 pt | — | 128,5 pt |
| 2 numéros | 4,6 pt | 117,3 pt | 122 pt | 128,5 pt |

Le numéro d'ID **ne bouge jamais** : il reste aligné avec son libellé
« ID N° » du fond. Positions vérifiées au pixel dans Chrome
(libellé « MOBILE » 590→608 px, téléphone 1 = 589→606 px ;
libellé « ID N° » 646→675 px, ID 645→671 px ; 17 px d'air entre le
2ᵉ numéro et l'ID).

## 4. Interface

- **Administration** : menu « Cartes d'identité » (`/admin?page=id-cards`).
  Voit toutes les cartes, peut tout modifier (nom, date de naissance, sexe, profession,
  adresse, téléphone, numéro d'ID, rôle, photo).
- **Ajout d'un membre** : « Enseignants → Ajouter Enseignant » crée réellement le profil
  (API `POST /api/admin/staff-cards`) ; sa carte apparaît immédiatement avec un numéro d'ID
  généré. Les inscriptions d'enseignants (`/auth/register/teacher`) font de même.
- **Enseignant** : menu « Ma carte » (`/teacher/id-card`).
  Voit uniquement sa carte, peut corriger ses informations et sa photo. Le numéro d'ID
  et le rôle restent réservés à l'administration.
- **Modèle selon le rôle** : `staff_role = 'headmaster'` → `recto_headmaster.png`,
  tout autre rôle → `recto_teacher.png` (règle appliquée par `cardTemplateFor`).

## 5. Impression

- `@page { size: A4; margin: 0 }` + `print-color-adjust: exact` (voir `app/globals.css`).
- « Imprimer cette carte » : une personne (recto + verso).
- « Imprimer tout le personnel » : toutes les cartes affichées, 4 personnes par page,
  une ligne = recto + verso.
- Impression navigateur (aucun export PDF côté serveur). Le portail d'impression
  (`components/staff-cards/id-card-print.tsx`) masque le reste de l'application et attend
  le chargement des polices et des images avant d'appeler `window.print()`.

## 6. API

| Méthode | Route                              | Accès                         |
| ------- | ---------------------------------- | ----------------------------- |
| GET     | `/api/admin/staff-cards`           | administration (liste)        |
| POST    | `/api/admin/staff-cards`           | administration (création + ID auto) |
| PATCH   | `/api/admin/staff-cards`           | administration (tous champs)  |
| POST    | `/api/admin/staff-cards/assign-ids`| administration (numéros manquants) |
| GET     | `/api/teacher/id-card`             | enseignant (sa carte)         |
| PATCH   | `/api/teacher/id-card`             | enseignant (ses informations) |
| POST    | `/api/staff-cards/photo/upload`    | administration ou enseignant (photo recadrée → Cloudflare R2) |
| GET     | `/api/staff-cards/photo/[file]`    | lecture des photos (disque local puis R2) |

## 7. QR code (à brancher plus tard)
## 8. Export PDF « aplati » (imprimeur)

Deux boutons dans **Administration → Cartes d'identité** :

| Bouton | Contenu |
|---|---|
| **PDF aplati (cette carte)** | la personne sélectionnée (recto + verso) |
| **PDF aplati (tout le personnel)** | toutes les cartes affichées (filtres appliqués) |

Et un bouton **PDF aplati** dans **Badge personnel** (identique, QR du badge inclus).

### Ce que contient le fichier

- **une seule image par face** (recto / verso), rendue en `canvas` à **600 dpi**
  (2024 × 1275 px pour 85,6 × 54 mm) ;
- **le texte est dessiné dans l'image** (mêmes polices Poppins / Alfa Slab One /
  League Spartan, mêmes positions que l'aperçu), ainsi que la photo, le cadre vert
  `photo_frame.png` et, au verso, le QR et la ligne de contact ;
- **aucun texte éditable, aucune annotation, aucun champ de formulaire, aucun calque** ;
- mise en page **A4**, **4 personnes par page**, une ligne = recto + verso
  (marges 10 mm / 11 mm, écart 5 mm).

### Données toujours à jour

Avant chaque rendu, la liste est **rechargée depuis `/api/admin/staff-cards`**
(`cache: 'no-store'`) : une modification de nom, d'adresse, de profession, de
téléphone, de numéro d'ID ou de photo apparaît immédiatement dans le PDF.

### Contrôle automatique

`lib/cardPdfExport.ts` analyse le PDF produit juste après sa génération :

- nombre d'images **réellement dessinées** (`Do`) = nombre de faces ;
- aucun opérateur de texte (`BT`, `Tj`, `TJ`) dans les flux de contenu ;
- aucun `AcroForm`, `Widget` ni `Annots` ;
- si le contrôle échoue, le PDF est **régénéré en PNG** puis recontrôlé ;
  s'il échoue encore, **aucun fichier n'est enregistré** et un message explique
  le contrôle en échec.

### Vérifications effectuées (12/07/2026)

| Test | Résultat |
|---|---|
| 3 personnes (directeur + 2 enseignants), recto + verso | 6 images, 1 page A4, **1,8 Mo** |
| Contrôle interne | `images dessinées=6/6, texte=aucun, formulaires=aucun, annotations=aucune` |
| Contrôle **indépendant (pdf.js)** | `595,28 × 841,89 pt`, `images = 6`, **`textes = 0`**, `annotations = 0` |
| Modification d'une fiche (« Headmaster » → « HEADMASTER — TEST PDF 600 dpi ») puis réexport | la modification **apparaît dans l'image du PDF** |
| Version avec QR (badge) | 6 images distinctes, QR visible au verso, **2,8 Mo** |

PDF de test remis : `%USERPROFILE%\Downloads\AL-BAYAAN-cartes-test-aplati.pdf`,
`…-MODIFIE-aplati.pdf`, `…-QR-aplati.pdf`.

---

## 9. Ligne de contact du verso

Le verso imprimé (`public/staff-cards/templates/verso.png`) affiche désormais
**`+228 71 78 36 23 / +233 594225745`** puis l'e-mail de l'école, sur la même
ligne, sans chevauchement (l'e-mail commence à x ≈ 607 px, la ligne s'arrête à
x ≈ 592 px).

Pour changer un numéro plus tard (outils conservés) :

```powershell
node scripts/verso-contact-inpaint.cjs        # efface l'ancienne ligne (fond reconstruit)
powershell -File scripts/verso-contact-draw.ps1   # écrit la nouvelle ligne
```

Le script d'écriture utilise **Impact 32 px** (même style condensé que
l'original) ; la ligne est éditable en tête de `scripts/verso-contact-draw.ps1`
(`$text`). Sauvegardes : `data/staff-cards/verso-ancien-numero.png` (original) et
`data/staff-cards/verso-fond-vierge.png` (fond sans la ligne).

---

## 10. « Academic Year » et champs longs

### a) Année scolaire : plus dans l'image

Le texte **« Academic Year: 2026–2027 »** a été retiré de l'image du verso
(`scripts/verso-contact-inpaint.cjs` l'efface aussi). Il est désormais **dessiné
par le code**, à l'identique (même position, même taille, Poppins 700 10 pt),
à partir de l'**année scolaire active** de la plateforme :

- API admin : `/api/admin/staff-cards` → `academicYearName` ;
- API enseignant : `/api/teacher/id-card` → `academicYearName` ;
- rendu écran : composant `IdCardBack` (`academicYearLabel`) ;
- rendu PDF aplati : `buildFlatCardsPdf({ academicYearLabel })` (dessiné en canvas).

👉 Il suffit donc de changer l'année active dans **Administration → Années
scolaires** : toutes les cartes (aperçu, impression, PDF) affichent la nouvelle
année. **Aucune image à refaire.**

### b) Anti-débordement des champs longs

Un nom de profession ou une adresse trop longue ne passe plus sous la photo :

- **Réduction automatique** de la police jusqu'à 70 % du corps d'origine ;
- si cela ne suffit pas, **troncature propre avec « … »** ;
- limite : 28,4 % de la largeur de carte pour les champs, 42 % pour le numéro
  d'ID (`CARD_FIELD_MAX_WIDTH` / `CARD_ID_MAX_WIDTH` dans `lib/staffCards.ts`) ;
- le même comportement s'applique à l'**aperçu HTML** (`max-width` + `...`) et
  au **PDF à 600 dpi** (mesure réelle du texte en canvas).

Exemple vérifié en PDF : profession
« Enseignant d arabe et de francais - responsable pedagogique du cycle primaire »
→ rendue « Enseignant d arabe et de francais -… » sans dépasser sur la photo.



Les QR du PDF d'origine sont faux et n'ont pas été repris. Seul l'emplacement est conservé
sur le verso : `left 138` / `top 55` / `60 × 60` pt, soit `56,8 %` / `35,9 %` / `24,7 %` /
`39,2 %` de la carte, sur fond blanc. Pour brancher le vrai générateur :

```js
// une fois dans le navigateur (avant l'affichage des cartes)
window.generateQR = (person) => {
  // person contient : first_name, last_name, dob, gender, profession, address,
  //                   mobile, id_number, role, photo
  return '<svg>…</svg>'; // doit retourner du HTML (svg ou <img>)
};
```

Tant que la fonction n'est pas définie, l'emplacement affiche le libellé « QR »
(exactement comme `cards.html`).
