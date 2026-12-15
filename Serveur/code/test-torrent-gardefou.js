'use strict';
// Tests du garde-fou VPN des torrents, sans Internet : faux moteur
// qBittorrent et faux démon de contrôle du tunnel, routeur réel.
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const express = require('express');
const { createTorrentRouter, DOSSIERS_CLASSEMENT } = require('./torrent-server.js');

const H1 = 'a'.repeat(40), H2 = 'b'.repeat(40);
let tunnelActif = true;
// Faux moteur : torrents en mémoire, pause/reprise/delete enregistrées.
const torrents = new Map();
const appelsMoteur = [];
function démarrerFauxMoteur() {
  return new Promise(résous => {
    const serveur = httpCréateur((req, rep) => {
      let corps = '';
      req.on('data', b => corps += b);
      req.on('end', () => {
        // Journal : route + hashes, qu'ils viennent de l'URL ou du corps
        // (le client de JMH envoie pause/reprise/suppression dans le corps).
        const hashes = (req.url.split('hashes=')[1] || (corps.match(/hashes=([^&]*)/) || [])[1] || '').replace(/%7C/g, '|');
        appelsMoteur.push(req.url.split('?')[0] + (hashes ? '?' + hashes : ''));
        if (req.url.startsWith('/api/v2/auth/login')) {
          rep.setHeader('Set-Cookie', 'SID=fake');
          return rep.end('');
        }
        if (req.url.startsWith('/api/v2/app/version')) return rep.end('v5.3.1-test');
        if (req.url.startsWith('/api/v2/torrents/info')) {
          const demandés = req.url.includes('hashes=') ? req.url.split('hashes=')[1].split('|') : null;
          return rep.end(JSON.stringify([...torrents.values()].filter(t => !demandés || demandés.includes(t.hash))));
        }
        if (req.url.startsWith('/api/v2/torrents/pause')) {
          for (const h of (corps.match(/hashes=([^&]*)&?/) || [])[1]?.split('%7C').join('|').split('|') || []) {
            const t = torrents.get(h); if (t) t.state = 'pausedDL';
          }
          return rep.end('');
        }
        if (req.url.startsWith('/api/v2/torrents/resume')) {
          for (const h of (corps.match(/hashes=([^&]*)&?/) || [])[1]?.split('%7C').join('|').split('|') || []) {
            const t = torrents.get(h); if (t) t.state = 'downloading';
          }
          return rep.end('');
        }
        if (req.url.startsWith('/api/v2/torrents/delete')) {
          for (const h of (corps.match(/hashes=([^&]*)&?/) || [])[1]?.split('|') || []) torrents.delete(h);
          return rep.end('');
        }
        rep.statusCode = 404; rep.end('');
      });
    }).listen(0, '127.0.0.1', () => résous('http://127.0.0.1:' + serveur.address().port));
  });
}
// Faux démon du tunnel : /v1/vpn/status et /v1/publicip/ip, coupable à volonté.
function démarrerFauxTunnel() {
  return new Promise(résous => {
    const serveur = httpCréateur((req, rep) => {
      if (req.url === '/v1/vpn/status') return rep.end(JSON.stringify({ status: tunnelActif ? 'running' : 'stopped' }));
      if (req.url === '/v1/publicip/ip') return rep.end(JSON.stringify({ public_ip: '203.0.113.9' }));
      rep.statusCode = 404; rep.end('');
    }).listen(0, '127.0.0.1', () => résous('http://127.0.0.1:' + serveur.address().port));
  });
}
const httpCréateur = require('http').createServer;

(async () => {
  const moteur = await démarrerFauxMoteur(), contrôle = await démarrerFauxTunnel();
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'jmh-garde-'));
  const dataDir = path.join(racine, 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'torrent.json'), JSON.stringify({ url: moteur, username: 'u', password: 'p' }));
  fs.writeFileSync(path.join(path.dirname(dataDir), 'controller.json'), ''); // sans contrôle ici
  // Le garde-fou lit <parent de DATA_DIR>/vpn/controller.json : on écrit la vraie adresse du faux tunnel.
  fs.mkdirSync(path.join(path.dirname(dataDir), 'vpn'), { recursive: true });
  fs.writeFileSync(path.join(path.dirname(dataDir), 'vpn', 'controller.json'), JSON.stringify({ controlUrl: contrôle, controlKey: 'k' }));

  const app = express();
  app.use(express.json());
  app.use('/api/torrents', createTorrentRouter({
    express, DATA_DIR: dataDir, requireAuth: (q, s, n) => { q.session = { user: { username: 'test', role: 'admin' } }; n(); },
    requirePermission: () => (q, s, n) => n(), requireAdmin: (q, s, n) => n(),
    storageRoot: racine, intervalleSurveillanceMs: 40
  }));
  const serveur = app.listen(0, '127.0.0.1');
  await new Promise(r => serveur.once('listening', r));
  const base = 'http://127.0.0.1:' + serveur.address().port + '/api/torrents';
  const h = { 'Content-Type': 'application/json' };
  const attendre = ms => new Promise(r => setTimeout(r, ms));

  torrents.set(H1, { hash: H1, name: 'Titre A', category: 'jmh', progress: 0.5, state: 'downloading', save_path: path.join(racine, 'Téléchargements en cours', H1) });
  torrents.set(H2, { hash: H2, name: 'Autre source', category: 'autre', progress: 0.5, state: 'downloading' });

  let réussis = 0;
  const test = (nom, cond) => { if (cond) { réussis++; console.log('  ✓ ' + nom); } else { console.error('  ✗ ' + nom); process.exitCode = 1; } };

  // 1. Tunnel coupé → les torrents jmh en cours sont mis en pause.
  tunnelActif = false;
  await attendre(150);
  test('tunnel coupé → pause demandée au moteur', appelsMoteur.some(u => u.startsWith('/api/v2/torrents/pause') && u.includes(H1)));
  test('seulement les torrents jmh sont visés', !appelsMoteur.some(u => u.startsWith('/api/v2/torrents/pause') && u.includes(H2)));
  let état = await (await fetch(base + '/status')).json();
  test('la page signale « en pause à cause du VPN »', état.enPauseVpn === true);

  // 2. Tunnel revenu → reprise automatique des mêmes torrents.
  tunnelActif = true;
  await attendre(150);
  test('tunnel revenu → reprise demandée', appelsMoteur.some(u => u.startsWith('/api/v2/torrents/resume') && u.includes(H1)));
  état = await (await fetch(base + '/status')).json();
  test('la page ne signale plus la pause', état.enPauseVpn === false);

  // 3. Un torrent d'une autre catégorie est refusé.
  let rep = await fetch(base + '/pause', { method: 'POST', headers: h, body: JSON.stringify({ hash: H2 }) });
  test('pause d\'un torrent hors JMH refusée', rep.status === 403);
  rep = await fetch(base + '/remove', { method: 'POST', headers: h, body: JSON.stringify({ hash: H2, files: true }) });
  test('suppression d\'un torrent hors JMH refusée', rep.status === 403 && torrents.has(H2));

  // 4. Les applications vont dans « À vérifier », jamais lancées seules.
  test('les .exe vont dans Téléchargements/À vérifier', DOSSIERS_CLASSEMENT.application === 'Téléchargements/À vérifier');

  serveur.close();
  serveur.closeAllConnections?.();
  await attendre(50);
  fs.rmSync(racine, { recursive: true, force: true });
  console.log(reussiteOuPas());
  function reussiteOuPas() { return process.exitCode ? '\nDes tests ont échoué.' : `\n${réussis} vérifications OK.`; }
  process.exit(process.exitCode || 0);
})();
