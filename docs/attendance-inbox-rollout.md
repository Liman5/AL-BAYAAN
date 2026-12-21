# Relevé de pointage : notifications internes après lecture QR
1. Vérifier en lecture seule la présence des migrations 30 et 31, les champs `teacher_profiles.staff_role` et le schéma visé par les clés serveur. Sauvegarder la définition des objets touchés et confirmer le projet. Le SQL 45 est autonome, idempotent et n'est pas lancé par l'application.
2. Tester la migration en local avec `tests/attendance-inbox.pgtest.mjs` et PGlite. Appliquer après autorisation seulement. Sans SQL 45, la cloche ne montre pas de nouveaux pointages ; les scans continuent de fonctionner.
3. Inspecter les données scolaires et le compte authentifiable du responsable. Le rattachement historique `students.parent_id` ne suffit pas à confirmer l'identité. Après vérification par la direction, consigner uniquement le lien confirmé avec une transaction serveur paramétrée :
   ```sql
   INSERT INTO public.attendance_verified_parent_links(student_id,parent_id,school_id)
   SELECT s.id,p.id,s.school_id
   FROM public.students s
   JOIN public.parents p ON p.id=s.parent_id AND p.user_id IS NOT NULL
   JOIN public.users u ON u.id=p.user_id AND u.status='active'
   WHERE s.id=$1 AND p.id=$2 AND s.school_id=$3 AND s.status='active'
   ON CONFLICT (student_id) DO NOTHING
   RETURNING student_id,parent_id,school_id;
   ```
   Vérifier exactement 1 résultat ou une ligne déjà identique. Ne pas remplacer un lien différent par défaut. En cas d'erreur ou de départ, supprimer uniquement l'ancien lien vérifié par les trois identifiants avant une éventuelle nouvelle vérification. Il n’y a pas de validation en masse ni de rétroactivité. Activer le réglage existant `notify_parents` de l'école si autorisé.
4. Les enseignants/directeurs qui enseignent et les élèves voient leur propre pointage accepté ; les responsables voient seulement l'enfant lié et confirmé. Consulter la cloche et vérifier présent, retard, rejeu et pointage hors ligne après synchronisation.
5. Aucun envoi système, SMS ou WhatsApp. Pour un futur push, connecter un consommateur séparé à l'événement enregistré, refaire les vérifications de destinataire et enregistrer l'état de livraison séparément. Ne pas diffuser l'historique.
