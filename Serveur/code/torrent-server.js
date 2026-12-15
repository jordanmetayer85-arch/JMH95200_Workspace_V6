'use strict';
// Téléchargements torrent sur le NAS, forcés dans le tunnel VPN du NAS.
// Garde-fous en dur (les deux couches doivent tomber pour qu'une fuite arrive) :
//  1. Réseau : le moteur (qBittorrent) tourne dans l'application VPN du NAS, dans
//     le même espace réseau que le tunnel WireGuard. Son seul chemin vers
//     Internet est l'interface du tunnel : si le tunnel tombe, le pare-feu du
//     conteneur bloque toute sortie (règle OUTPUT en dur, cf. guide d'installation).
//  2. Application : ce module refuse d'ajouter un téléchargement tant que le
//     tunnel ne répond pas ou que l'adresse publique vue du tunnel est inconnue.
// Classement automatique à la fin : musique → bibliothèque Musique, films →
// bibliothèque Cinéma, applications et livres → leurs dossiers, le reste →
// Téléchargements dans Mes fichiers.
const fs = require('fs'), path = require('path'), crypto = require('crypto');

const AUDIO = new Set(['.mp3', '.flac', '.m4a', '.ogg', '.opus', '.wav', '.aac', '.wma']);
const APPLICATIONS = new Set(['.exe', '.msi', '.apk', '.dmg', '.appimage', '.deb', '.rpm', '.pkg']);
const LIVRES = new Set(['.epub', '.pdf', '.mobi', '.azw3', '.cbz', '.cbr']);
// Chaque torrent est téléchargé dans ce dossier (vu à l'identique par JMH et par
// le moteur : sur le NAS, les deux conteneurs montent le même dossier de stockage).
const DOSSIER_EN_COURS = 'Téléchargements en cours';
const HISTORIQUE_MAX = 50;

function lireConfig(fichier) {
  const env = { url: process.env.JMH_QBITTORRENT_URL, username: process.env.JMH_QBITTORRENT_USER, password: process.env.JMH_QBITTORRENT_PASSWORD };
  try { return { ...env, ...JSON.parse(fs.readFileSync(fichier, 'utf8')) }; } catch { return env; }
}
function ecrireConfig(fichier, valeur) {
  const tmp = fichier + '.' + crypto.randomUUID() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(valeur, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, fichier);
}

// Démon de contrôle du tunnel (l'app VPN du NAS) : même source de vérité que la page VPN.
function lireControleTunnel(DATA_DIR) {
  try {
    const c = JSON.parse(fs.readFileSync(path.join(path.dirname(DATA_DIR), 'vpn', 'controller.json'), 'utf8'));
    if (!c.controlUrl || !c.controlKey) return null;
    return { base: c.controlUrl, key: c.controlKey };
  } catch { return null; }
}
async function tunnelActif(controle) {
  if (!controle) return { ok: false, erreur: 'Le VPN du NAS n\'est pas relié à ce serveur. Téléchargements disponibles sur l\'installation NAS.' };
  try {
    const etat = await fetch(controle.base + '/v1/vpn/status', { headers: { 'X-API-Key': controle.key }, signal: AbortSignal.timeout(5000) });
    if (!etat.ok) throw Error('refus');
    if ((await etat.json()).status !== 'running') return { ok: false, erreur: 'Le tunnel VPN du NAS est arrêté. Démarre le VPN avant de télécharger.' };
    const ip = await fetch(controle.base + '/v1/publicip/ip', { headers: { 'X-API-Key': controle.key }, signal: AbortSignal.timeout(5000) });
    if (!ip.ok || !(await ip.json()).public_ip) return { ok: false, erreur: 'Le tunnel ne répond pas : adresse publique inconnue, téléchargement refusé.' };
    return { ok: true };
  } catch { return { ok: false, erreur: 'Le VPN du NAS ne répond pas : téléchargement refusé.' }; }
}

// Client qBittorrent (API WebUI v2, aucune dépendance).
function createQbClient(cfg) {
  let sid = null;
  async function connexion() {
    const rep = await fetch(cfg.url + '/api/v2/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `username=${encodeURIComponent(cfg.username || '')}&password=${encodeURIComponent(cfg.password || '')}`, signal: AbortSignal.timeout(8000) });
    if (!rep.ok) throw Error('refus');
    sid = (rep.headers.get('set-cookie') || '').match(/SID=([^;]+)/)?.[1] || null;
    if (!sid) throw Error('Identifiants du moteur de téléchargement refusés.');
  }
  return async function qb(route, { method = 'GET', forme, brut, type } = {}) {
    if (!sid) await connexion();
    const rep = await fetch(cfg.url + route, {
      method, headers: { Cookie: 'SID=' + sid, ...(type ? { 'Content-Type': type } : {}) },
      body: brut ?? (forme ? new URLSearchParams(forme).toString() : undefined), signal: AbortSignal.timeout(15000)
    });
    if (rep.status === 403) { sid = null; await connexion(); return qb(route, { method, forme, brut, type }); }
    if (!rep.ok) throw Error('Le moteur de téléchargement a refusé : ' + route);
    const texte = await rep.text();
    if (!texte) return null;
    try { return JSON.parse(texte); } catch { return texte; } // « Ok. » sur les ajouts
  };
}

function dossierTelephone(root, relatif) {
  const dir = path.join(root, relatif);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
function nomLibre(dir, nom) {
  let cible = path.join(dir, nom);
  if (!fs.existsSync(cible)) return cible;
  const ext = path.extname(nom), base = nom.slice(0, -ext.length || undefined);
  for (let n = 2; fs.existsSync(cible); n++) cible = path.join(dir, `${base} (${n})${ext}`);
  return cible;
}
function classerFichier(nom, videoTypes) {
  const ext = path.extname(nom).toLowerCase();
  if (AUDIO.has(ext)) return { type: 'musique' };
  if (videoTypes && Object.hasOwn(videoTypes, ext)) return { type: 'film' };
  if (APPLICATIONS.has(ext)) return { type: 'application' };
  if (LIVRES.has(ext)) return { type: 'livre' };
  return { type: 'fichier' };
}
function parcourir(dir, base = '') {
  const sorties = [];
  for (const entrée of fs.readdirSync(dir, { withFileTypes: true })) {
    const relatif = base ? base + '/' + entrée.name : entrée.name;
    if (entrée.isDirectory()) sorties.push(...parcourir(path.join(dir, entrée.name), relatif));
    else if (entrée.isFile() && !entrée.name.startsWith('.')) sorties.push({ relatif, absolu: path.join(dir, entrée.name) });
  }
  return sorties;
}

function createTorrentRouter({ express, DATA_DIR, requireAuth, requirePermission, requireAdmin, storageRoot, importMusic = null, importFilms = null, videoTypes = null, horloge = Date.now }) {
  const router = express.Router();
  const configPath = path.join(DATA_DIR, 'torrent.json');
  const historiquePath = path.join(DATA_DIR, 'torrent_historique.json');
  const config = () => lireConfig(configPath);
  const moteurPrêt = () => Boolean(config().url);
  const rangementEnCours = new Set();
  let minuteur = null;

  const lireHistorique = () => { try { return JSON.parse(fs.readFileSync(historiquePath, 'utf8')); } catch { return []; } };
  const écrireHistorique = liste => { const tmp = historiquePath + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(liste.slice(0, HISTORIQUE_MAX)), { mode: 0o600 }); fs.renameSync(tmp, historiquePath); };

  router.use(requireAuth, requirePermission('canUseVpn'));

  // Réglages du moteur (administrateur) : l'adresse du qBittorrent du NAS et ses identifiants.
  router.get('/settings', requireAdmin, (req, res) => res.set('Cache-Control', 'no-store').json({ configured: moteurPrêt(), url: config().url || '', username: config().username || '', hasPassword: Boolean(config().password) }));
  router.put('/settings', requireAdmin, async (req, res) => {
    const url = String(req.body?.url || '').trim();
    if (url && !/^https?:\/\//.test(url)) return res.status(400).json({ error: 'L\'adresse du moteur doit commencer par http:// ou https://.' });
    ecrireConfig(configPath, { ...config(), url, username: String(req.body?.username || '').trim(), password: req.body?.password === '' ? undefined : String(req.body?.password || config().password || '') });
    res.json({ ok: true });
  });

  // État complet pour la page : VPN, moteur, liste des torrents, historique du classement.
  router.get('/status', async (req, res) => {
    const cfg = config(), controle = lireControleTunnel(DATA_DIR);
    const vpn = await tunnelActif(controle);
    let torrents = [], moteur = null;
    if (moteurPrêt()) {
      try {
        const qb = createQbClient(cfg);
        torrents = (await qb('/api/v2/torrents/info')).filter(t => t.category === 'jmh').map(t => ({
          hash: t.hash, nom: t.name, état: t.state, progression: t.progress, vitesse: t.dlspeed, taille: t.size, pairs: t.num_leechs
        }));
        moteur = await qb('/api/v2/app/version').catch(() => null);
      } catch { moteur = null; }
    }
    res.set('Cache-Control', 'no-store').json({ configured: moteurPrêt(), moteur, vpn, torrents, rangés: lireHistorique() });
  });

  // Ajout : lien magnet (JSON) ou fichier .torrent (multipart).
  const ajouter = async (req, res, magnet) => {
    if (!moteurPrêt()) return res.status(503).json({ error: 'Le moteur de téléchargement n\'est pas réglé. Demande à l\'administrateur (Paramètres → Téléchargements).' });
    const garde = await tunnelActif(lireControleTunnel(DATA_DIR));
    if (!garde.ok) return res.status(423).json({ error: garde.erreur });
    const staging = dossierTelephone(path.resolve(storageRoot), DOSSIER_EN_COURS);
    try {
      const qb = createQbClient(config());
      if (magnet) await qb('/api/v2/torrents/add', { method: 'POST', type: 'application/x-www-form-urlencoded', brut: `urls=${encodeURIComponent(magnet)}&savepath=${encodeURIComponent(path.join(staging, magnet.match(/btih:([a-zA-Z0-9]+)/i)?.[1]?.toLowerCase() || crypto.randomUUID()))}&category=jmh` });
      else {
        const bordure = '----jmh' + crypto.randomUUID(), fichier = req.file?.buffer;
        if (!fichier) return res.status(400).json({ error: 'Fichier .torrent manquant.' });
        const parties = [`--${bordure}`, 'Content-Disposition: form-data; name="savepath"', '', staging, `--${bordure}`, 'Content-Disposition: form-data; name="category"', '', 'jmh',
          `--${bordure}`, `Content-Disposition: form-data; name="torrents"; filename="${req.file.originalname.replace(/"/g, '')}"`, 'Content-Type: application/x-bittorrent', ''].join('\r\n');
        await qb('/api/v2/torrents/add', { method: 'POST', type: 'multipart/form-data; boundary=' + bordure, brut: Buffer.concat([Buffer.from(parties + '\r\n'), fichier, Buffer.from(`\r\n--${bordure}--\r\n`)]) });
      }
      démarrerSurveillance();
      res.status(202).json({ ok: true });
    } catch (e) { res.status(503).json({ error: 'Le moteur de téléchargement du NAS n\'a pas répondu. Vérifie les réglages.' }); }
  };
  router.post('/add-magnet', (req, res) => {
    const magnet = String(req.body?.magnet || '').trim();
    if (!/^magnet:\?xt=urn:btih:/i.test(magnet) || magnet.length > 4096) return res.status(400).json({ error: 'Colle un lien magnet valide (magnet:?xt=urn:btih:…).' });
    return ajouter(req, res, magnet);
  });
  router.post('/add-fichier', require('multer')({ storage: require('multer').memoryStorage(), limits: { fileSize: 1024 * 1024 } }).single('torrent'), (req, res) => {
    const nom = path.basename(req.file?.originalname || '');
    if (!/\.torrent$/i.test(nom)) return res.status(400).json({ error: 'Choisis un fichier .torrent.' });
    return ajouter(req, res, null);
  });

  router.post('/pause', async (req, res) => { try { await createQbClient(config())('/api/v2/torrents/pause', { method: 'POST', forme: { hashes: String(req.body?.hash || '') } }); res.json({ ok: true }); } catch { res.status(503).json({ error: 'Le moteur n\'a pas répondu.' }); } });
  router.post('/resume', async (req, res) => { try { await createQbClient(config())('/api/v2/torrents/resume', { method: 'POST', forme: { hashes: String(req.body?.hash || '') } }); res.json({ ok: true }); } catch { res.status(503).json({ error: 'Le moteur n\'a pas répondu.' }); } });
  router.post('/remove', async (req, res) => { try { await createQbClient(config())('/api/v2/torrents/delete', { method: 'POST', forme: { hashes: String(req.body?.hash || ''), deleteFiles: req.body?.files ? 'true' : 'false' } }); res.json({ ok: true }); } catch { res.status(503).json({ error: 'Le moteur n\'a pas répondu.' }); } });

  // Classement automatique : à la fin d'un torrent, chaque fichier rejoint sa
  // destination (musique et films importés dans leurs bibliothèques).
  async function ranger(hash, utilisateur) {
    const cfg = config(), staging = path.join(path.resolve(storageRoot), DOSSIER_EN_COURS), qb = createQbClient(cfg);
    const [info] = await qb('/api/v2/torrents/info').then(liste => liste.filter(t => t.hash === hash && t.progress >= 1));
    if (!info) return false;
    const fichiers = await qb('/api/v2/torrents/files?hash=' + hash);
    const racine = info.save_path && fs.existsSync(info.save_path) ? info.save_path : staging;
    const destinations = [];
    for (const fichier of fichiers) {
      const source = path.join(racine, fichier.name);
      if (!fs.existsSync(source) || !fs.statSync(source).isFile()) continue;
      const genre = classerFichier(fichier.name, videoTypes);
      const cible = nomLibre(dossierTelephone(path.resolve(storageRoot), { musique: 'Medias/Musique/Ajouts', film: 'Medias/Films/Ajouts', application: 'Applications', livre: 'Livres', fichier: 'Téléchargements' }[genre.type]), path.basename(fichier.name));
      fs.renameSync(source, cible);
      destinations.push({ fichier: path.basename(cible), type: genre.type });
      if (genre.type === 'musique' && importMusic) { try { await importMusic(cible, utilisateur); } catch (e) { destinations.push({ fichier: path.basename(cible), type: 'erreur-import-musique' }); } }
      if (genre.type === 'film' && importFilms) { try { await importFilms([cible], utilisateur); } catch (e) { destinations.push({ fichier: path.basename(cible), type: 'erreur-import-film' }); } }
    }
    const restants = fs.existsSync(racine) && racine.startsWith(staging) ? parcourir(racine).length : 0;
    if (!restants) await qb('/api/v2/torrents/delete', { method: 'POST', forme: { hashes: hash, deleteFiles: 'false' } }).catch(() => {});
    const historique = lireHistorique();
    historique.unshift({ hash, nom: info.name, destinations, utilisateur: utilisateur?.username || '?', at: new Date(horloge()).toISOString() });
    écrireHistorique(historique);
    return true;
  }
  async function surveiller() {
    if (!moteurPrêt() || rangementEnCours.size) return;
    let torrents = [];
    try { torrents = (await createQbClient(config())('/api/v2/torrents/info')).filter(t => t.category === 'jmh'); } catch { return; }
    const àRanger = torrents.filter(t => t.progress >= 1 && ['pausedUP', 'stoppedUP', 'uploading'].includes(t.state) && !rangementEnCours.has(t.hash));
    for (const t of àRanger) {
      rangementEnCours.add(t.hash);
      ranger(t.hash, { username: 'system' }).catch(() => {}).finally(() => rangementEnCours.delete(t.hash));
    }
    if (!minuteur) return;
    if (!torrents.some(t => t.progress < 1)) { clearInterval(minuteur); minuteur = null; }
  }
  function démarrerSurveillance() { if (!minuteur) minuteur = setInterval(() => surveiller().catch(() => {}), 15000); }

  router.post('/ranger', async (req, res) => {
    const hash = String(req.body?.hash || '');
    if (!/^[a-f0-9]{40}$/i.test(hash)) return res.status(400).json({ error: 'Torrent inconnu.' });
    if (rangementEnCours.has(hash)) return res.status(409).json({ error: 'Classement déjà en cours.' });
    rangementEnCours.add(hash);
    try { const fait = await ranger(hash, req.session.user); res.json({ ok: fait }); }
    catch (e) { res.status(503).json({ error: 'Le classement a échoué : ' + (e.message || 'dossier inaccessible.') }); }
    finally { rangementEnCours.delete(hash); }
  });

  return router;
}

module.exports = { createTorrentRouter, classerFichier };
