# AL-BAYAAN — Sections de l'établissement

L'école est scindée en **sections** : anglais, arabe, français et coran.
Chaque section regroupe des **élèves**, des **classes** et des **enseignants**,
et les trois peuvent appartenir à plusieurs sections en même temps.

---

## 1. Modèle de données

Migration : **`prisma/sql/36-sections.sql`** (idempotente).

| Table | Rôle | Clé d'unicité |
|---|---|---|
| `sections` | la section (code, nom, description, couleur, actif) | `code` |
| `class_sections` | classe → section (**une classe peut en avoir plusieurs** = classe fusionnée) | `class_id + section_id` |
| `student_sections` | élève → section (**un élève peut suivre plusieurs sections**) | `student_id + section_id + année` |
| `teacher_sections` | enseignant → section (**il voit tous les élèves de ses sections**) | `teacher_id + section_id + année` |

À l'installation, les quatre sections sont créées automatiquement :

| Code | Nom | Couleur |
|---|---|---|
| `english` | Section anglaise | bleu |
| `arabic` | Section arabe | vert |
| `french` | Section française | violet |
| `quran` | Section coran | ambre |

Toutes les jointures sont **optionnelles** : un élève, une classe ou un
enseignant sans section reste visible dans le compteur « Sans section ».
Une section peut être renommée / recolorée / désactivée depuis l'interface.

---

## 2. À exécuter une seule fois

Dans Supabase → **SQL Editor** :

```
prisma/sql/36-sections.sql
```

ou, si `DATABASE_URL` est présent dans `.env.local` :

```powershell
npm run db:sql prisma/sql/36-sections.sql
```

Tant que la migration n'est pas lancée, le module reste **accessible** et
affiche « Migration SQL requise » : aucune autre page n'est cassée
(l'API enseignant ignore simplement les sections).

---

## 3. Interface d'administration

Menu **Scolarité → Sections** (`/admin?page=sections`).

- **Cartes de synthèse** : pour chaque section, le nombre d'**élèves**,
  de **classes** et d'**enseignants**, plus une carte « Sans section ».
- **Détail d'une section** (clic sur une carte) : trois onglets
  *Élèves / Classes / Enseignants*.
  - **Ajouter** : sélection dans la liste des non-membres + « Ajouter ».
  - **Retirer** : bouton sur chaque ligne.
  - Les badges à droite d'une ligne indiquent les **autres sections** de la
    personne (ex. un élève à la fois en arabe et en français).
- **Créer / renommer / supprimer** une section (suppression refusée si la
  section contient encore des membres).
- La couleur choisie est utilisée partout (cartes, badges, filtres).

Chaque action est immédiate (API `POST /api/admin/sections/assign`), sans
bouton « Enregistrer » global.

---

## 4. API

| Route | Méthode | Rôle |
|---|---|---|
| `/api/admin/sections` | `GET` | sections + effectifs + tous les membres (élèves, classes, enseignants) |
| `/api/admin/sections` | `POST` | créer une section |
| `/api/admin/sections` | `PATCH` | renommer / recolorer / désactiver / réordonner |
| `/api/admin/sections?id=…` | `DELETE` | supprimer une section vide |
| `/api/admin/sections/assign` | `POST` | `{ kind: 'student'\|'class'\|'teacher', id, sectionIds[] }` — remplace l'ensemble des sections du membre pour l'année active |

Accès : cookies de session + vérification du profil `admins` (clé
`service_role` côté serveur). Les tables sont en RLS et révoquées pour
`anon` / `authenticated`.

---

## 5. Côté enseignant

- `POST /api/teacher/data` renvoie en plus :
  - `sections` : les sections de l'enseignant (rattachement direct **ou**
    via ses classes) ;
  - `students[].sections` / `students[].sectionIds` : les sections de chaque
    élève (rattachement explicite **et** sections de sa classe).
- **Les élèves des sections de l'enseignant sont ajoutés à sa liste**, même
  s'ils ne sont pas inscrits dans ses classes.
- Page **Espace enseignant → Élèves** : filtres par section (avec effectif)
  et nouvelle colonne « Section » affichant les badges.

---

## 6. Cas d'usage couverts

| Situation | Traitement |
|---|---|
| Un élève fait l'arabe **et** le français | deux lignes dans `student_sections` |
| Une classe accueille des élèves de plusieurs sections | la classe est rattachée à plusieurs sections (`class_sections`) |
| Un enseignant couvre plusieurs sections | plusieurs `teacher_sections` → il voit tous ces élèves |
| Section coran pour les dames | section `quran` : élèves rattachés directement, sans classe obligatoire |
| Classe commune sans section | laissée dans « Sans section » |

---

## 7. Points d'attention

- L'année scolaire : les rattachements sont enregistrés avec l'année
  **active**. Un rattachement sans année est considéré comme valable pour
  toutes les années (utile pour une section permanente).
- Supprimer une section ne supprime **jamais** d'élève, de classe ni
  d'enseignant : seuls les liens sont retirés (cascade sur les tables de
  liaison).
- La liste « élèves / classes / enseignants » du module est chargée en une
  seule requête : elle reste fluide pour quelques centaines de personnes.
