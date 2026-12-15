'use strict';
// Tests de telechargerAudio (music-downloads.js), sans réseau : le faux
// yt-dlp simule un téléchargement (ou un refus, ou un blocage bot).
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { telechargerAudio } = require('./music-downloads.js');

let réussis = 0;
function test(nom, fn) {
  return Promise.resolve().then(fn).then(() => { réussis++; console.log('  ✓ ' + nom); })
    .catch(e => { console.error('  ✗ ' + nom + ' : ' + e.message); process.exitCode = 1; });
}

function fauxYtDlp(scénario) {
  // Le faux binaire écrit un MP3 (ou pas) selon le scénario, comme le vrai :
  // stderr avant la fermeture, et kill() entraîne une fermeture sans code.
  return (binaire, args) => {
    let fermer = null;
    const enfant = {
      stderr: { on: (év, f) => { if (scénario.erreurs) f(Buffer.from(scénario.erreurs)); } },
      once: (év, f) => { if (év === 'close') fermer = f; else if (év === 'error') {} },
      kill: () => setTimeout(() => fermer && fermer(null), 1)
    };
    setTimeout(() => {
      try {
        if (scénario.écrit) {
          const i = args.indexOf('--output');
          fs.writeFileSync(args[i + 1].replace('.%(ext)s', '.mp3'), Buffer.alloc(1024));
        }
        fermer(scénario.code ?? 0);
      } catch { fermer(1); }
    }, scénario.lent ? 30 : 1);
    return enfant;
  };
}

(async () => {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'jmh-audio-'));
  const binaire = path.join(dossier, 'yt-dlp_linux');
  fs.writeFileSync(binaire, '#!/bin/sh\nexit 0\n');

  console.log('telechargerAudio :');
  await test('téléchargement réussi → chemin du MP3', () => telechargerAudio({
    videoId: 'dQw4w9WgXcQ', dossier, nomFichier: 'test-1', binaire,
    spawnFn: fauxYtDlp({ écrit: true })
  }).then(cible => {
    assert.strictEqual(path.basename(cible), 'test-1.mp3');
    assert.ok(fs.existsSync(cible));
  }));

  await test('les arguments yt-dlp sont les mêmes que l’import d’origine', async () => {
    let vus = null;
    await telechargerAudio({ videoId: 'dQw4w9WgXcQ', dossier, nomFichier: 'test-2', binaire, spawnFn: (b, args) => { vus = args; return fauxYtDlp({ écrit: true })(b, args); } });
    for (const attendu of ['--ignore-config', '--no-playlist', '--no-cache-dir', '--no-update', '--no-progress', '--max-filesize', '200M', '--extract-audio', '--audio-format', 'mp3', '--embed-metadata', '--restrict-filenames', '--no-overwrites'])
      assert.ok(vus.includes(attendu), 'argument manquant : ' + attendu);
    assert.strictEqual(vus[vus.length - 1], 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    assert.ok(vus[vus.length - 2] === '--');
    assert.ok(vus.some(a => a.endsWith('test-2.%(ext)s')));
  });

  await test('identifiant de vidéo invalide refusé', () => assert.rejects(
    () => telechargerAudio({ videoId: '../etc', dossier, nomFichier: 'x', binaire, spawnFn: fauxYtDlp({}) }),
    /Identifiant de vidéo YouTube invalide/));

  await test('nom de fichier avec remontée refusé', () => assert.rejects(
    () => telechargerAudio({ videoId: 'dQw4w9WgXcQ', dossier, nomFichier: '../malin', binaire, spawnFn: fauxYtDlp({ écrit: true }) }),
    /Nom de fichier invalide/));

  await test('YouTube refuse (bot) → message clair, pas de contournement', () => assert.rejects(
    () => telechargerAudio({ videoId: 'dQw4w9WgXcQ', dossier, nomFichier: 'test-3', binaire, spawnFn: fauxYtDlp({ code: 1, erreurs: 'ERROR: Sign in to confirm you are not a bot' }) }),
    /YouTube refuse ce titre depuis le NAS/));

  await test('échec simple → message d’import générique', () => assert.rejects(
    () => telechargerAudio({ videoId: 'dQw4w9WgXcQ', dossier, nomFichier: 'test-4', binaire, spawnFn: fauxYtDlp({ code: 1 }) }),
    /L’import a échoué/));

  await test('dépassement des trois minutes → message de délai', () => assert.rejects(
    () => telechargerAudio({ videoId: 'dQw4w9WgXcQ', dossier, nomFichier: 'test-5', binaire, dureeMaxMs: 10, spawnFn: fauxYtDlp({ lent: true, code: 0, écrit: true }) }),
    /dépassé trois minutes/));

  await test('fichier absent après fermeture → échec', () => assert.rejects(
    () => telechargerAudio({ videoId: 'dQw4w9WgXcQ', dossier, nomFichier: 'test-6', binaire, spawnFn: fauxYtDlp({ code: 0 }) }),
    /L’import a échoué/));

  fs.rmSync(dossier, { recursive: true, force: true });
  console.log(process.exitCode ? '\nDes tests ont échoué.' : `\n${réussis} tests OK.`);
})();
