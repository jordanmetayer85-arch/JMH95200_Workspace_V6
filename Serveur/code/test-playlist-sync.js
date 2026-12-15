'use strict';
// Tests de playlist-sync.js, sans réseau : normalisation anti-doublon
// (15 cas réels), boucle de synchronisation avec faux yt-dlp et faux moteur,
// doublon Spotify→YouTube (un seul téléchargement), reprise après
// redémarrage, identifiants refusés.
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const express = require('express');
const { normaliser, cleTitre, nomFichierTitre, nomDossierPlaylist, createPlaylistSyncRouter, listeSpotify, jetonSpotify, ID_SPOTIFY } = require('./playlist-sync.js');

let réussis = 0;
const test = (nom, cond) => { if (cond) { réussis++; console.log('  ✓ ' + nom); } else { console.error('  ✗ ' + nom); process.exitCode = 1; } };

// ---- 1. Normalisation : 15 cas réels ----------------------------------------
console.log('Normalisation (anti-doublon) :');
const CAS = [
  ['Daft Punk', 'Get Lucky (Official Video)', 'Daft Punk', 'Get Lucky'],
  ['Daft Punk', 'Get Lucky [4K Remaster]', 'Daft Punk', 'Get Lucky'],
  ['Daft Punk - Topic', 'Get Lucky (Official Audio)', 'Daft Punk', 'Get Lucky'],
  ['Daft Punk', 'Get Lucky (Clip officiel)', 'Daft Punk', 'Get Lucky'],
  ['Daft Punk', 'Get Lucky (Remastered 2011)', 'Daft Punk', 'Get Lucky'],
  ['Daft Punk', 'Get Lucky feat. Pharrell Williams', 'Daft Punk', 'Get Lucky'],
  ['Daft Punk', 'Get Lucky ft. Pharrell', 'Daft Punk', 'Get Lucky'],
  ['Édith Piaf', 'Non, je ne regrette rien', 'Edith Piaf', 'Non je ne regrette rien'],
  ['Céline Dion', 'Pour que tu m\'aimes encore (Version 4K)', 'Céline Dion', 'Pour que tu m aimes encore'],
  ['Stromae', 'Alors on danse (Official Video HD)', 'Stromae', 'Alors on danse'],
  ['Zaz', 'Je veux (Lyrics)', 'Zaz', 'Je veux'],
  ['AC/DC', 'Back In Black', 'AC DC', 'Back In Black'],
  ['Artistes variés', 'Titre X (Visualizer)', 'Artistes Variés', 'Titre X'],
  ['', 'Daft Punk - Get Lucky', 'Daft Punk', 'Get Lucky'],          // titre « Artiste - Titre » séparé
  ['Daft Punk', 'Get Lucky (Official Video) (Radio Edit)', 'Daft Punk', 'Get Lucky Radio Edit'], // « Radio Edit » n'est pas un parasite
];
for (const [a1, t1, a2, t2] of CAS) test(`« ${t1} » ≡ « ${t2} »`, cleTitre(a1, t1) === cleTitre(a2, t2));
test('deux titres différents → clés différentes', cleTitre('Daft Punk', 'Get Lucky') !== cleTitre('Daft Punk', 'Around the World'));

// ---- 2. Noms de fichiers et de dossier --------------------------------------
console.log('Noms de fichiers et de dossier :');
const nom = nomFichierTitre('Daft Punk', 'Get Lucky', 'dQw4w9WgXcQ');
test('lisible pour Jellyfin', nom === 'Daft Punk - Get Lucky [dQw4w9WgXcQ]');
test('sans caractère interdit', !/[\/\\:*?"<>|]/.test(nomFichierTitre('A/B', 'C:D', 'dQw4w9WgXcQ')));
test('dossier nettoyé', nomDossierPlaylist('2022 JMH 95200') === '2022 JMH 95200');
test('dossier sans barre oblique', nomDossierPlaylist('a/b\\c..d') === 'a b c..d');

// ---- 3. Boucle de synchronisation complète (faux yt-dlp) ---------------------
function fauxYtDlpRéponse(sortieJson, options = {}) {
  return (binaire, args) => {
    let fermer = null;
    const enfant = {
      stdout: { on: (év, f) => { if (args.includes('--dump-single-json')) f(Buffer.from(sortieJson)); } },
      stderr: { on: (év, f) => { if (options.erreurs) f(Buffer.from(options.erreurs)); } },
      once: (év, f) => { if (év === 'close') fermer = f; },
      kill: () => setTimeout(() => fermer && fermer(null), 1)
    };
    setTimeout(() => {
      try {
        const i = args.indexOf('--output');
        if (i >= 0) fs.writeFileSync(args[i + 1].replace('.%(ext)s', '.mp3'), Buffer.alloc(2048));
        fermer(0);
      } catch { fermer(1); }
    }, options.lent ? 30 : 1);
    return enfant;
  };
}

const section3 = (async () => {
  console.log('Boucle de synchronisation (YouTube seul) :');
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'jmh-playlist-'));  const dataDir = path.join(racine, 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  const téléchargés = [], playlists = [];
  const vidéos = [
    { id: 'aaaaaaaaaaa', title: 'Daft Punk - Get Lucky (Official Video)', channel: 'Daft Punk - Topic', duration: 249 },
    { id: 'bbbbbbbbbbb', title: 'Zaz - Je veux (Lyrics)', channel: 'Zaz - Topic', duration: 213 }
  ];
  const app = express();
  app.use(express.json());
  app.use('/api/playlist-sync', createPlaylistSyncRouter({
    express, DATA_DIR: dataDir, requireAuth: (q, s, n) => { q.session = { user: { username: 'admin', role: 'admin' } }; n(); },
    requireAdmin: (q, s, n) => n(), storageRoot: racine,
    telechargerAudio: async ({ videoId, dossier, nomFichier }) => { téléchargés.push(videoId); return path.join(dossier, nomFichier + '.mp3'); },
    importMusic: async cible => { playlists.push('import:' + path.basename(cible)); return { tracks: [{ id: 'piste-' + téléchargés.length }] }; },
    playlistJmh: (utilisateur, nomP, ids) => playlists.push('playlist:' + nomP + ':' + ids.join(',')),
    spawnFn: fauxYtDlpRéponse(JSON.stringify({ entries: vidéos }), { erreurs: '' }),
    binaire: '/fake/yt-dlp', horloge: () => 1700000000000, délaiMinimalMs: -5000
  }));
  const serveur = app.listen(0, '127.0.0.1');
  await new Promise(r => serveur.once('listening', r));
  const base = 'http://127.0.0.1:' + serveur.address().port + '/api/playlist-sync';
  const h = { 'Content-Type': 'application/json' };

  // Identifiant de playlist invalide refusé.
  let rep = await fetch(base + '/settings', { method: 'PUT', headers: h, body: JSON.stringify({ youtube: '../malin' }) });
  test('lien invalide refusé', rep.status === 400);
  rep = await fetch(base + '/settings', { method: 'PUT', headers: h, body: JSON.stringify({ youtube: 'x'.repeat(80) }) });
  test('identifiant trop long refusé', rep.status === 400);

  // Réglages avec le lien complet : seul le paramètre list est gardé.
  rep = await fetch(base + '/settings', { method: 'PUT', headers: h, body: JSON.stringify({ youtube: 'https://www.youtube.com/playlist?list=PL2022jmh95200aa', nomDossier: '2022 JMH 95200' }) });
  test('réglages enregistrés', rep.status === 200);
  const réglages = await (await fetch(base + '/settings')).json();
  test('seul l\'identifiant est conservé', réglages.youtube === 'PL2022jmh95200aa');

  // Premier passage : les deux titres sont téléchargés, importés, mis en playlist.
  rep = await fetch(base + '/run', { method: 'POST', headers: h });
  test('synchro lancée (202)', rep.status === 202);
  const limite = Date.now() + 10000;
  let état;
  do { await new Promise(r => setTimeout(r, 300)); état = await (await fetch(base + '/status')).json(); } while (état.enCours && Date.now() < limite);
  test('2 titres téléchargés au premier passage', téléchargés.length === 2);
  test('import dans la bibliothèque', playlists.filter(x => x.startsWith('import:')).length === 2);
  test('playlist JMH du compte', playlists.filter(x => x.startsWith('playlist:2022 JMH 95200:')).length === 2);
  test('dossier dédié créé', fs.existsSync(path.join(racine, 'Medias', 'Musique', '2022 JMH 95200')));
  test('fichier .m3u8 écrit', fs.existsSync(path.join(racine, 'Medias', 'Musique', '2022 JMH 95200', '2022 JMH 95200.m3u8')));
  const m3u8 = fs.readFileSync(path.join(racine, 'Medias', 'Musique', '2022 JMH 95200', '2022 JMH 95200.m3u8'), 'utf8');
  test('.m3u8 avec en-tête et titres', m3u8.startsWith('#EXTM3U') && m3u8.includes('Daft Punk - Get Lucky'));

  // Deuxième passage identique : rien n'est retéléchargé.
  const avant = téléchargés.length;
  await fetch(base + '/run', { method: 'POST', headers: h });
  do { await new Promise(r => setTimeout(r, 300)); état = await (await fetch(base + '/status')).json(); } while (état.enCours && Date.now() < limite);
  test('rien n\'est retéléchargé au passage suivant', téléchargés.length === avant);

  // Redémarrage au milieu : l'état relu empêche tout retéléchargement.
  const app2 = express(); app2.use(express.json());
  app2.use('/api/playlist-sync', createPlaylistSyncRouter({
    express, DATA_DIR: dataDir, requireAuth: (q, s, n) => { q.session = { user: { username: 'admin', role: 'admin' } }; n(); },
    requireAdmin: (q, s, n) => n(), storageRoot: racine,
    telechargerAudio: async ({ videoId }) => { téléchargés.push('RE-' + videoId); return path.join(racine, 'x.mp3'); },
    spawnFn: fauxYtDlpRéponse(JSON.stringify({ entries: vidéos })),
    binaire: '/fake/yt-dlp', horloge: () => 1700000000000, délaiMinimalMs: -5000
  }));
  const serveur2 = app2.listen(0, '127.0.0.1');
  await new Promise(r => serveur2.once('listening', r));
  const base2 = 'http://127.0.0.1:' + serveur2.address().port + '/api/playlist-sync';
  await fetch(base2 + '/run', { method: 'POST', headers: h });
  do { await new Promise(r => setTimeout(r, 300)); état = await (await fetch(base2 + '/status')).json(); } while (état.enCours && Date.now() < limite);
  test('après « redémarrage », rien n\'est retéléchargé', !téléchargés.some(x => String(x).startsWith('RE-')));
  serveur2.close(); serveur2.closeAllConnections?.();

  // Échec YouTube « bot » : le passage s'arrête, l'erreur est visible.
  fs.writeFileSync(path.join(dataDir, 'playlist-sync.json'), JSON.stringify({ youtube: 'PL2022jmh95200aa' }));
  const vidéosNeuves = [{ id: 'ccccccccccc', title: 'Nouveau Titre', channel: 'Artiste', duration: 200 }];
  const app3 = express(); app3.use(express.json());
  app3.use('/api/playlist-sync', createPlaylistSyncRouter({
    express, DATA_DIR: dataDir, requireAuth: (q, s, n) => { q.session = { user: { username: 'admin', role: 'admin' } }; n(); },
    requireAdmin: (q, s, n) => n(), storageRoot: racine,
    telechargerAudio: async () => { throw Error('ERROR: Sign in to confirm you are not a bot'); },
    spawnFn: fauxYtDlpRéponse(JSON.stringify({ entries: vidéosNeuves })),
    binaire: '/fake/yt-dlp', horloge: () => 1700000000000, délaiMinimalMs: -5000
  }));
  const serveur3 = app3.listen(0, '127.0.0.1');
  await new Promise(r => serveur3.once('listening', r));
  const base3 = 'http://127.0.0.1:' + serveur3.address().port + '/api/playlist-sync';
  await fetch(base3 + '/run', { method: 'POST', headers: h });
  do { await new Promise(r => setTimeout(r, 300)); état = await (await fetch(base3 + '/status')).json(); } while (état.enCours && Date.now() < limite);
  test('échec visible avec sa raison', état.echecs.length === 1 && /bot/i.test(état.echecs[0].raison));
  test('message d\'erreur journalisé', état.erreurs.some(e => /YouTube insiste/.test(e.message)));
  serveur3.close(); serveur3.closeAllConnections?.();

  serveur.close(); serveur.closeAllConnections?.();
  fs.rmSync(racine, { recursive: true, force: true });
})();

// ---- 4. Spotify (liste seulement) : jeton, doublon, délai d'attente ---------
const section4 = (async () => {
  console.log('Spotify (liste seulement) :');
  // Faux API Spotify : jeton, playlist avec deux titres (l'un déjà sur YouTube).
  function fauxFetchSpotify({ refusJeton = false, tropDeDemandes = false, route = 'items' } = {}) {
    const jetons = 0;
    return async (url, options = {}) => {
      if (String(url).startsWith('https://accounts.spotify.com/api/token')) {
        if (refusJeton) return { ok: false, status: 401, json: async () => ({}) };
        if (tropDeDemandes) return { ok: false, status: 429, json: async () => ({}) };
        // Comme Spotify : un mauvais couple Client ID / Secret est refusé (401).
        const auth = String(options.headers?.Authorization || '');
        const secret = Buffer.from(auth.replace(/^Basic /, ''), 'base64').toString().split(':')[1];
        if (secret === 'faux-secret') return { ok: false, status: 401, json: async () => ({}) };
        return { ok: true, status: 200, json: async () => ({ access_token: 'jeton-faux' }) };
      }
      if (String(url).includes('/playlists/') && url.includes('/' + route)) {
        return { ok: true, status: 200, next: null, json: async () => ({ items: [
          { added_at: '2026-12-01T10:00:00Z', track: { id: 'S' + 'p'.repeat(21), name: 'Get Lucky', duration_ms: 249000, artists: [{ name: 'Daft Punk' }] } },
          { added_at: '2026-12-01T10:01:00Z', track: { id: 'S' + 'q'.repeat(21), name: 'Morceau Spotify Seul', duration_ms: 200000, artists: [{ name: 'Artiste Solo' }] } },
          { added_at: '2026-12-01T10:02:00Z', track: { id: 'local-123', name: 'Titre local', duration_ms: 100000, artists: [{ name: 'X' }] } }
        ] }) };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    };
  }
  const h = { 'Content-Type': 'application/json' };

  await (async () => {
    try { await jetonSpotify({ clientId: '', clientSecret: '' }, { fetchApi: fauxFetchSpotify() }); test('identifiants absents refusés', false); }
    catch (e) { test('identifiants absents refusés', /Client ID/.test(e.message)); }
    try { await jetonSpotify({ clientId: 'id', clientSecret: 'sec' }, { fetchApi: fauxFetchSpotify({ refusJeton: true }) }); test('jeton refusé → message clair', false); }
    catch (e) { test('jeton refusé → message clair', /refresh token/.test(e.message)); }
    try { await jetonSpotify({ clientId: 'id', clientSecret: 'sec' }, { fetchApi: fauxFetchSpotify({ tropDeDemandes: true }) }); test('429 → « patienter »', false); }
    catch (e) { test('429 → « patienter »', /patienter/.test(e.message)); }
    try { await listeSpotify('court', { clientId: 'id', clientSecret: 'sec' }, { fetchApi: fauxFetchSpotify() }); test('identifiant Spotify invalide refusé', false); }
    catch (e) { test('identifiant Spotify invalide refusé', /Identifiant de playlist Spotify invalide/.test(e.message)); }
    const titres = await listeSpotify('S' + '1'.repeat(21), { clientId: 'id', clientSecret: 'sec' }, { fetchApi: fauxFetchSpotify() });
    test('les titres locaux (id non Spotify) sont ignorés', titres.length === 2 && titres.every(t => ID_SPOTIFY.test(t.id)));
    test('durée en secondes', titres[0].duree === 249);
    // Repli sur l'ancienne route /tracks si /items renvoie 404.
    const titresAnciens = await listeSpotify('S' + '1'.repeat(21), { clientId: 'id', clientSecret: 'sec' }, { fetchApi: fauxFetchSpotify({ route: 'tracks' }) });
    test('repli sur l\'ancienne route /tracks', titresAnciens.length === 2);
  })();

  // Boucle complète : le titre déjà sur YouTube n'est PAS retéléchargé ;
  // le titre Spotify seul attend le délai, puis est recherché et téléchargé.
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'jmh-spotify-'));
  const dataDir = path.join(racine, 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  const téléchargés = [], recherches = [];
  const vidéosYouTube = [
    { id: 'aaaaaaaaaaa', title: 'Daft Punk - Get Lucky (Official Video)', channel: 'Daft Punk - Topic', duration: 249 }
  ];
  const vidéosRecherche = [
    { id: 'ddddddddddd', title: 'Artiste Solo - Morceau Spotify Seul (Audio)', channel: 'Artiste Solo', duration: 201 }
  ];
  const fauxFetch = fauxFetchSpotify();
  const appS = express(); appS.use(express.json());
  appS.use('/api/playlist-sync', createPlaylistSyncRouter({
    express, DATA_DIR: dataDir, requireAuth: (q, s, n) => { q.session = { user: { username: 'admin', role: 'admin' } }; n(); },
    requireAdmin: (q, s, n) => n(), storageRoot: racine,
    telechargerAudio: async ({ videoId }) => { téléchargés.push(videoId); return path.join(racine, videoId + '.mp3'); },
    importMusic: async () => ({ tracks: [{ id: 'piste-' + téléchargés.length }] }),
    spawnFn: (b, args) => { if (args.some(a => String(a).startsWith('ytsearch5:'))) { recherches.push(String(args.find(a => String(a).startsWith('ytsearch5:')))); return fauxYtDlpRéponse(JSON.stringify({ entries: vidéosRecherche }))(b, args); } return fauxYtDlpRéponse(JSON.stringify({ entries: vidéosYouTube }))(b, args); },
    binaire: '/fake/yt-dlp', horloge: () => 1700000000000, délaiMinimalMs: -5000
  }));
  // Les appels Spotify du routeur passent par le faux fetch (module injecté
  // via les réglages : on remplace globalThis.fetch pendant les passages).
  const vraiFetch = globalThis.fetch;
  globalThis.fetch = (url, options) => (String(url).startsWith('https://api.spotify.com') || String(url).startsWith('https://accounts.spotify.com')) ? fauxFetch(url, options) : vraiFetch(url, options);
  const serveurS = appS.listen(0, '127.0.0.1');
  await new Promise(r => serveurS.once('listening', r));
  const baseS = 'http://127.0.0.1:' + serveurS.address().port + '/api/playlist-sync';
  try {
    // Réglages avec secret : le jeton est testé avant enregistrement.
    let rep = await fetch(baseS + '/settings', { method: 'PUT', headers: h, body: JSON.stringify({ youtube: 'PL2022jmh95200aa', spotify: 'S' + '2'.repeat(21), spotifyClientId: 'mon-id', spotifyClientSecret: 'mon-secret', nomDossier: '2022 JMH 95200', delaiJours: 3 }) });
    test('réglages Spotify acceptés (jeton vérifié)', rep.status === 200);
    const réglagesLus = await (await fetch(baseS + '/settings')).json();
    test('les secrets ne sont jamais renvoyés', !JSON.stringify(réglagesLus).includes('mon-secret') && réglagesLus.spotifySecretEnregistré === true);
    // Mauvais secret → refus, rien n'est enregistré.
    rep = await fetch(baseS + '/settings', { method: 'PUT', headers: h, body: JSON.stringify({ spotifyClientId: 'autre', spotifyClientSecret: 'faux-secret', spotifyRefreshToken: 'jeton' }) });
    test('secret refusé par Spotify → rien enregistré', rep.status === 400);
    // Premier passage : le doublon Spotify (Get Lucky) n'est PAS retéléchargé ;
    // le titre seul attend 3 jours (premièreFois = maintenant).
    await fetch(baseS + '/run', { method: 'POST', headers: h });
    const limite = Date.now() + 8000;
    let état;
    do { await new Promise(r => setTimeout(r, 200)); état = JSON.parse(fs.readFileSync(path.join(dataDir, 'playlist-sync-etat.json'), 'utf8')); } while (état.derniereSynchro && Date.now() < limite && (téléchargés.length < 1 || Object.values(état.spotify || {}).some(v => v.statut === 'attend' && !v.premiereFois)));
    await new Promise(r => setTimeout(r, 800));
    test('le doublon Spotify→YouTube n\'est pas retéléchargé', JSON.stringify(téléchargés) === JSON.stringify(['aaaaaaaaaaa']));
    const étatLu = JSON.parse(fs.readFileSync(path.join(dataDir, 'playlist-sync-etat.json'), 'utf8'));
    const enAttente = Object.values(étatLu.spotify || {}).find(v => v.titre === 'Morceau Spotify Seul');
    test('le titre Spotify seul attend le délai', enAttente?.statut === 'attend');
    test('aucune recherche lancée pendant le délai', recherches.length === 0);
    // La page d'état : détail des titres en attente avec les jours restants.
    const statutPage = await (await fetch(baseS + '/status', { headers: h })).json();
    const ligneAttente = (statutPage.attente || []).find(t => t.titre === 'Artiste Solo - Morceau Spotify Seul');
    test('état : titre en attente avec les jours restants', ligneAttente?.source === 'spotify' && /Attend YouTube encore [23] jours?\./.test(ligneAttente.message));
    test("état : le doublon téléchargé n'est pas en attente", !(statutPage.attente || []).some(t => t.titre === 'Daft Punk - Get Lucky'));
    // Le premier passage est bien terminé avant de toucher à l'état
    // (sinon la seconde synchro répond 409 « déjà en cours »).
    const limiteFin1 = Date.now() + 8000;
    let statutR1;
    do { await new Promise(r => setTimeout(r, 200)); statutR1 = await (await fetch(baseS + '/status', { headers: h })).json(); } while (statutR1.enCours && Date.now() < limiteFin1);
    // Le délai est passé (premièreFois ancienne, sur l'horloge figée du
    // routeur : 1700000000000) : recherche + téléchargement.
    enAttente.premiereFois = new Date(1700000000000 - 4 * 864e5).toISOString();
    fs.writeFileSync(path.join(dataDir, 'playlist-sync-etat.json'), JSON.stringify(étatLu));
    rep = await fetch(baseS + '/run', { method: 'POST', headers: h });
    test('seconde synchro lancée (202)', rep.status === 202);
    const limite2 = Date.now() + 8000;
    do { await new Promise(r => setTimeout(r, 200)); const e2 = JSON.parse(fs.readFileSync(path.join(dataDir, 'playlist-sync-etat.json'), 'utf8')); état = e2; } while (Date.now() < limite2 && !Object.values(état.spotify || {}).some(v => v.statut === 'ok'));
    test('après le délai : recherche YouTube lancée', recherches.some(x => x.includes('Artiste Solo - Morceau Spotify Seul')));
    test('le titre Spotify est téléchargé depuis YouTube', téléchargés.includes('ddddddddddd'));
    test('la durée collante est choisie (± 15 s)', Object.values(état.spotify || {}).find(v => v.titre === 'Morceau Spotify Seul')?.statut === 'ok');
    // Le passage est bien terminé avant le ménage (le .m3u8 est écrit à la fin).
    const limiteFin2 = Date.now() + 8000;
    let statutR2;
    do { await new Promise(r => setTimeout(r, 200)); statutR2 = await (await fetch(baseS + '/status', { headers: h })).json(); } while (statutR2.enCours && Date.now() < limiteFin2);
  } finally {
    globalThis.fetch = vraiFetch;
    serveurS.close(); serveurS.closeAllConnections?.();
    fs.rmSync(racine, { recursive: true, force: true });
    if (process.exitCode) console.log('\nDes tests Spotify ont échoué.');
  }
})();

// ---- 5. Jellyfin (facultatif) : balayage demandé après des ajouts -----------
async function section5() {
  console.log('Jellyfin (facultatif) :');
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'jmh-jellyfin-'));
  const dataDir = path.join(racine, 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  const balayages = [];
  const fauxFetchJellyfin = async (url, options = {}) => {
    if (String(url).endsWith('/Library/Refresh')) { balayages.push({ url: String(url), token: options.headers?.['X-Emby-Token'] }); return { ok: true, status: 204, json: async () => ({}) }; }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  const vidéos = [{ id: 'ccccccccccc', title: 'Mila & Sam - Route du soleil (Audio)', channel: 'Mila & Sam - Topic', duration: 200 }];
  const appJ = express(); appJ.use(express.json());
  appJ.use('/api/playlist-sync', createPlaylistSyncRouter({
    express, DATA_DIR: dataDir, requireAuth: (q, s, n) => { q.session = { user: { username: 'admin', role: 'admin' } }; n(); },
    requireAdmin: (q, s, n) => n(), storageRoot: racine,
    telechargerAudio: async ({ videoId, dossier, nomFichier }) => path.join(dossier, nomFichier + '.mp3'),
    importMusic: async () => ({ tracks: [{ id: 'piste' }] }),
    spawnFn: fauxYtDlpRéponse(JSON.stringify({ entries: vidéos })), binaire: '/fake/yt-dlp', délaiMinimalMs: -5000,
    fetchApi: fauxFetchJellyfin
  }));
  const serveurJ = appJ.listen(0, '127.0.0.1');
  await new Promise(r => serveurJ.once('listening', r));
  const baseJ = 'http://127.0.0.1:' + serveurJ.address().port + '/api/playlist-sync';
  const hJ = { 'Content-Type': 'application/json' };
  try {
    let rep = await fetch(baseJ + '/settings', { method: 'PUT', headers: hJ, body: JSON.stringify({ youtube: 'PL2022jmh95200bb', jellyfinUrl: 'http://jellyfin.local:8096/', jellyfinApiKey: 'cle-jellyfin' }) });
    test('réglages Jellyfin acceptés', rep.status === 200);
    const réglagesJ = await (await fetch(baseJ + '/settings')).json();
    test("la clé Jellyfin n'est jamais renvoyée", !JSON.stringify(réglagesJ).includes('cle-jellyfin') && réglagesJ.jellyfinCleEnregistrée === true);
    rep = await fetch(baseJ + '/settings', { method: 'PUT', headers: hJ, body: JSON.stringify({ jellyfinUrl: 'ftp://non' }) });
    test('adresse Jellyfin invalide refusée', rep.status === 400);
    await fetch(baseJ + '/run', { method: 'POST', headers: hJ });
    const limite = Date.now() + 8000;
    let statutJ, étatJ;
    do { await new Promise(r => setTimeout(r, 200)); statutJ = await (await fetch(baseJ + '/status', { headers: hJ })).json(); } while (statutJ.enCours && Date.now() < limite);
    étatJ = JSON.parse(fs.readFileSync(path.join(dataDir, 'playlist-sync-etat.json'), 'utf8'));
    test('balayage demandé après des ajouts', balayages.length === 1 && balayages[0].url === 'http://jellyfin.local:8096/Library/Refresh');
    test('clé envoyée dans X-Emby-Token', balayages[0]?.token === 'cle-jellyfin');
    const avant = balayages.length;
    await fetch(baseJ + '/run', { method: 'POST', headers: hJ });
    do { await new Promise(r => setTimeout(r, 200)); statutJ = await (await fetch(baseJ + '/status', { headers: hJ })).json(); } while (statutJ.enCours && Date.now() < limite);
    test('rien de neuf → pas de balayage', balayages.length === avant);
  } finally {
    serveurJ.close(); serveurJ.closeAllConnections?.();
    fs.rmSync(racine, { recursive: true, force: true });
    if (process.exitCode) console.log('\nDes tests Jellyfin ont échoué.');
  }
}

// Sections dans l'ordre, un seul résumé à la fin.
section3
  .then(section4)
  .then(section5)
  .then(() => { console.log(process.exitCode ? '\nDes tests ont échoué.' : '\n' + réussis + ' vérifications OK.'); process.exit(process.exitCode || 0); })
  .catch(e => { console.error('Erreur inattendue :', e); process.exit(1); });
