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

## Installer Open Space sur ton NAS (Docker)

C'est la méthode conseillée. Elle marche sur tout NAS ou PC qui sait faire tourner Docker : TrueNAS SCALE, Synology (Container Manager), QNAP (Container Station), Unraid, ou un PC Linux ou Windows avec Docker.

### 1. Prépare deux dossiers sur ton NAS

- un dossier pour **les données d'Open Space** (comptes, catalogues, réglages) : par exemple `open-space-data`. Il se crée tout seul à côté du fichier d'installation ;
- le dossier de **tes médias** : films, musique, photos, fichiers. Open Space y range ce que tu ajoutes.

### 2. Lance Open Space

Copie le fichier [`docker-compose.yml`](docker-compose.yml) sur ton NAS. Remplace `/chemin/vers/tes/medias` par le chemin de ton dossier de médias, puis lance :

```bash
docker compose up -d
```

Sur TrueNAS, Synology ou QNAP, tu peux aussi créer un « projet » ou une « application personnalisée » dans l'interface et y coller le contenu de `docker-compose.yml`.

### 3. Récupère le mot de passe provisoire

```bash
docker compose logs open-space
```

Le journal affiche une seule fois le mot de passe provisoire du compte `admin`, valable 7 jours, ainsi que l'**empreinte HTTPS** qui servira au client Windows.

### 4. Connecte-toi

Ouvre `https://adresse-de-ton-nas:3443` dans ton navigateur. Le certificat est créé par Open Space lui-même, donc le navigateur affiche un avertissement la première fois : choisis de continuer vers le site. Connecte-toi avec `admin` et le mot de passe provisoire, puis choisis ton mot de passe personnel (12 caractères minimum).

Va ensuite dans **Paramètres** pour donner un nom à ton espace et créer les comptes de ta famille.

### Bon à savoir

- **Droits sur les dossiers** : le conteneur tourne avec l'utilisateur 1000. Si ton NAS refuse l'écriture, ajoute `user: "UID:GID"` dans `docker-compose.yml`, avec les numéros de l'utilisateur propriétaire de tes dossiers.
- **Mise à jour** : `docker compose pull && docker compose up -d`. Tes données restent dans `open-space-data`.
- **Sauvegarde** : sauvegarde le dossier `open-space-data`. Il contient tes comptes et tes réglages.
- **Accès depuis l'extérieur** : n'ouvre pas de port sur ta box. Utilise plutôt un réseau privé comme [Tailscale](https://tailscale.com), qui chiffre la connexion et ne laisse entrer que tes appareils.
- **Client Windows** : au premier lancement, indique `https://adresse-de-ton-nas:3443` et l'empreinte HTTPS lue dans le journal.
- **VPN intégré** : il est propre à l'installation d'origine (TrueNAS et un conteneur VPN dédié). Il reste désactivé sur les autres installations.

## Lancer Open Space sur ton ordinateur (pour développer)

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
