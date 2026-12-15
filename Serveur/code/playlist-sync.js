'use strict';
// Synchronisation automatique d'une playlist YouTube vers le NAS (étape
// YouTube ; Spotify suit dans une seconde étape). Chaque titre nouveau est
// téléchargé en MP3 par le même outil que l'import manuel (telechargerAudio),
// rangé dans un dossier au nom de la playlist, importé dans la bibliothèque
// JMH et ajouté à une playlist du compte administrateur ; un fichier .m3u8
// rend la même playlist visible par Jellyfin.
// Politique inchangée : playlist publique ou non répertoriée, aucun cookie de
// compte, aucune vidéo privée, aucune protection contournée.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { spawn } = require('child_process');

const ID_PLAYLIST_YT = /^[A-Za-z0-9_-]{10,64}$/, ID_VIDEO_YT = /^[A-Za-z0-9_-]{11}$/;
const HISTORIQUE_ERREURS = 20;

// ---- Anti-doublon : une clé « artiste|titre » normalisée par titre ----------

const PARASITES = /\((?:official|officiel|clip|video|vid[ée]o|audio|lyrics?|paroles|visualizer|hd|4k|version|remaster(?:ed)?[^)]*)[^)]*\)|\[[^\]]*\]/gi;
function normaliser(texte = '') {
  return String(texte).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(PARASITES, ' ')
    .replace(/\b(feat|ft|featuring)\.?\b.*$/, ' ')       // « feat. X » ignoré
    .replace(/[^a-z0-9]+/g, ' ').trim();
}
function cleTitre(artiste, titre) {
  artiste = String(artiste || '').replace(/\s+-\s+topic$/i, '');   // chaînes « Artiste - Topic »
  // Titre YouTube du type « Artiste - Titre » : séparer.
  const m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(titre || '');
  if (m && (!artiste || normaliser(m[1]).includes(normaliser(artiste)) || normaliser(artiste).includes(normaliser(m[1])))) {
    artiste = m[1]; titre = m[2];
  }
  return normaliser(artiste.split(/[,&]/)[0]) + '|' + normaliser(titre);
}

// Nom de fichier lisible pour Jellyfin : « Artiste - Titre [videoId].mp3 ».
function nomFichierTitre(artiste, titre, videoId) {
  const propre = String((artiste ? artiste + ' - ' : '') + titre).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 ()\[\]&'-]/g, ' ').replace(/ {2,}/g, ' ').trim().slice(0, 120);
  return (propre || 'titre') + ' [' + videoId + ']';
}
// Nom du dossier dédié : le nom de la playlist, nettoyé (pas de /, \, ..).
function nomDossierPlaylist(valeur) {
  const propre = String(valeur || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[\/\\:*?"<>|]/g, ' ').replace(/ {2,}/g, ' ').trim().replace(/^\.+/, '').slice(0, 100);
  return propre || 'Playlists synchronisées';
}

// ---- Lecture de la playlist YouTube (sans téléchargement) -------------------

function listeYoutube(playlistId, { spawnFn = spawn, binaire, fetchInactif } = {}) {
  if (!ID_PLAYLIST_YT.test(playlistId || '')) return Promise.reject(Error('Identifiant de playlist YouTube invalide.'));
  const args = ['--ignore-config', '--no-plugin-dirs', '--no-cache-dir', '--no-update',
    '--flat-playlist', '--dump-single-json', '--socket-timeout', '15',
    '--', 'https://www.youtube.com/playlist?list=' + playlistId];
  return new Promise((resolve, reject) => {
    const enfant = spawnFn(binaire, args, { shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    let sortie = '', erreurs = '';
    const minuteur = setTimeout(() => enfant.kill('SIGKILL'), 60000);
    enfant.stdout.on('data', b => { sortie += b; if (sortie.length > 20e6) enfant.kill('SIGKILL'); });
    enfant.stderr.on('data', b => { erreurs = (erreurs + b).slice(-4000); });
    enfant.once('error', () => { clearTimeout(minuteur); reject(Error('L\'outil de lecture de la playlist n\'a pas démarré.')); });
    enfant.once('close', code => {
      clearTimeout(minuteur);
      if (code !== 0) return reject(Error('YouTube n\'a pas donné la playlist (publique ou non répertoriée ?).'));
      try {
        const json = JSON.parse(sortie);
        resolve((json.entries || []).filter(e => ID_VIDEO_YT.test(e?.id || '')).map(e => ({
          id: e.id, titre: String(e.title || ''), artiste: String(e.channel || e.uploader || ''), duree: Number(e.duration) || null
        })));
      } catch { reject(Error('Réponse YouTube illisible.')); }
    });
  });
}

// ---- Stockage (réglages 0600, écriture atomique, comme ailleurs) ------------

function lireJson(fichier, parDéfaut) {
  try { return JSON.parse(fs.readFileSync(fichier, 'utf8')); } catch { return parDéfaut; }
}
function écrireJsonAtomique(fichier, valeur) {
  const tmp = fichier + '.' + crypto.randomUUID() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(valeur, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, fichier);
}

function createPlaylistSyncRouter({ express, DATA_DIR, requireAuth, requireAdmin, storageRoot,
  telechargerAudio, importMusic = null, covers = null, playlistJmh = null,
  spawnFn = spawn, binaire = null, horloge = Date.now, délaiMinimalMs = 0 }) {
  const router = express.Router();
  const réglagesFichier = path.join(DATA_DIR, 'playlist-sync.json');
  const étatFichier = path.join(DATA_DIR, 'playlist-sync-etat.json');
  let enCours = false, minuteur = null, minuteurDémarrage = null;

  const lireRéglages = () => lireJson(réglagesFichier, {});
  const écrireRéglages = valeur => écrireJsonAtomique(réglagesFichier, valeur);
  const lireÉtat = () => lireJson(étatFichier, { youtube: {}, cles: {}, ordre: [], derniereSynchro: null, erreurs: [] });
  const écrireÉtat = état => écrireJsonAtomique(étatFichier, état);
  const noterErreur = (état, message) => { état.erreurs = [{ at: new Date(horloge()).toISOString(), message: String(message || '').slice(0, 300) }, ...(état.erreurs || [])].slice(0, HISTORIQUE_ERREURS); };
  const pause = ms => new Promise(r => setTimeout(r, ms));

  router.use(requireAuth, requireAdmin);

  // Réglages : liens des playlists, dossier, délai. Le secret Spotify viendra
  // avec l'étape Spotify ; il n'est jamais renvoyé au navigateur.
  router.get('/settings', (req, res) => {
    const r = lireRéglages();
    res.set('Cache-Control', 'no-store').json({
      configurée: Boolean(r.youtube), youtube: r.youtube || '', nomDossier: r.nomDossier || '',
      delaiJours: Number.isFinite(r.delaiJours) ? r.delaiJours : 3
    });
  });
  router.put('/settings', async (req, res) => {
    const actuel = lireRéglages();
    const lien = String(req.body?.youtube || '').trim();
    let youtube = '';
    if (lien) {
      try {
        const u = new URL(lien);
        const liste = u.searchParams.get('list') || (/^[A-Za-z0-9_-]{10,64}$/.test(lien) ? lien : '');
        if (!liste || !ID_PLAYLIST_YT.test(liste)) throw Error();
        youtube = liste;
      } catch { return res.status(400).json({ error: 'Colle le lien de la playlist YouTube (…/playlist?list=…), publique ou non répertoriée.' }); }
    }
    const nomDossierBrut = String(req.body?.nomDossier || '').trim();
    const delaiJours = Number(req.body?.delaiJours);
    écrireRéglages({
      ...actuel, youtube,
      nomDossier: nomDossierBrut ? nomDossierPlaylist(nomDossierBrut) : actuel.nomDossier || '',
      delaiJours: Number.isFinite(delaiJours) && delaiJours >= 0 && delaiJours <= 30 ? delaiJours : (actuel.delaiJours ?? 3)
    });
    res.json({ ok: true });
  });

  // État : dernière synchro, titres sur le NAS, en attente, échecs.
  router.get('/status', (req, res) => {
    const état = lireÉtat(), réglages = lireRéglages();
    const ok = Object.values(état.youtube || {}).filter(v => v.statut === 'ok');
    res.set('Cache-Control', 'no-store').json({
      enCours, configured: Boolean(réglages.youtube), derniereSynchro: état.derniereSynchro || null,
      telecharges: ok.length, ordre: (état.ordre || []).slice(-100).reverse(),
      enAttente: Object.values(état.youtube || {}).filter(v => v.statut === 'nouveau').length,
      echecs: Object.entries(état.youtube || {}).filter(([, v]) => v.statut === 'échec').map(([id, v]) => ({ id, titre: v.titre, raison: v.raison })),
      erreurs: état.erreurs || []
    });
  });
  router.post('/run', (req, res) => {
    if (!lireRéglages().youtube) return res.status(400).json({ error: 'Règle d\'abord le lien de la playlist YouTube.' });
    if (enCours) return res.status(409).json({ error: 'Une synchronisation est déjà en cours.' });
    res.status(202).json({ ok: true });
    void synchroniser();
  });

  // Dossier dédié : Medias/Musique/<nom de la playlist>, toujours sous le
  // même dossier que la bibliothèque (contrôle anti-lien symbolique comme
  // music-downloads.js).
  function dossierPlaylist(réglages) {
    const racineMusique = path.resolve(storageRoot, 'Medias', 'Musique');
    const dossier = path.join(racineMusique, nomDossierPlaylist(réglages.nomDossier || réglages.nom || 'Playlists synchronisées'));
    if (!cheminSous(racineMusique, dossier)) throw Error('Dossier de playlist invalide.');
    fs.mkdirSync(dossier, { recursive: true });
    if (fs.lstatSync(dossier).isSymbolicLink() || fs.realpathSync(dossier) !== path.resolve(dossier)) throw Error('Dossier redirigé');
    return dossier;
  }
  function cheminSous(dossier, chemin) {
    const dedans = path.resolve(chemin), racine = path.resolve(dossier);
    return dedans === racine || dedans.startsWith(racine + path.sep);
  }

  // Playlist Jellyfin : un fichier .m3u8 dans le dossier, dans l'ordre
  // d'ajout des titres.
  function écrireM3u8(dossier, nom, ordre) {
    const lignes = ['#EXTM3U'];
    for (const titre of ordre) {
      lignes.push('#EXTINF:' + (Number(titre.duree) || -1) + ',' + (titre.artiste ? titre.artiste + ' - ' : '') + titre.titre);
      lignes.push(titre.fichier);
    }
    fs.writeFileSync(path.join(dossier, nom + '.m3u8'), lignes.join('\n') + '\n', 'utf8');
  }

  async function téléchargerUn(vidéo, dossier, réglages, état, utilisateur) {
    const nom = nomFichierTitre(vidéo.artiste, vidéo.titre, vidéo.id);
    const cible = await telechargerAudio({
      videoId: vidéo.id, dossier, nomFichier: nom, binaire: binaire || path.join(__dirname, 'vendor', 'yt-dlp_linux'), spawnFn
    });
    const importé = importMusic ? await importMusic(cible, utilisateur) : null;
    const trackId = importé?.tracks?.[0]?.id;
    if (covers && trackId) void covers.remember(trackId, vidéo.id);
    if (playlistJmh && trackId) playlistJmh(utilisateur, réglages.nomDossier || réglages.nom || 'Playlists synchronisées', [trackId]);
    return { fichier: path.basename(cible), trackId: trackId || null };
  }

  async function synchroniser() {
    if (enCours) return;
    enCours = true;
    try {
      const réglages = lireRéglages(), état = lireÉtat();
      if (!réglages.youtube) return;
      const utilisateur = { username: 'system' };
      const vidéos = await listeYoutube(réglages.youtube, { spawnFn, binaire: binaire || path.join(__dirname, 'vendor', 'yt-dlp_linux') }).catch(e => { noterErreur(état, e.message); return []; });
      const dossier = dossierPlaylist(réglages);
      const àFaire = [];
      for (const v of vidéos) {
        const cle = cleTitre(v.artiste, v.titre);
        const vu = état.youtube[v.id];
        if (vu?.statut === 'ok' || état.cles[cle]) { if (!vu) état.youtube[v.id] = { statut: 'deja', cle }; continue; }
        état.youtube[v.id] ??= { statut: 'nouveau', cle, titre: v.titre };
        àFaire.push({ vidéo: v, cle });
      }
      // 20 titres par passage au maximum, un seul téléchargement à la fois,
      // état écrit après chaque titre (rien de perdu si le NAS redémarre).
      for (const tâche of àFaire.slice(0, 20)) {
        try {
          const résultat = await téléchargerUn(tâche.vidéo, dossier, réglages, état, utilisateur);
          état.youtube[tâche.vidéo.id] = { statut: 'ok', cle: tâche.cle, fichier: résultat.fichier, at: new Date(horloge()).toISOString() };
          état.cles[tâche.cle] = { fichier: résultat.fichier, source: 'youtube', at: new Date(horloge()).toISOString() };
          état.ordre = [...(état.ordre || []), { fichier: résultat.fichier, artiste: tâche.vidéo.artiste, titre: tâche.vidéo.titre, duree: tâche.vidéo.duree }];
        } catch (e) {
          const vu = état.youtube[tâche.vidéo.id] || { cle: tâche.cle, titre: tâche.vidéo.titre };
          vu.statut = 'échec'; vu.raison = String(e.message || 'échec').slice(0, 200); vu.essais = (vu.essais || 0) + 1;
          état.youtube[tâche.vidéo.id] = vu;
          if (/sign in|bot|403|429/i.test(String(e.message))) { noterErreur(état, 'YouTube insiste : le passage s\'arrête ici, nouvel essai au prochain passage.'); break; }
        }
        écrireÉtat(état);
        await pause(5000 + Math.random() * 5000 + délaiMinimalMs);   // ne pas se faire bloquer par YouTube
      }
      écrireM3u8(dossier, nomDossierPlaylist(réglages.nomDossier || réglages.nom || 'Playlists synchronisées'), état.ordre || []);
      état.derniereSynchro = new Date(horloge()).toISOString();
      écrireÉtat(état);
    } finally { enCours = false; }
  }

  function démarrerMinuteur() {
    if (!minuteur && !minuteurDémarrage) {
      // Une synchro 2 min après le démarrage du serveur (pas tout de suite),
      // puis toutes les 30 minutes. unref : ne retient pas le processus.
      minuteurDémarrage = setTimeout(() => { minuteurDémarrage = null; synchroniser().catch(() => {}); }, 2 * 60e3);
      minuteurDémarrage.unref?.();
      minuteur = setInterval(() => synchroniser().catch(() => {}), 30 * 60e3);
      minuteur.unref?.();
    }
  }
  router.use((req, res, next) => { démarrerMinuteur(); next(); });

  return router;
}

module.exports = { createPlaylistSyncRouter, normaliser, cleTitre, nomFichierTitre, nomDossierPlaylist, ID_PLAYLIST_YT, ID_VIDEO_YT };
