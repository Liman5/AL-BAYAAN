# Module « Cartes d'identité » — AL-BAYAAN

Cartes CR80 (85,6 × 54 mm) du personnel : fond fourni par l'école + données lues en base,
recto/verso côte à côte, impression A4 (4 personnes par page).

## 1. Base de données

Migrations à exécuter une seule fois (scripts rejouables) :

```bash
npm run db:sql prisma/sql/32-staff-id-cards.sql        # colonnes de la carte
npm run db:sql prisma/sql/34-staff-card-settings.sql   # réglages du verso (année, expiration)
```

La migration 32 ajoute à `teacher_profiles` :

| Colonne         | Type          | Rôle                                                          |
| --------------- | ------------- | ------------------------------------------------------------- |
| `id_number`     | TEXT          | numéro d'ID imprimé (`ALBYN/TCHR/25/02`) — **clé unique**      |
| `date_of_birth` | DATE          | date de naissance imprimée (JJ/MM/AAAA)                       |
| `profession`    | TEXT          | profession imprimée                                           |
| `address`       | TEXT          | adresse imprimée                                              |
| `staff_role`    | TEXT          | `teacher` (fond `recto_teacher.png`) ou `headmaster`           |
| `photo_url`     | TEXT          | photo servie par `/api/staff-cards/photo/<fichier>`           |

Le sexe utilise la colonne existante `teacher_profiles.gender` (`M` / `F`) et le téléphone
la colonne `users.phone`.

### Cadre photo (fenêtre fixe, aucune donnée en base)

La photo n'est **plus** positionnée à partir de `photo_box` (valeurs du PDF d'origine,
fausses pour le modèle : la photo débordait à droite et en bas). Elle est placée dans une
fenêtre **fixe, identique pour toutes les cartes**, exprimée en pourcentages de la carte
(`.card-photo` dans `app/globals.css`) :

```css
left: 63.2%; top: 32.8%; width: 30.3%; height: 53.5%;
overflow: hidden; border-radius: 4% / 3.5%;
```

Cadre vert mesuré sur `recto_teacher.png` et `recto_headmaster.png` (1215 × 765 px) :
x de **63,13 % à 93,58 %**, y de **32,68 % à 86,41 %**. La fenêtre reste strictement à
l'intérieur : ≈ 1 px de vert visible sur les quatre côtés (~0,07 mm), plus les coins
arrondis qui laissent apparaître le fond. La photo est toujours `object-fit: cover`
(jamais étirée) et `object-position: center top`.

Un recadrage manuel (zoom / déplacement) pourra être ajouté sans toucher aux données via
les variables CSS `--photo-zoom`, `--photo-x`, `--photo-y`, `--photo-origin`.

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
| `public/staff-cards/templates/verso.png`           | fond verso (identique à tous)    |
| `public/fonts/*.woff2`                    | Alfa Slab One, Poppins (400/500/700), League Spartan (hébergées localement) |
| `data/staff-photos/`                      | photos du personnel (stockage)           |
| `data/staff-cards/verso-avec-textes.png`  | ancien verso **avec** les deux textes (sauvegarde) |

## 3 bis. Numéro d'ID automatique

Format : **`ALBYN/TCHR/<AA>/<NN>`**

- `<AA>` = année de la série (2 chiffres, « 25 »). Elle est déduite de la série déjà utilisée
  (le plus grand suffixe existant) et peut être changée dans les réglages du module
  (« Série des numéros d'ID »).
- `<NN>` = **premier numéro libre** sur 2 chiffres (`01`…`12` existent → le prochain est `13`).
- Attribué automatiquement :
  - à l'inscription d'un enseignant (`/api/auth/register`) ;
  - à la création d'un membre du personnel par l'administration
    (`POST /api/admin/staff-cards`, utilisé par « Ajouter Enseignant ») ;
  - à l'ouverture du module / de sa carte, pour tout profil encore sans numéro
    (`POST /api/admin/staff-cards/assign-ids`, idempotent).
- **Jamais de doublon** : index unique `uq_teacher_profiles_id_number` + nouvelle tentative
  avec le numéro suivant en cas de collision.
- Le numéro reste **modifiable à la main** dans le formulaire d'édition (administration).

## 3 ter. Textes du verso (année scolaire + expiration)

Les mentions « Academic Year: … » et « Expires on: … » ont été **retirées de l'image**
(`verso.png` nettoyé) et sont désormais rendues par la carte à partir des réglages :

1. exécuter `npm run db:sql prisma/sql/34-staff-card-settings.sql` ;
2. dans **Administration → Cartes d'identité → Réglages du verso**, saisir
   l'année scolaire (ex. `2026–2027`), la date d'expiration (ex. `2027-09-30`) et la série
   d'ID (ex. `25`).

Sans réglage enregistré, les valeurs sont **déduites automatiquement** de l'année scolaire
active (libellé `2026–2027`, expiration au 30 septembre de la 2ᵉ année).

## 4. Interface


- **Administration** : menu « Cartes d'identité » (`/admin?page=id-cards`).
  Voit toutes les cartes, peut tout modifier (nom, date de naissance, sexe, profession,
  adresse, téléphone, numéro d'ID, rôle, photo). Un panneau « Réglages du verso » permet de
  changer l'année scolaire, la date d'expiration et la série d'ID sans refaire l'image.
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
| GET     | `/api/admin/staff-cards`           | administration (liste + réglages) |
| POST    | `/api/admin/staff-cards`           | administration (création + ID auto) |
| PATCH   | `/api/admin/staff-cards`           | administration (tous champs)  |
| POST    | `/api/admin/staff-cards/assign-ids`| administration (numéros manquants) |
| GET     | `/api/admin/staff-cards/settings`  | administration (réglages verso) |
| PATCH   | `/api/admin/staff-cards/settings`  | administration (enregistrement) |
| GET     | `/api/teacher/id-card`             | enseignant (sa carte + réglages) |
| PATCH   | `/api/teacher/id-card`             | enseignant (ses informations) |
| POST    | `/api/staff-cards/photo/upload`    | administration ou enseignant  |
| GET     | `/api/staff-cards/photo/[file]`    | lecture des photos            |

## 7. QR code (à brancher plus tard)

Les QR du PDF d'origine sont faux et n'ont pas été repris. Seul l'emplacement est conservé
sur le verso : `x = 130,7` / `y = 53,4` / `44,2 × 44,1` pt. Pour brancher le vrai générateur :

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
