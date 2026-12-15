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
  if (!controle) return { ok: false, erreur: 'Le VPN du NAS n\'est pas encore relié à ce serveur : voir le guide « Téléchargements sur le NAS » (Documentation/NAS-TELECHARGEMENTS.md).' };
  try {
    const etat = await fetch(controle.base + '/v1/vpn/status', { headers: { 'X-API-Key': controle.key }, signal: AbortSignal.timeout(5000) });
    if (!etat.ok) throw Error('refus');
    if ((await etat.json()).status !== 'running') return { ok: false, erreur: 'Le tunnel VPN du NAS est arrêté. Démarre le VPN avant de télécharger.' };
    const ip = await fetch(controle.base + '/v1/publicip/ip', { headers: { 'X-API-Key': controle.key }, signal: AbortSignal.timeout(5000) });
    if (!ip.ok || !(await ip.json()).public_ip) return { ok: false, erreur: 'Le tunnel ne répond pas : adresse publique inconnue, téléchargement refusé.' };
    return { ok: true };
  } catch { return { ok: false, erreur: 'Le VPN du NAS ne répond pas : téléchargement refusé.' }; }
}

// Cookie de session du moteur : « SID=… » classique ou « QBT_SID_<port>=… »
// (qBittorrent récent avec la protection CSRF activée).
function extraireSid(entête) {
  const m = String(entête || '').match(/(?:^|;)\s*(?:QBT_)?SID(?:_\d+)?=([^;]+)/);
  return m ? m[1] : null;
}

// Client qBittorrent (API WebUI v2, aucune dépendance).
function createQbClient(cfg) {
  let sid = null;
  async function connexion() {
    const rep = await fetch(cfg.url + '/api/v2/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `username=${encodeURIComponent(cfg.username || '')}&password=${encodeURIComponent(cfg.password || '')}`, signal: AbortSignal.timeout(8000) });
    if (!rep.ok) throw Error('refus');
    sid = extraireSid(rep.headers.get('set-cookie'));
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
// Vrai si `chemin` est `dossier` lui-même ou vit dedans (anti-sortie de dossier).
function cheminSous(dossier, chemin) {
  const dedans = path.resolve(chemin);
  const racine = path.resolve(dossier);
  return dedans === racine || dedans.startsWith(racine + path.sep);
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
// Destination de chaque type de fichier classé. Les applications (exe, msi,
// apk…) ne sont PAS installées automatiquement : elles vont dans un dossier
// dédié, à vérifier avant d'ouvrir.
const DOSSIERS_CLASSEMENT = {
  musique: 'Medias/Musique/Ajouts',
  film: 'Medias/Films/Ajouts',
  application: 'Téléchargements/À vérifier',
  livre: 'Livres',
  fichier: 'Téléchargements'
};
function parcourir(dir, base = '') {
  const sorties = [];
  for (const entrée of fs.readdirSync(dir, { withFileTypes: true })) {
    const relatif = base ? base + '/' + entrée.name : entrée.name;
    if (entrée.isDirectory()) sorties.push(...parcourir(path.join(dir, entrée.name), relatif));
    else if (entrée.isFile() && !entrée.name.startsWith('.')) sorties.push({ relatif, absolu: path.join(dir, entrée.name) });
  }
  return sorties;
}

function createTorrentRouter({ express, DATA_DIR, requireAuth, requirePermission, requireAdmin, storageRoot, importMusic = null, importFilms = null, videoTypes = null, horloge = Date.now, intervalleSurveillanceMs = 15000 }) {
  const router = express.Router();
  const configPath = path.join(DATA_DIR, 'torrent.json');
  const historiquePath = path.join(DATA_DIR, 'torrent_historique.json');
  const config = () => lireConfig(configPath);
  const moteurPrêt = () => Boolean(config().url);
  const rangementEnCours = new Set();
  let minuteur = null;
  // Garde-fou VPN : torrents mis en pause par la surveillance quand le tunnel
  // tombe, repris automatiquement à son retour (vpnEnPause affiché sur la page).
  let vpnEnPause = false;
  const hashesEnPauseVpn = new Set();

  const lireHistorique = () => { try { return JSON.parse(fs.readFileSync(historiquePath, 'utf8')); } catch { return []; } };
  const écrireHistorique = liste => { const tmp = historiquePath + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(liste.slice(0, HISTORIQUE_MAX)), { mode: 0o600 }); fs.renameSync(tmp, historiquePath); };

  router.use(requireAuth, requirePermission('canUseVpn'));

  // Réglages du moteur (administrateur) : l'adresse du qBittorrent du NAS et ses identifiants.
  router.get('/settings', requireAdmin, (req, res) => res.set('Cache-Control', 'no-store').json({ configured: moteurPrêt(), url: config().url || '', username: config().username || '', hasPassword: Boolean(config().password) }));
  // La connexion est testée avant l'enregistrement : une adresse fausse ne
  // peut pas remplacer un réglage qui marche.
  router.put('/settings', requireAdmin, async (req, res) => {
    const url = String(req.body?.url || '').trim(), username = String(req.body?.username || '').trim();
    if (!url && username) return res.status(400).json({ error: 'Donne l\'adresse du moteur, ou vide aussi l\'identifiant.' });
    if (url && !/^https?:\/\//.test(url)) return res.status(400).json({ error: 'L\'adresse du moteur doit commencer par http:// ou https://.' });
    const candidat = { ...config(), url, username, password: req.body?.password === '' || req.body?.password == null ? undefined : String(req.body?.password || config().password || '') };
    if (url) {
      try { await createQbClient(candidat)('/api/v2/app/version'); }
      catch { return res.status(503).json({ error: 'Le moteur ne répond pas à cette adresse (ou identifiants refusés). Vérifie et réessaie : rien n\'a été enregistré.' }); }
    }
    ecrireConfig(configPath, { ...config(), url, username, password: candidat.password });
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
    res.set('Cache-Control', 'no-store').json({ configured: moteurPrêt(), moteur, vpn, enPauseVpn: vpnEnPause, torrents, rangés: lireHistorique() });
  });

  // Ajout : lien magnet (JSON) ou fichier .torrent (multipart).
  const ajouter = async (req, res, magnet) => {
    if (!moteurPrêt()) return res.status(503).json({ error: 'Le moteur de téléchargement n\'est pas réglé : remplis « Réglages du moteur » en bas de la page Téléchargements (administrateur).' });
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

  // Les routes d'action n'acceptent qu'un hash de torrent (40 caractères
  // hexadécimaux), appartenant à la catégorie jmh : aucun autre torrent du
  // NAS n'est jamais touché, même par erreur.
  const hashValide = hash => /^[a-f0-9]{40}$/i.test(String(hash || ''));
  async function torrentJmh(hash) {
    try {
      const [t] = await createQbClient(config())('/api/v2/torrents/info?hashes=' + hash);
      return Boolean(t && t.category === 'jmh');
    } catch { return false; }
  }
  router.post('/pause', async (req, res) => {
    if (!hashValide(req.body?.hash)) return res.status(400).json({ error: 'Torrent inconnu.' });
    if (!await torrentJmh(req.body.hash)) return res.status(403).json({ error: 'Ce torrent ne vient pas de JMH : il n\'est pas touché.' });
    try { await createQbClient(config())('/api/v2/torrents/pause', { method: 'POST', forme: { hashes: req.body.hash } }); res.json({ ok: true }); } catch { res.status(503).json({ error: 'Le moteur n\'a pas répondu.' }); }
  });
  router.post('/resume', async (req, res) => {
    if (!hashValide(req.body?.hash)) return res.status(400).json({ error: 'Torrent inconnu.' });
    if (!await torrentJmh(req.body.hash)) return res.status(403).json({ error: 'Ce torrent ne vient pas de JMH : il n\'est pas touché.' });
    try { await createQbClient(config())('/api/v2/torrents/resume', { method: 'POST', forme: { hashes: req.body.hash } }); res.json({ ok: true }); } catch { res.status(503).json({ error: 'Le moteur n\'a pas répondu.' }); }
  });
  router.post('/remove', async (req, res) => {
    if (!hashValide(req.body?.hash)) return res.status(400).json({ error: 'Torrent inconnu.' });
    if (!await torrentJmh(req.body.hash)) return res.status(403).json({ error: 'Ce torrent ne vient pas de JMH : il n\'est pas touché.' });
    try { await createQbClient(config())('/api/v2/torrents/delete', { method: 'POST', forme: { hashes: req.body.hash, deleteFiles: req.body?.files ? 'true' : 'false' } }); res.json({ ok: true }); } catch { res.status(503).json({ error: 'Le moteur n\'a pas répondu.' }); }
  });

  // Classement automatique : à la fin d'un torrent, chaque fichier rejoint sa
  // destination (musique et films importés dans leurs bibliothèques).
  // Sécurité : on ne déplace que des fichiers qui se trouvent déjà dans le
  // dossier de téléchargement du NAS (jamais ailleurs sur le disque, même si
  // le moteur annonce un autre chemin).
  async function ranger(hash, utilisateur) {
    const cfg = config(), racineAnnoncée = path.resolve(storageRoot, DOSSIER_EN_COURS), qb = createQbClient(cfg);
    const [info] = await qb('/api/v2/torrents/info').then(liste => liste.filter(t => t.hash === hash && t.progress >= 1));
    if (!info) return false;
    const racine = info.save_path ? path.resolve(info.save_path) : racineAnnoncée;
    if (!cheminSous(racineAnnoncée, racine)) return false;
    const fichiers = await qb('/api/v2/torrents/files?hash=' + hash);
    const destinations = [];
    for (const fichier of fichiers) {
      const source = path.resolve(racine, fichier.name);
      if (!cheminSous(racine, source) || !fs.existsSync(source) || !fs.statSync(source).isFile()) continue;
      const genre = classerFichier(fichier.name, videoTypes);
      const cible = nomLibre(dossierTelephone(path.resolve(storageRoot), DOSSIERS_CLASSEMENT[genre.type]), path.basename(fichier.name));
      fs.renameSync(source, cible);
      // Les applications ne sont pas installées automatiquement : elles sont
      // marquées « à vérifier » dans l'historique, avant toute ouverture.
      destinations.push({ fichier: path.basename(cible), type: genre.type === 'application' ? 'à-vérifier' : genre.type });
      if (genre.type === 'musique' && importMusic) { try { await importMusic(cible, utilisateur); } catch (e) { destinations.push({ fichier: path.basename(cible), type: 'erreur-import-musique' }); } }
      if (genre.type === 'film' && importFilms) { try { await importFilms([cible], utilisateur); } catch (e) { destinations.push({ fichier: path.basename(cible), type: 'erreur-import-film' }); } }
    }
    const restants = fs.existsSync(racine) ? parcourir(racine).length : 0;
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
    // Garde-fou VPN : le tunnel est revérifié à chaque passage, pas seulement
    // à l'ajout. S'il tombe en plein téléchargement, les torrents de JMH sont
    // mis en pause (rien ne passe hors du tunnel), puis repris à son retour.
    if (torrents.some(t => t.progress < 1)) {
      const garde = await tunnelActif(lireControleTunnel(DATA_DIR));
      if (!garde.ok && !vpnEnPause) {
        const hashes = torrents.filter(t => t.progress < 1).map(t => t.hash);
        try { await createQbClient(config())('/api/v2/torrents/pause', { method: 'POST', forme: { hashes: hashes.join('|') } }); hashesEnPauseVpn.clear(); hashes.forEach(h => hashesEnPauseVpn.add(h)); vpnEnPause = true; } catch {}
      } else if (garde.ok && vpnEnPause && hashesEnPauseVpn.size) {
        try { await createQbClient(config())('/api/v2/torrents/resume', { method: 'POST', forme: { hashes: [...hashesEnPauseVpn].join('|') } }); } catch {}
        hashesEnPauseVpn.clear(); vpnEnPause = false;
      }
    }
    const àRanger = torrents.filter(t => t.progress >= 1 && ['pausedUP', 'stoppedUP', 'uploading'].includes(t.state) && !rangementEnCours.has(t.hash) && !hashesEnPauseVpn.has(t.hash));
    for (const t of àRanger) {
      rangementEnCours.add(t.hash);
      ranger(t.hash, { username: 'system' }).catch(() => {}).finally(() => rangementEnCours.delete(t.hash));
    }
    if (!minuteur) return;
    if (!torrents.some(t => t.progress < 1) && !vpnEnPause) { clearInterval(minuteur); minuteur = null; }
  }
  // La surveillance tourne dès l'ouverture du routeur (pas seulement après un
  // ajout) : si le serveur redémarre pendant un téléchargement, les torrents
  // restent surveillés et rangés. .unref() : elle ne retient pas le processus.
  function démarrerSurveillance() { if (!minuteur) { minuteur = setInterval(() => surveiller().catch(() => {}), intervalleSurveillanceMs); minuteur.unref?.(); } }
  if (moteurPrêt()) setImmediate(démarrerSurveillance);

  router.post('/ranger', async (req, res) => {
    const hash = String(req.body?.hash || '');
    if (!hashValide(hash)) return res.status(400).json({ error: 'Torrent inconnu.' });
    if (rangementEnCours.has(hash)) return res.status(409).json({ error: 'Classement déjà en cours.' });
    rangementEnCours.add(hash);
    try { const fait = await ranger(hash, req.session.user); res.json({ ok: fait }); }
    catch (e) { res.status(503).json({ error: 'Le classement a échoué : ' + (e.message || 'dossier inaccessible.') }); }
    finally { rangementEnCours.delete(hash); }
  });

  return router;
}

module.exports = { createTorrentRouter, classerFichier, extraireSid, cheminSous, DOSSIERS_CLASSEMENT };
