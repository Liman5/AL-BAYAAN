# Première connexion des enseignants

1. Après sauvegarde, appliquer `prisma/sql/44-teacher-login-accounts.sql` au projet Supabase AL-BAYAAN. La table est réservée au serveur. Aucun dossier ni bulletin existant n'est réécrit. Le changement retire la permission de modifier directement son propre profil enseignant ; l'édition de la carte passe par son API vérifiée.
2. Administration → Enseignants → Modifier : renseigner un e-mail, un téléphone ou les deux. Pour un enseignant actif ou un directeur qui enseigne, cocher « Générer un code temporaire ». Remettre ce code en privé ; il contient huit lettres majuscules et expire après 48 heures. Le compte d’enseignement du directeur reste distinct de son compte administrateur. Une activation réussie le remplace par le mot de passe choisi. Ne pas remettre ce code à quelqu'un dont l'identité n'est pas connue.
3. Connexion → E-mail / téléphone : saisir l'un des identifiants et ce code, puis choisir et confirmer le mot de passe. Le compte élève par matricule est inchangé. Aucun service SMS ou SMTP n'est nécessaire.
4. Après déploiement, utiliser un compte de test pour vérifier les deux identifiants, ainsi que la photo de la carte, les classes, les notes autorisées et les relevés de présence. Un compte suspendu ne doit pas accéder à la zone enseignant.

L'adresse utilisée par l'authentification pour un compte sans adresse publique est interne. Le numéro donné par l'enseignant est un identifiant de connexion, pas une preuve de possession ou de vérification SMS.

## Passer entre enseignant et direction

Le profil directeur enseignant peut ouvrir « Accéder à la direction ». Cette page demande une nouvelle connexion avec un compte administrateur actif et indépendant. Aucun mot de passe n’est enregistré par le portail ; le navigateur ou le gestionnaire du téléphone peut le remplir. Dans le portail Android, le retour restaure la session enseignant déjà ouverte dans la même WebView après vérification serveur. Si elle n’est plus disponible (fermeture de l’onglet, sept jours d’inactivité, déconnexion), une connexion enseignant distincte est nécessaire. Le rôle administrateur n’est jamais transféré. Le mode clair/nuit/système est une préférence locale de l’interface.
