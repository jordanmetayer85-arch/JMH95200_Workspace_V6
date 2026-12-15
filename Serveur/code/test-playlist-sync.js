'use strict';
// Tests de playlist-sync.js, sans réseau : normalisation anti-doublon
// (15 cas réels), boucle de synchronisation avec faux yt-dlp et faux moteur,
// doublon Spotify→YouTube (un seul téléchargement), reprise après
// redémarrage, identifiants refusés.
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const express = require('express');
const { normaliser, cleTitre, nomFichierTitre, nomDossierPlaylist, createPlaylistSyncRouter } = require('./playlist-sync.js');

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

(async () => {
  console.log('Boucle de synchronisation (YouTube seul) :');
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'jmh-playlist-'));
  const dataDir = path.join(racine, 'data');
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
  console.log(process.exitCode ? '\nDes tests ont échoué.' : `\n${réussis} vérifications OK.`);
  process.exit(process.exitCode || 0);
})();
