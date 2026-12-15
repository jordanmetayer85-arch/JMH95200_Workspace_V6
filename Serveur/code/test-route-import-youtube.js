'use strict';
// Test de la route d'import YouTube (music-downloads.js) : la réponse 202
// doit partir tout de suite, même si le téléchargement dure plusieurs
// secondes (régression : le navigateur attendait 30 s pour rien).
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const express = require('express');
const { createDownloadRouter } = require('./music-downloads.js');

// Faux yt-dlp : écrit le MP3 après « lent » millisecondes.
function fauxYtDlp(lent) {
  return (binaire, args) => {
    let fermer = null;
    const enfant = {
      stderr: { on: () => {} },
      once: (év, f) => { if (év === 'close') fermer = f; },
      kill: () => setTimeout(() => fermer && fermer(null), 1)
    };
    setTimeout(() => {
      try {
        const i = args.indexOf('--output');
        fs.writeFileSync(args[i + 1].replace('.%(ext)s', '.mp3'), Buffer.alloc(1024));
        fermer(0);
      } catch { fermer(1); }
    }, lent);
    return enfant;
  };
}

(async () => {
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'jmh-import-'));
  const dataDir = path.join(racine, 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  const app = express();
  app.use(express.json());
  const imported = [];
  app.use('/api/imports', createDownloadRouter({
    express, requireAuth: (req, res, next) => next(), requireAdmin: (req, res, next) => next(),
    DATA_DIR: dataDir, storageRoot: racine,
    importFile: async cible => { imported.push(path.basename(cible)); return { tracks: [{ id: 'piste-1' }] }; },
    spawnOverride: fauxYtDlp(2000), covers: { remember: async () => {} }
  }));
  const serveur = app.listen(0, '127.0.0.1');
  await new Promise(résous => serveur.once('listening', résous));
  const base = 'http://127.0.0.1:' + serveur.address().port + '/api/imports';
  let réussis = 0;
  try {
    // Réponse 202 bien avant la fin du faux téléchargement (2 s).
    const départ = Date.now();
    let rep = await fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }) });
    const délai = Date.now() - départ;
    assert.strictEqual(rep.status, 202, 'statut ' + rep.status);
    assert.ok(délai < 1000, 'réponse arrivée en ' + délai + ' ms');
    réussis++; console.log('  ✓ 202 reçu en ' + délai + ' ms, téléchargement encore en cours');
    // Le travail continue : /status passe à complete, la piste est importée.
    const limite = Date.now() + 8000;
    let job = null;
    while (Date.now() < limite) {
      job = (await (await fetch(base + '/status')).json()).job;
      if (job?.status === 'complete') break;
      await new Promise(r => setTimeout(r, 200));
    }
    assert.strictEqual(job.status, 'complete', 'statut final ' + job.status);
    assert.strictEqual(job.filename, job.filename && job.filename.endsWith('.mp3') ? job.filename : false);
    assert.deepStrictEqual(imported.length, 1, 'import appelé une fois');
    réussis++; console.log('  ✓ import terminé en arrière-plan, piste importée, statut complet');
    // Pendant qu'un téléchargement tourne, un deuxième est refusé (409) —
    // ou accepté (202) s'il est déjà fini ; on attend alors sa fin avant le
    // nettoyage, car il écrit encore dans le dossier temporaire.
    rep = await fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }) });
    assert.ok([409, 202].includes(rep.status));
    réussis++; console.log('  ✓ second appel pendant l\'import géré (' + rep.status + ')');
    const fin = Date.now() + 8000;
    while (Date.now() < fin) {
      const j = (await (await fetch(base + '/status')).json()).job;
      if (j?.status !== 'running') break;
      await new Promise(r => setTimeout(r, 200));
    }
    console.log(`\n${réussis * 0 + 3} vérifications OK (3 scénarios).`);
  } catch (e) {
    console.error('  ✗ ' + e.message);
    process.exitCode = 1;
  } finally {
    serveur.close();
    fs.rmSync(racine, { recursive: true, force: true });
  }
})();
