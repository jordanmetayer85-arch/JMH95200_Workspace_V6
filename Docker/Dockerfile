# Open Space : image Docker du serveur, pour l'installer sur n'importe quel NAS (TrueNAS, Synology, QNAP, Unraid)
# ou sur un PC. Construire depuis la racine du dépôt :  docker build -f Docker/Dockerfile -t open-space .
# yt-dlp : version et empreinte épinglées (voir Documentation/YT-DLP-MISE-A-JOUR.md).
# YouTube casse souvent les anciennes versions : pour mettre à jour, changer
# les deux ARG ci-dessous avec la version et l'empreinte du fichier
# SHA2-256SUMS de la publication officielle (github.com/yt-dlp/yt-dlp/releases).
ARG YTDLP_VERSION=2026.12.12
ARG YTDLP_SHA256=57fb976d662123be366065e364f0f4a8924007c2988c7b1ca3b309201333cc7a

# Image de base épinglée par digest : mise à jour volontaire et testée.
FROM node:22-bookworm-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070

# ffmpeg : lecture des films dans le navigateur ; openssl : certificat HTTPS créé au premier démarrage.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg openssl ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*

# Outil d'import YouTube (étape 1 des consignes playlists et import d'un lien),
# empreinte vérifiée avant installation : aucun binaire inconnu n'est exécuté.
ARG YTDLP_VERSION
ARG YTDLP_SHA256
RUN mkdir -p /app/vendor \
    && curl -fsSL --retry 2 -o /tmp/yt-dlp_linux \
      "https://github.com/yt-dlp/yt-dlp/releases/download/${YTDLP_VERSION}/yt-dlp_linux" \
    && echo "${YTDLP_SHA256}  /tmp/yt-dlp_linux" | sha256sum -c - \
    && install -m 0755 -o node -g node /tmp/yt-dlp_linux /app/vendor/yt-dlp_linux \
    && rm /tmp/yt-dlp_linux

WORKDIR /app
COPY Serveur/code/package.json Serveur/code/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY Serveur/code/ ./

# /data   : comptes, catalogues, réglages, certificat (à garder précieusement)
# /storage : tes films, ta musique, tes photos et tes fichiers
RUN mkdir -p /data /storage && chown node:node /data /storage
VOLUME ["/data", "/storage"]

ENV NODE_ENV=production \
    JMH_RUNTIME_ROOT=/data JMH_STORAGE_ROOT=/storage JMH_NAS_STORAGE_ROOT=/storage \
    JMH_PORT=3000 JMH_TLS_PORT=3443 JMH_FFMPEG_PATH=/usr/bin/ffmpeg \
    JMH_FIRST_SETUP=1 JMH_TLS_AUTO=1

USER node
EXPOSE 3000 3443
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>r.json()).then(j=>process.exit(j.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "nas-server.cjs"]
