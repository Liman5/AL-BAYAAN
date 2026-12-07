# Import des élèves — section arabe

Source : `data/students-arabic/eleves_section_arabe.csv` (onglet « Élèves » du fichier
`eleves_section_arabe.xlsx`), 288 élèves répartis en 7 classes.

Script : `scripts/import-arabic-students.cjs`
Commande : `npm run db:import-arabic-students`

---

## 1. Migration SQL requise

```
prisma/sql/37-arabic-students.sql
```

Elle ajoute :

| Table | Colonne | Rôle |
|---|---|---|
| `users` | `first_name_ar`, `last_name_ar` | prénom / nom **en arabe** (affichage de droite à gauche) |
| `students` | `notes` | remarque d'import (« à vérifier », corrections…) |
| `students` | `list_number` | numéro de la liste d'origine |
| `students` | `import_key` | **clé d'idempotence** unique (import rejouable) |
| `students` | `matricule` | devient **facultatif** (aucune matricule générée à cette étape) |

> La migration `36-sections.sql` (sections) est déjà appliquée : les classes créées sont
> automatiquement rattachées à la section **arabe**.

---

## 2. Utilisation

```powershell
# Simulation : affiche tout, n'écrit rien
npm run db:import-arabic-students

# Écriture réelle
npm run db:import-arabic-students -- --apply

# Écriture réelle SANS toucher aux fiches existantes (recommandé après
# avoir corrigé des noms dans l'interface) : n'ajoute que les absents.
npm run db:import-arabic-students -- --apply --only-missing
```

Le script est **rejouable** : un second passage met à jour les élèves existants au lieu de
les dupliquer (clé `students.import_key`).

### ⚠️ Qu'est-ce qui est écrasé par un ré-import ?

| Mode | Fiches existantes | Effet |
|---|---|---|
| `--dry-run` (défaut) | lues seulement | rien n'est écrit |
| `--apply` | **écrasées** avec les valeurs du CSV (noms AR/phonétiques, notes, n° de liste) | ⚠️ perdez vos corrections |
| `--apply --only-missing` | **intactes** | seuls les élèves absents sont ajoutés |

👉 **Après avoir corrigé un nom, une phonétique ou une note dans l'interface, utilisez
`--only-missing`** (ou ne relancez pas l'import). Les corrections faites dans
« Administration → Élèves » sont conservées telles quelles.


---

## 3. Règles appliquées

1. **Classes** : `Classe 1` → `Classe 6` (niveau primaire) et
   `1ère et 2e année du collège` (collège), créées pour l'année **active**
   (2026‑2027) si elles n'existent pas, puis rattachées à la section arabe.
2. **Noms** :
   - `users.first_name` / `last_name` = **phonétique latin** (recherche, listes, cartes) ;
   - `users.first_name_ar` / `last_name_ar` = **arabe** (affiché en RTL avec la police
     Noto Naskh Arabic), police hébergée dans `public/fonts/`.
3. **Exclus** : les 3 lignes dont la remarque contient « À confirmer »
   (classe 3, sans numéro de liste).
4. **Conservés** : les 4 lignes « à vérifier » sont importées normalement, la remarque est
   enregistrée dans `students.notes` et **affichée** dans les listes (⚠).
5. **Aucune matricule, aucun QR, aucune carte** n'est généré par cet import.
6. **Homonymes** : deux élèves d'une même classe avec un nom complet arabe identique
   (n° 13/34 en classe 1, n° 16/69 en classe 2) sont conservés **séparément** ; leur numéro
   de liste fait partie de la clé (jamais du nom affiché).

---

## 4. Clé d'idempotence

```
arabic-2026|<classe>|<nom complet arabe normalisé>          (cas normal)
arabic-2026|<classe>|<nom complet arabe>|n°<numéro>          (homonymes stricts)
```

La normalisation (clé uniquement) neutralise tatweel, diacritiques, variantes de
`أ إ آ`, `ى` / `ي`, `ة` / `ه` et les espaces multiples.

---

## 5. Interface

- **Administration → Élèves** : chaque élève affiche son nom phonétique **et** son nom arabe
  (RTL), sa remarque (⚠) ; la recherche fonctionne dans les deux écritures.
  Le formulaire de modification permet de corriger prénom/nom arabe, notes, classe…
- **Espace enseignant → Élèves** : nom arabe affiché sous le nom phonétique, recherche dans
  les deux écritures, filtres par section.

---

## 6. Points d'attention

- **Matricule** : un trigger PostgreSQL (`trg_set_student_matricule`, migration 19) remplit
  automatiquement `students.matricule` à l'insertion. Cet import n'en génère aucune : le script
  remet la matricule à `NULL` juste après la création (`--keep-matricule` pour la conserver).
  Les 288 élèves importés ont donc `matricule = NULL` — elle sera générée à l'étape
  « matricules / cartes / QR ».
- Les comptes créés utilisent un e‑mail technique (`ar-<hash>@albayan.local`) et
  `password_hash = 'imported-no-login'` : **aucun accès de connexion** n'est ouvert.
- Les élèves importés n'ont pas de QR ni de carte : les modules concernés les ignorent
  proprement tant qu'ils ne sont pas générés.
- Les fichiers `data/students-arabic/*.csv` contiennent des données personnelles : ne pas les
  exposer dans `public/`.

---

## 7. Résultat de l'import (12/07/2026)

| Classe | Élèves | Section |
|---|---|---|
| Classe 1 | 66 | arabe |
| Classe 2 | 84 | arabe |
| Classe 3 | 52 | arabe |
| Classe 4 | 36 | arabe |
| Classe 5 | 30 | arabe |
| Classe 6 | 11 | arabe |
| 1ère et 2e année du collège | 9 | arabe |
| **Total** | **288** | 7 classes rattachées + 288 élèves |

- 288 créés, 0 erreur, 3 ignorés (« À confirmer »).
- 7 nouvelles classes rattachées à la section **arabe** ; 288 élèves rattachés à la section.
- 7 remarques conservées dans `students.notes`.
- Relance en simulation : **0 créé / 288 mis à jour** → import rejouable, sans doublon.

