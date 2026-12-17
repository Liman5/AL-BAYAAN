# Module « Bulletins officiels » — AL-BAYAAN

Bulletin officiel **1er semestre** (classe de 6e) basé sur le gabarit
`bulletin_albayan_modele.html` (copie à l'identique :
`data/bulletins/bulletin-modele.html`). Le design, les couleurs, le logo et la mise en page ne
sont **pas modifiés** : seule la ligne du marqueur `/* __DATA_HOOK__ */` est remplacée par
`window.BULLETINS = [...]` au moment du rendu.

## 1. Principe

Le gabarit calcule lui-même M.Clas, la note /20, les notes coefficientées, le total, la moyenne
générale, les appréciations et les distinctions. La plateforme fournit uniquement :

- les **notes brutes** par matière : `inter1`, `inter2`, `inter3`, `dev`, `compo` (sur 20) ;
- les **rangs** (par matière et rang général) ;
- les **statistiques de la classe** (moyenne de classe, plus forte, plus faible) ;
- la vie scolaire du bulletin (retards, absences, sanctions, observations, travail, conduite,
  assiduité, lieu et date d'édition).

Formules (identiques au gabarit, dans `lib/bulletins.ts`) :

```
Moy. interros = moyenne(Int.1, Int.2, Int.3)
M.Clas        = moyenne(Moy. interros, Dev)
Note /20      = moyenne(M.Clas, Compo)
Note coef.    = Note /20 × Coef   (facultatives exclues de la moyenne)
```

Matières : `fr` (coef 2), `ang`, `hg`, `ecm`, `math`, `pct`, `svt`, `eps` ; facultatives :
`des`, `mus`, `ln`, `men` (hors moyenne).

## 2. Migration SQL (à exécuter une seule fois)

Dans **Supabase → SQL Editor**, coller et exécuter :

```
prisma/sql/38-bulletins.sql
```

Tables créées (nouvelles, aucune table existante modifiée) :

| Table | Contenu |
| --- | --- |
| `bulletin_grades` | une ligne par élève + matière + période (`semestre1`) : `inter1`, `inter2`, `inter3`, `dev`, `compo`, `professeur`, `appreciation` |
| `bulletin_summaries` | une ligne par élève + période : retards, absences, sanctions, observations, travail, conduite, assiduité, lieu/date d'édition |

Tant que la migration n'est pas appliquée, le module reste accessible et affiche un bandeau
« Tables du bulletin absentes… » ; le rendu de l'élève fictif fonctionne sans la migration.

## 3. Interface

- **Administration → Rapports & bulletins** (`/admin?page=reports`) :
  - choix de la **classe** (sélection automatique de la 6e) et de la **période**
    (« Bulletin du 1er semestre » par défaut) ;
  - statistiques de la classe (effectif, moyenne, plus forte, plus faible) ;
  - liste des élèves : **Saisir les notes** (modale : Int.1/Int.2/Int.3/Dev./Compo par matière
    + vie scolaire), **Bulletin (PDF)** (aperçu A4 + « Imprimer / PDF ») ;
  - **Élève fictif (test)** : aperçu du gabarit avec un élève fictif (aucune donnée en base) ;
  - **Bulletins de la classe (PDF)** : une page A4 par élève, prêt à imprimer.
- **Espace enseignant → Notes** : section **Bulletin officiel — 1er semestre** en
  **lecture seule** (un élève ou toute sa classe, aperçu + impression/PDF). Seules les classes
  affectées à l'enseignant sont accessibles (vérifié côté serveur).

### Export PDF A4

L'impression utilise le CSS du gabarit : `@page { size: A4; margin: 0 }` et
`-webkit-print-color-adjust: exact; print-color-adjust: exact` (fonds et logo en filigrane
conservés). Dans Chrome/Edge : **Imprimer / PDF** → destination « Enregistrer au format PDF ».
Si nécessaire, cocher « Arrière-plans graphiques ».

## 4. API

| Route | Méthode | Accès | Rôle |
| --- | --- | --- | --- |
| `/api/admin/bulletins?classId=&academicYearId=&period=` | `GET` | admin | élèves, notes, vie scolaire, rangs, statistiques + objets `window.BULLETINS` |
| `/api/admin/bulletins` | `PUT` | admin | enregistre les notes + vie scolaire d'un élève |
| `/api/bulletins/render?classId=&studentId=&period=&demo=1` | `GET` | admin ou enseignant (sa classe) | gabarit HTML avec `window.BULLETINS` injecté |

## 5. Conflits avec la partie « bulletin » existante (avant remplacement)

1. **Ancienne page « Rapports »** (`app/admin/page.tsx`) : affichait `GradeReport` /
   `GradeReportsList` (`components/admin/grade-reports.tsx`, design bleu, trimestres) avec un
   état `reports` **toujours vide** et un bouton PDF factice (`alert(...)`). Aucune donnée réelle
   n'était branchée. → Le contenu de la page `reports` est remplacé par `BulletinsModule` ; les
   anciens composants sont conservés (non supprimés) pour référence.
2. **Tables `reports` / `report_lines`** : schéma incompatible (trimestres `first/second/third`,
   colonnes `class_assignments/homework/continuous_assessment/final_exam`, pas de rang ni de
   statistiques). **0 ligne** en base et inutilisées par le code. → Non modifiées ; le module
   utilise les nouvelles tables `bulletin_grades` / `bulletin_summaries`.
3. **`student_grades`** (carnet de notes enseignant, 1 ligne en base) : pas de semestre ni de
   séquence (inter1/2/3, dev, compo). → Non modifiée ; le bulletin a ses propres tables.
   Les écrans enseignants existants (Notes / Exercices : `GradesModule`,
   `homework-grades-module.tsx`, `saveStudentGrades`) permettent encore la saisie dans
   `student_grades` — à désactiver si « les enseignants ne saisissent rien » doit s'appliquer
   aussi à ces écrans.
4. **Classe de 6e** : il existe « 6ème A » (`class-1`) uniquement pour l'année **2025-2026**
   (1 élève inscrit). L'année active **2026-2027** n'a pas de classe de 6e (seulement
   « Classe 1…6 » primaire et « 1ère et 2e année du collège »). → À créer (et y inscrire les
   élèves) quand la liste des noms sera fournie.
5. **Champs élève manquants** : `lieu de naissance` absent de `students` (laissé vide sur le
   bulletin) ; `matricule` peut être `NULL` ; le `statut` est traduit depuis
   `students.status` (`active` → « Actif », etc.).
6. **CONFIG du gabarit** : `dre`, `bp`, `city`, `phone`, `email` (et `inspection`) laissés
   **vides** comme demandé — à compléter plus tard dans `CONFIG.school`.

## 6. Fichiers

| Fichier | Rôle |
| --- | --- |
| `data/bulletins/bulletin-modele.html` | gabarit officiel (copie identique du fichier fourni) |
| `lib/bulletins.ts` | matières, périodes, formules, rangs, construction de `window.BULLETINS`, injection, élève fictif |
| `lib/bulletinsServer.ts` | chargement Supabase (classe, élèves, notes, vie scolaire, professeurs) |
| `app/api/admin/bulletins/route.ts` | API admin (GET données / PUT enregistrement) |
| `app/api/bulletins/render/route.ts` | rendu HTML du gabarit (admin ou enseignant de la classe) |
| `components/admin/bulletins-module.tsx` | module d'administration des bulletins |
| `components/teacher/bulletin-readonly.tsx` | consultation en lecture seule (espace enseignant) |
| `prisma/sql/38-bulletins.sql` | migration (tables `bulletin_grades`, `bulletin_summaries`) |
| `data/bulletins/apercu-eleve-fictif.html` | aperçu autonome généré pour vérifier le rendu (ouvrir dans un navigateur) |



## 7. Contrôle administrateur du bulletin (migration 39)

L'administration peut ajuster le contenu imprimé, sans toucher au design du gabarit :

- **Appréciations par matière** : `Automatique (calculée)` · `Texte personnalisé` ·
  `Vide (à écrire à la main / au bic)` — boutons rapides « Tout automatique » et
  « Tout laisser vide (manuscrit) ».
- **Distinction du conseil des professeurs** : `Automatique (selon la moyenne)` · `Aucune` ·
  `Tableau d'honneur` · `Encouragements` · `Félicitations`.
- **Appréciation de la moyenne générale** : automatique, personnalisée ou vide.
- Déjà présents : retards, absences, sanctions, observations, travail, conduite, assiduité,
  fait à / le.

Toute modification est enregistrée en base (`bulletin_grades.appreciation_mode`,
`bulletin_summaries.distinction`, `general_appreciation_mode`, `general_appreciation`) et
répercutée sur **tous** les bulletins générés (élève, sélection, classe, espace enseignant).

> Pour la distinction et l'appréciation de la moyenne, le rendu applique un petit script de
> post-traitement sur le DOM déjà rendu par le gabarit (le fichier HTML reste strictement
> identique). L'appréciation « vide » d'une matière est envoyée comme un espace pour que le
> gabarit n'affiche pas l'appréciation calculée.

Migration à exécuter une fois dans Supabase → SQL Editor : `prisma/sql/39-bulletin-overrides.sql`.
Sans elle, les notes restent enregistrables (repli automatique) mais les réglages
appréciation/distinction sont ignorés et un bandeau le signale.

## 8. Sélection des élèves à imprimer

- **Administration** : cases à cocher dans la liste (avec « tout sélectionner ») →
  **« Imprimer la sélection (N) »** génère un PDF A4 des seuls élèves cochés ;
  **« Bulletins de la classe (PDF) »** imprime toute la classe.
- **Espace enseignant (lecture seule)** : liste à cases à cocher → **« Afficher la sélection (N) »**
  ou **« Toute la classe »**, puis Imprimer / PDF.
- Côté API : `/api/bulletins/render?...&studentIds=id1,id2,id3` (ordre de la classe conservé).


## 9. Configuration globale du bulletin (migration 40)

Bouton **« Configuration du bulletin »** (administration → Rapports & bulletins) : l'admin règle
**une seule fois** pour la classe + l'année + la période, et la configuration s'applique à
**tous les bulletins** (tous les élèves) :

- **Appréciations des matières** : réglage global **remplies automatiquement** ou
  **laissées vides (écriture à la main / au bic)**, avec surcharge par matière
  (`Selon le réglage global` / `Automatique` / `Texte personnalisé` / `Vide`).
- **Distinction par défaut** : calculée selon la moyenne, aucune, tableau d'honneur,
  encouragements ou félicitations.
- **Appréciation de la moyenne générale** : automatique, texte identique pour tous, ou vide.
- **Édition par défaut** : « Fait à … » / « le … » appliqués quand l'élève n'a pas de valeur.

Les réglages individuels (par élève, pop-up « Modifier le bulletin ») restent disponibles en
**surcharge** : chaque champ propose `Selon la configuration du bulletin` (défaut = `inherit`),
`Automatique`, `Personnalisé` ou `Vide`. Dans la base, `NULL` = suivre la configuration.

Table : `bulletin_settings` (une ligne par classe + année + période), migration
`prisma/sql/40-bulletin-settings.sql` (rend aussi `bulletin_grades.appreciation_mode` et
`bulletin_summaries.general_appreciation_mode` nullables pour l'héritage ; les valeurs `auto`
existantes redeviennent `NULL`). Sans cette migration, les notes restent enregistrables
(repli automatique + bandeau) mais la configuration n'est pas sauvegardée.

API : `GET/PUT /api/admin/bulletin-settings` (admin).
