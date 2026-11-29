# Open Space

Open Space est un espace personnel à installer chez soi. Il regroupe au même endroit tes films, ta musique, tes photos, tes vidéos et tes fichiers, et il tourne sur ton propre serveur (un NAS ou un PC).

Chacun donne son nom à son espace : dans **Paramètres**, champ « Nom de l'espace de travail », mets « JMH », « Benji » ou ce que tu veux. Ce nom s'affiche en haut de la barre latérale.

## Ce qu'il y a dedans

- **Cinéma** : ta collection de films avec affiches, reprise de lecture, « Ma liste ».
- **Musique** : bibliothèque, albums, playlists, favoris, égaliseur.
- **Photos et vidéos personnelles** : galeries triées par date, souvenirs, diaporama.
- **Mes fichiers** : un espace de fichiers partagé sur le serveur.
- **Comptes** : plusieurs utilisateurs, avec un coffre chiffré personnel pour chacun.
- **Trois designs** au choix : Halo (verre dépoli, couleur au choix), Nuit Cinéma et Salon TV. Recherche globale avec Ctrl K (⌘K sur Mac).
- Un client Windows (Electron) et une version pour téléphone (application web installable).

## Lancer Open Space sur ton ordinateur

Il faut [Node.js](https://nodejs.org) 18 ou plus récent.

```bash
cd Serveur/code
npm install
node server.js
```

Ouvre ensuite <http://localhost:3000>. Au premier démarrage, la console affiche une seule fois le mot de passe provisoire du compte `admin`. À la première connexion, l'application te demande de choisir ton propre mot de passe (12 caractères minimum).

Le port se change avec la variable `JMH_PORT`. Pour imposer le mot de passe provisoire au lieu d'un tirage au hasard, définis `JMH_INITIAL_ADMIN_PASSWORD` avant le premier démarrage.

## Organisation du dépôt

| Dossier | Contenu |
|---|---|
| `Serveur/code` | Le serveur Node (`server.js`) et l'interface web (`public/`) |
| `Serveur/code/public/design8` | Les designs Halo, Nuit Cinéma et Salon TV |
| `Client_Windows` | Le client Windows |
| `Systeme/JMH-OS-Salon` | Un petit système pour transformer un vieux PC en lecteur de salon |
| `Docker` | Image Docker du serveur |
| `Documentation` | Guides d'installation |

Les noms internes (dossiers, identifiants techniques) gardent encore l'ancien nom du projet, JMH95200 : les changer casserait les mises à jour des installations existantes.

## Participer

Tu as trouvé un bug ou tu as une idée ? Tout est expliqué dans [CONTRIBUTING.md](CONTRIBUTING.md) : signaler un problème, proposer une correction, et comment elle est relue avant d'être publiée.

## Licence

Open Space est publié sous licence MIT (voir [LICENSE](LICENSE)) : tu peux lire, utiliser, modifier et redistribuer le code, à condition de garder la mention de licence.
