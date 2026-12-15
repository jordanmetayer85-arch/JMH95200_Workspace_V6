# Mettre à jour yt-dlp dans l'image Docker

L'import YouTube d'un titre et la synchronisation des playlists utilisent le
binaire officiel `yt-dlp_linux`, installé dans l'image Docker à
`/app/vendor/yt-dlp_linux`. Sa **version et son empreinte SHA-256 sont épinglées
en dur** dans `Docker/Dockerfile` : aucun binaire inconnu n'est exécuté.

## Pourquoi mettre à jour

YouTube change régulièrement son site : une version de yt-dlp cesse de
fonctionner après quelques semaines ou quelques mois. Si l'import échoue avec
« YouTube refuse ce titre depuis le NAS », une mise à jour de yt-dlp est le
premier réflexe.

## Comment faire (5 minutes)

1. Ouvrir la page des publications officielles :
   `https://github.com/yt-dlp/yt-dlp/releases` — noter le numéro de la dernière
   version (par exemple `2026.12.12`).
2. Dans cette publication, télécharger le fichier **`SHA2-256SUMS`** et relever
   la ligne du fichier **`yt-dlp_linux`** (sans suffixe) : c'est l'empreinte
   SHA-256 du binaire Linux 64 bits. Exemple au 15 décembre 2026 :

   ```
   57fb976d662123be366065e364f0f4a8924007c2988c7b1ca3b309201333cc7a  yt-dlp_linux
   ```

3. Dans `Docker/Dockerfile`, remplacer les deux valeurs en haut du fichier :

   ```
   ARG YTDLP_VERSION=2026.12.12
   ARG YTDLP_SHA256=57fb976d662123be366065e364f0f4a8924007c2988c7b1ca3b309201333cc7a
   ```

4. Reconstruire l'image : `docker build -f Docker/Dockerfile -t open-space .`
   La construction **échoue volontairement** si le binaire téléchargé ne
   correspond pas à l'empreinte : ne jamais désactiver cette vérification.
5. Redéployer l'image sur le NAS comme d'habitude, puis tester l'import d'un
   titre dans JMH (Musiques → Importer → lien YouTube).

## Règles

- Ne télécharger yt-dlp **que** depuis les publications officielles du dépôt
  `yt-dlp/yt-dlp` sur GitHub.
- Toujours copier l'empreinte depuis le fichier `SHA2-256SUMS` de la même
  publication — jamais depuis un site tiers ni de mémoire.
- Le dossier `vendor/` est hors Git : sur une installation sans Docker (rare),
  placer le binaire soi-même dans `Serveur/code/vendor/yt-dlp_linux`
  (`chmod 0755`) en vérifiant la même empreinte avec `sha256sum`.
