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

// ---- Lecture de la playlist Spotify (liste seulement, jamais de téléchargement
// direct : les morceaux Spotify sont protégés, le son vient de YouTube) -------

const ID_SPOTIFY = /^[A-Za-z0-9]{22}$/;
// Jeton : le mode développement Spotify (2026) limite l'accès aux playlists
// du compte connecté, donc on privilégie le refresh token du compte de
// Jordan ; client credentials reste en secours pour une playlist publique.
async function jetonSpotify(identifiants, { fetchApi = fetch } = {}) {
  const { clientId, clientSecret, refreshToken } = identifiants || {};
  if (!clientId || !clientSecret) throw Error('Renseigne le Client ID et le Client Secret de l\'application Spotify dans les réglages.');
  const corps = refreshToken
    ? 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(refreshToken)
    : 'grant_type=client_credentials';
  const rep = await fetchApi('https://accounts.spotify.com/api/token', {
    method: 'POST', signal: AbortSignal.timeout(10000),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: 'Basic ' + Buffer.from(clientId + ':' + clientSecret).toString('base64') },
    body: corps
  });
  if (rep.status === 429) throw Error('Spotify demande de patienter (trop de demandes).');
  if (!rep.ok) throw Error(refreshToken ? 'Spotify a refusé le jeton : vérifie le Client ID, le Client Secret et le refresh token.' : 'Spotify a refusé les identifiants de l\'application. Si ta playlist est privée, il faut aussi un refresh token (mode développement 2026).');
  return (await rep.json()).access_token;
}
async function listeSpotify(playlistId, identifiants, { fetchApi = fetch } = {}) {
  if (!ID_SPOTIFY.test(playlistId || '')) throw Error('Identifiant de playlist Spotify invalide.');
  const jeton = await jetonSpotify(identifiants, { fetchApi });
  const titres = [];
  // Route actuelle : /playlists/{id}/items (migration de février 2026) ;
  // l'ancienne /tracks reste en repli pour les applications déjà validées.
  let route = 'items';
  let url = `https://api.spotify.com/v1/playlists/${playlistId}/${route}?limit=100&fields=next,items(added_at,track(id,name,duration_ms,artists(name)))`;
  for (let page = 0; url && page < 50; page++) {
    const rep = await fetchApi(url, { headers: { Authorization: 'Bearer ' + jeton }, signal: AbortSignal.timeout(10000) });
    if (rep.status === 429) throw Error('Spotify demande de patienter.');
    if (rep.status === 404 && route === 'items') {   // application créée avant la migration
      route = 'tracks';
      url = `https://api.spotify.com/v1/playlists/${playlistId}/tracks?limit=100&fields=next,items(added_at,track(id,name,duration_ms,artists(name)))`;
      page--; continue;
    }
    if (!rep.ok) throw Error('Spotify n\'a pas donné la playlist (' + rep.status + '). Vérifie que la playlist est celle du compte de l\'application (mode développement 2026).');
    const json = await rep.json();
    for (const { added_at, track } of json.items || []) {
      if (!track?.id || !ID_SPOTIFY.test(track.id)) continue;   // titres locaux, podcasts
      titres.push({ id: track.id, titre: track.name, artiste: (track.artists || []).map(a => a.name).join(', '),
        duree: Math.round((track.duration_ms || 0) / 1000), ajouteLe: added_at });
    }
    url = json.next && json.next.startsWith('https://api.spotify.com/') ? json.next : null;
  }
  return titres;
}

// Recherche YouTube d'un titre Spotify : même binaire et mêmes garde-fous.
// On garde le premier résultat dont la durée colle (± 15 s).
function rechercherSurYoutube(artiste, titre, { spawnFn = spawn, binaire, horloge = Date.now } = {}) {
  const args = ['--ignore-config', '--no-plugin-dirs', '--no-cache-dir', '--no-update', '--flat-playlist',
    '--dump-single-json', '--socket-timeout', '15', '--', 'ytsearch5:' + artiste + ' - ' + titre + ' audio'];
  return new Promise((resolve, reject) => {
    const enfant = spawnFn(binaire, args, { shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    let sortie = '', erreurs = '';
    const minuteur = setTimeout(() => enfant.kill('SIGKILL'), 60000);
    enfant.stdout.on('data', b => { sortie += b; if (sortie.length > 20e6) enfant.kill('SIGKILL'); });
    enfant.stderr.on('data', b => { erreurs = (erreurs + b).slice(-4000); });
    enfant.once('error', () => { clearTimeout(minuteur); reject(Error('L\'outil de recherche n\'a pas démarré.')); });
    enfant.once('close', code => {
      clearTimeout(minuteur);
      if (code !== 0) return reject(Error('La recherche YouTube n\'a pas répondu.'));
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
  telechargerAudio, importMusic = null, covers = null, playlistJmh = null, fetchApi = fetch,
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

  // Jellyfin (facultatif) : demander un balayage de la bibliothèque après
  // des ajouts. La clé API va dans les réglages, jamais dans le code ni les
  // journaux.
  async function rafraichirJellyfin(réglages) {
    const adresse = String(réglages.jellyfinUrl || '').trim().replace(/\/+$/, '');
    const clé = String(réglages.jellyfinApiKey || '');
    if (!adresse || !clé) return;
    if (!/^https?:\/\//.test(adresse)) throw Error('Adresse Jellyfin invalide (http ou https attendu).');
    const rep = await fetchApi(adresse + '/Library/Refresh', {
      method: 'POST', signal: AbortSignal.timeout(10000),
      headers: { 'X-Emby-Token': clé }
    });
    if (!rep.ok) throw Error('Jellyfin a refusé le balayage (' + rep.status + ').');
  }

  router.use(requireAuth, requireAdmin);

  // Réglages : liens des playlists, dossier, délai, application Spotify.
  // Les secrets ne sont jamais renvoyés au navigateur (seul « enregistré »).
  router.get('/settings', (req, res) => {
    const r = lireRéglages();
    res.set('Cache-Control', 'no-store').json({
      configurée: Boolean(r.youtube || r.spotify), youtube: r.youtube || '', nomDossier: r.nomDossier || '',
      delaiJours: Number.isFinite(r.delaiJours) ? r.delaiJours : 3,
      spotify: r.spotify || '', spotifyClientId: r.spotifyClientId || '',
      spotifySecretEnregistré: Boolean(r.spotifyClientSecret), spotifyJetonEnregistré: Boolean(r.spotifyRefreshToken),
      jellyfinUrl: r.jellyfinUrl || '', jellyfinCleEnregistrée: Boolean(r.jellyfinApiKey)
    });
  });
  router.put('/settings', async (req, res) => {
    const actuel = lireRéglages();
    const lien = String(req.body?.youtube || '').trim();
    let youtube = '';
    if (lien) {
      // Lien complet (…/playlist?list=…) ou identifiant brut (PL…).
      let liste = '';
      try { liste = new URL(lien).searchParams.get('list') || ''; } catch { /* pas une URL : identifiant brut */ }
      if (!liste && /^[A-Za-z0-9_-]{10,64}$/.test(lien)) liste = lien;
      if (!liste || !ID_PLAYLIST_YT.test(liste)) return res.status(400).json({ error: 'Colle le lien de la playlist YouTube (…/playlist?list=…), publique ou non répertoriée.' });
      youtube = liste;
    }
    const spotify = String(req.body?.spotify || '').trim();
    if (spotify && !ID_SPOTIFY.test(spotify)) {
      // On accepte aussi un lien complet de playlist Spotify.
      try { const u = new URL(spotify); const m = /\/playlist\/([A-Za-z0-9]{22})/.exec(u.pathname); if (!m) throw Error(); return await enregistrer(req, res, actuel, { youtube, spotify: m[1] }); }
      catch { return res.status(400).json({ error: 'Colle le lien de la playlist Spotify ou son identifiant (22 lettres et chiffres).' }); }
    }
    return await enregistrer(req, res, actuel, { youtube, spotify });
  });
  async function enregistrer(req, res, actuel, { youtube, spotify }) {
    const nomDossierBrut = String(req.body?.nomDossier || '').trim();
    const delaiJours = Number(req.body?.delaiJours);
    // Une playlist envoyée vide ne doit pas effacer celle déjà enregistrée
    // (sinon un PUT qui ne change que les identifiants perd la playlist).
    const suivants = {
      ...actuel,
      youtube: youtube || actuel.youtube || '',
      spotify: spotify || actuel.spotify || '',
      nomDossier: nomDossierBrut ? nomDossierPlaylist(nomDossierBrut) : actuel.nomDossier || '',
      delaiJours: Number.isFinite(delaiJours) && delaiJours >= 0 && delaiJours <= 30 ? delaiJours : (actuel.delaiJours ?? 3),
      spotifyClientId: String(req.body?.spotifyClientId || '').trim() || actuel.spotifyClientId || ''
    };
    // Les secrets ne sont remplacés que si une valeur est fournie ; jamais
    // renvoyés ensuite. Une clé fournie est testée avant enregistrement.
    const secret = String(req.body?.spotifyClientSecret || '');
    const jeton = String(req.body?.spotifyRefreshToken || '');
    if (secret) suivants.spotifyClientSecret = secret;
    if (jeton) suivants.spotifyRefreshToken = jeton;
    // Jellyfin (facultatif) : adresse rangée sans barre finale, clé jamais
    // renvoyée ; vide = on garde celle déjà enregistrée.
    const adresseJellyfin = String(req.body?.jellyfinUrl || '').trim().replace(/\/+$/, '');
    if (adresseJellyfin) {
      if (!/^https?:\/\/.+/.test(adresseJellyfin)) return res.status(400).json({ error: 'Adresse Jellyfin invalide : colle une adresse qui commence par http:// ou https://.' });
      suivants.jellyfinUrl = adresseJellyfin;
    }
    const cléJellyfin = String(req.body?.jellyfinApiKey || '');
    if (cléJellyfin) suivants.jellyfinApiKey = cléJellyfin;
    if (suivants.spotify && (req.body?.spotifyClientSecret != null || suivants.spotifyClientSecret)) {
      try {
        await jetonSpotify({ clientId: suivants.spotifyClientId, clientSecret: suivants.spotifyClientSecret, refreshToken: suivants.spotifyRefreshToken });
      } catch (e) { return res.status(400).json({ error: e.message + ' Rien n\'a été enregistré.' }); }
    }
    écrireRéglages(suivants);
    res.json({ ok: true });
  }

  // État : dernière synchro, titres sur le NAS, en attente, échecs.
  router.get('/status', (req, res) => {
    const état = lireÉtat(), réglages = lireRéglages();
    const ok = Object.values(état.youtube || {}).filter(v => v.statut === 'ok');
    // Détail des titres en attente, pour la page (« attend YouTube encore 2 jours »).
    const delai = (Number.isFinite(réglages.delaiJours) ? réglages.delaiJours : 3) * 864e5;
    const attente = [
      ...Object.values(état.youtube || {}).filter(v => v.statut === 'nouveau')
        .map(v => ({ titre: (v.artiste ? v.artiste + ' - ' : '') + (v.titre || v.id), source: 'youtube', message: 'Sera téléchargé à la prochaine synchronisation.' })),
      ...Object.values(état.spotify || {}).filter(v => v.statut === 'attend')
        .map(v => {
          const reste = Math.max(0, Math.ceil((Date.parse(v.premiereFois) + delai - horloge()) / 864e5));
          return { titre: (v.artiste ? v.artiste + ' - ' : '') + v.titre, source: 'spotify', message: 'Attend YouTube encore ' + reste + ' jour' + (reste > 1 ? 's' : '') + '.' };
        })
    ];
    res.set('Cache-Control', 'no-store').json({
      enCours, configured: Boolean(réglages.youtube || réglages.spotify), derniereSynchro: état.derniereSynchro || null,
      telecharges: ok.length, ordre: (état.ordre || []).slice(-100).reverse(), attente,
      enAttente: Object.values(état.youtube || {}).filter(v => v.statut === 'nouveau').length
        + Object.values(état.spotify || {}).filter(v => v.statut === 'attend').length,
      introuvables: Object.entries(état.spotify || {}).filter(([, v]) => v.statut === 'introuvable').map(([id, v]) => ({ id, titre: v.titre, essais: v.essais })),
      echecs: Object.entries(état.youtube || {}).filter(([, v]) => v.statut === 'échec').map(([id, v]) => ({ id, titre: v.titre, raison: v.raison })),
      erreurs: état.erreurs || []
    });
  });
  router.post('/run', (req, res) => {
    if (!lireRéglages().youtube && !lireRéglages().spotify) return res.status(400).json({ error: 'Règle d\'abord le lien d\'une playlist (YouTube ou Spotify).' });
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
      if (!réglages.youtube && !réglages.spotify) return;
      const utilisateur = { username: 'system' };
      const outils = { spawnFn, binaire: binaire || path.join(__dirname, 'vendor', 'yt-dlp_linux'), horloge };
      état.spotify ??= {};
      const vidéos = réglages.youtube ? await listeYoutube(réglages.youtube, outils).catch(e => { noterErreur(état, e.message); return []; }) : [];
      let titresSpotify = [];
      if (réglages.spotify) {
        try { titresSpotify = await listeSpotify(réglages.spotify, { clientId: réglages.spotifyClientId, clientSecret: réglages.spotifyClientSecret, refreshToken: réglages.spotifyRefreshToken }, outils); }
        catch (e) { noterErreur(état, e.message); titresSpotify = []; }
      }
      const dossier = dossierPlaylist(réglages);
      const àFaire = [];
      for (const v of vidéos) {
        const cle = cleTitre(v.artiste, v.titre);
        const vu = état.youtube[v.id];
        if (vu?.statut === 'ok' || état.cles[cle]) { if (!vu) état.youtube[v.id] = { statut: 'deja', cle }; continue; }
        état.youtube[v.id] ??= { statut: 'nouveau', cle, titre: v.titre };
        àFaire.push({ vidéo: v, cle, source: 'youtube' });
      }
      // Spotify : la liste est lue, jamais téléchargée directement. Un titre
      // absent du NAS attend le délai (le temps que Jordan l'ajoute sur
      // YouTube), puis est recherché sur YouTube (durée à ± 15 s).
      const delai = (Number.isFinite(réglages.delaiJours) ? réglages.delaiJours : 3) * 864e5;
      for (const t of titresSpotify) {
        const cle = cleTitre(t.artiste, t.titre);
        if (état.cles[cle] || àFaire.some(a => a.cle === cle)) continue;
        const vu = état.spotify[t.id] ??= { premiereFois: new Date(horloge()).toISOString(), essais: 0, cle, titre: t.titre, artiste: t.artiste, duree: t.duree };
        if (horloge() - Date.parse(vu.premiereFois) < delai) { vu.statut = 'attend'; continue; }
        if (vu.essais >= 3 || vu.statut === 'ok') continue;
        àFaire.push({ source: 'spotify', cle, titre: t.titre, artiste: t.artiste, duree: t.duree, spotifyId: t.id });
      }
      // 20 titres par passage au maximum, un seul téléchargement à la fois,
      // état écrit après chaque titre (rien de perdu si le NAS redémarre).
      let ajouts = 0;
      for (const tâche of àFaire.slice(0, 20)) {
        try {
          let vidéo = tâche.vidéo;
          if (tâche.source === 'spotify') {
            const résultats = await rechercherSurYoutube(tâche.artiste, tâche.titre, outils);
            vidéo = résultats.find(e => Math.abs((e.duree || 0) - (tâche.duree || 0)) <= 15);
            if (!vidéo) {
              const vu = état.spotify[tâche.spotifyId];
              vu.essais++; vu.statut = vu.essais >= 3 ? 'introuvable' : 'attend';
              écrireÉtat(état);
              await pause(5000 + Math.random() * 5000 + délaiMinimalMs);
              continue;
            }
          }
          const résultat = await téléchargerUn(vidéo, dossier, réglages, état, utilisateur);
          ajouts++;
          if (tâche.source === 'spotify') état.spotify[tâche.spotifyId] = { ...état.spotify[tâche.spotifyId], statut: 'ok', fichier: résultat.fichier, at: new Date(horloge()).toISOString() };
          else état.youtube[vidéo.id] = { statut: 'ok', cle: tâche.cle, fichier: résultat.fichier, at: new Date(horloge()).toISOString() };
          état.cles[tâche.cle] = { fichier: résultat.fichier, source: tâche.source, at: new Date(horloge()).toISOString() };
          état.ordre = [...(état.ordre || []), { fichier: résultat.fichier, artiste: tâche.source === 'spotify' ? tâche.artiste : (vidéo.artiste || tâche.artiste), titre: tâche.source === 'spotify' ? tâche.titre : vidéo.titre, duree: tâche.source === 'spotify' ? tâche.duree : vidéo.duree }];
        } catch (e) {
          const vu = (tâche.source === 'spotify' ? état.spotify[tâche.spotifyId] : état.youtube[tâche.vidéo.id]) || { cle: tâche.cle, titre: tâche.titre };
          vu.essais = (vu.essais || 0) + 1;
          if (tâche.source === 'spotify') { vu.statut = vu.essais >= 3 ? 'introuvable' : 'attend'; vu.raison = String(e.message || '').slice(0, 200); }
          else { vu.statut = 'échec'; vu.raison = String(e.message || 'échec').slice(0, 200); état.youtube[tâche.vidéo.id] = vu; }
          if (/sign in|bot|403|429/i.test(String(e.message))) { noterErreur(état, 'YouTube insiste : le passage s\'arrête ici, nouvel essai au prochain passage.'); break; }
        }
        écrireÉtat(état);
        await pause(5000 + Math.random() * 5000 + délaiMinimalMs);   // ne pas se faire bloquer par YouTube
      }
      écrireM3u8(dossier, nomDossierPlaylist(réglages.nomDossier || réglages.nom || 'Playlists synchronisées'), état.ordre || []);
      // Des titres ont été ajoutés : prévenir Jellyfin de balayer la
      // bibliothèque (facultatif, l'échec n'arrête pas la synchronisation).
      if (ajouts && réglages.jellyfinUrl && réglages.jellyfinApiKey) {
        try { await rafraichirJellyfin(réglages); }
        catch (e) { noterErreur(état, 'Jellyfin : ' + e.message); }
      }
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

module.exports = { createPlaylistSyncRouter, normaliser, cleTitre, nomFichierTitre, nomDossierPlaylist, ID_PLAYLIST_YT, ID_VIDEO_YT, listeSpotify, jetonSpotify, rechercherSurYoutube, ID_SPOTIFY };
