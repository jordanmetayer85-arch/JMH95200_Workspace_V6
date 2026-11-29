# Participer à Open Space

Merci de prendre le temps de lire le code. Toute aide est la bienvenue : un bug repéré, une faute de frappe, une idée, ou une vraie correction.

## Signaler un problème (sans écrire de code)

Ouvre une **Issue** dans l'onglet « Issues » du dépôt, en expliquant :

1. ce que tu as fait ;
2. ce qui s'est passé ;
3. ce que tu attendais ;
4. ton appareil (Windows, téléphone, navigateur) et une capture d'écran si possible.

## Proposer une correction

1. Clique sur **Fork** en haut du dépôt : tu obtiens ta propre copie du projet.
2. Dans ta copie, crée une branche pour ta modification, par exemple `correction-lecteur-musique`.
3. Fais ta modification. Garde-la petite : une correction par proposition, c'est plus simple à relire.
4. Vérifie que l'application démarre toujours (`cd Serveur/code`, `npm install`, `node server.js`).
5. Ouvre une **Pull Request** vers la branche `main` de ce dépôt, en expliquant ce que tu as changé et pourquoi.

Chaque Pull Request est relue avant d'être acceptée. Je peux te poser des questions ou demander des ajustements. Une fois acceptée, la correction part dans la mise à jour suivante d'Open Space.

## Quelques règles

- Écris les textes de l'interface et les commentaires en **français**.
- Ne mets **jamais** de mot de passe, de clé d'API, de jeton ou de donnée personnelle dans le code.
- Pas de photos, d'affiches ou de médias protégés par le droit d'auteur dans le dépôt.
- L'interface doit rester utilisable sur téléphone : vérifie ta modification sur un petit écran.

## Faille de sécurité

Si tu trouves une faille de sécurité, ne la publie pas dans une Issue publique. Utilise l'onglet **Security → Report a vulnerability** du dépôt pour me la signaler en privé.

## Licence

En proposant une contribution, tu acceptes qu'elle soit publiée sous la licence MIT du projet.
