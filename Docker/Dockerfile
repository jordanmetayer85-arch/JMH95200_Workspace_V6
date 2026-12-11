# Open Space : image Docker du serveur, pour l'installer sur n'importe quel NAS (TrueNAS, Synology, QNAP, Unraid)
# ou sur un PC. Construire depuis la racine du dépôt :  docker build -f Docker/Dockerfile -t open-space .
# Image de base épinglée par digest : mise à jour volontaire et testée (cf. Dockerfile.nas).
FROM node:22-bookworm-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070

# ffmpeg : lecture des films dans le navigateur ; openssl : certificat HTTPS créé au premier démarrage.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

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
