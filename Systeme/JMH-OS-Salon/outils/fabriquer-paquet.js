// Fabrique le dossier « dist » de JMH OS Salon :
//   preseed.cfg, jmh-os-setup.sh  → lus par l'installateur Debian
//   jmh-os-paquet.tar.gz (+ .sha256) → le client JMH (mêmes fichiers que l'application Windows) et les réglages du système
// Usage : node outils/fabriquer-paquet.js
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFileSync } = require('child_process');
const RACINE = path.resolve(__dirname, '..'), CODE = path.resolve(RACINE, '../../Serveur/code'), DIST = path.join(RACINE, 'dist');
const TRAVAIL = path.join(DIST, '_paquet');

// Fichiers du client : electron-main.js et preload.js, puis tout ce qu'ils chargent (require locaux), et les pages de connexion.
function dependances(depart) {
  const vus = new Set(), file = [...depart];
  while (file.length) {
    const f = file.pop(); if (vus.has(f)) continue; vus.add(f);
    if (!f.endsWith('.js')) continue;
    const texte = fs.readFileSync(path.join(CODE, f), 'utf8');
    for (const m of texte.matchAll(/require\(\s*['"](\.\/[^'"]+)['"]\s*\)/g)) {
      let cible = path.posix.normalize(m[1]); if (!/\.(js|json|cjs)$/.test(cible)) cible += '.js';
      if (fs.existsSync(path.join(CODE, cible))) file.push(cible);
    }
  }
  return [...vus];
}
const client = new Set([
  ...dependances(['electron-main.js', 'preload.js']),
  'package.json', 'build-info.json', 'installation-defaults.json', 'installation-defaults.js',
  // Adresse du NAS de cette maison (fichier local, jamais publié) : embarquée si elle existe.
  ...(fs.existsSync(path.join(CODE, 'installation-defaults.local.json')) ? ['installation-defaults.local.json'] : []),
  'installation-wizard.html', 'connection-setup.html', 'connection-setup.css', 'connection-setup.js',
  'connection-setup-page.css', 'connection-setup-client.js',
  // Lus directement par le client (sans require) : il plante au démarrage s'ils manquent.
  'windows-audio.cs', 'vpn-launcher.ps1', 'vpn-proxy.ps1',
  'public/assets/icon.png', 'public/assets/icon-512.png', 'public/assets/jmh-app-512.png',
  // Bureau de JMH OS Salon (barre des tâches, accueil) : chargé par os-salon.js.
  'os-salon-preload.js', 'os-salon/bureau.html', 'os-salon/bureau.css', 'os-salon/bureau.js', 'os-salon/applis.json',
  'public/design8/fonts/sora-latin-wght-normal.woff2', 'public/design8/fonts/sora-latin-ext-wght-normal.woff2', 'public/design8/fonts/OFL-Sora.txt'
].filter(f => fs.existsSync(path.join(CODE, f))));

// On vide dist/ sauf « journaux » (rapports de démarrage envoyés par les machines).
fs.mkdirSync(DIST, { recursive: true });
for (const f of fs.readdirSync(DIST)) if (f !== 'journaux') fs.rmSync(path.join(DIST, f), { recursive: true, force: true });
fs.mkdirSync(path.join(TRAVAIL, 'client'), { recursive: true });
for (const f of client) { const d = path.join(TRAVAIL, 'client', f); fs.mkdirSync(path.dirname(d), { recursive: true }); fs.copyFileSync(path.join(CODE, f), d); }

// Réglages du système (fins de ligne Unix obligatoires pour les scripts).
const texte = f => /\.(sh|service|plymouth|script|cfg|conf)$|jmh-(session|cage|diagnostic|maj-test)$|os-release-jmh$|.rules$/.test(f);
function copier(src, dst) {
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  if (texte(src)) fs.writeFileSync(dst, fs.readFileSync(src, 'utf8').replace(/\r\n/g, '\n')); else fs.copyFileSync(src, dst);
}
(function parcourir(dossier, cible) {
  for (const e of fs.readdirSync(dossier, { withFileTypes: true })) {
    const s = path.join(dossier, e.name), d = path.join(cible, e.name);
    e.isDirectory() ? parcourir(s, d) : copier(s, d);
  }
})(path.join(RACINE, 'systeme'), path.join(TRAVAIL, 'systeme'));
fs.copyFileSync(path.join(CODE, 'public/assets/jmh-app-512.png'), path.join(TRAVAIL, 'systeme/plymouth/logo.png'));

// Archive (tar de Windows ou de Linux), empreinte, fichiers de l'installateur.
execFileSync('tar', ['-czf', 'jmh-os-paquet.tar.gz', '-C', '_paquet', 'client', 'systeme'], { cwd: DIST }); // chemins relatifs : « C: » gêne le tar de Git Bash
const empreinte = crypto.createHash('sha256').update(fs.readFileSync(path.join(DIST, 'jmh-os-paquet.tar.gz'))).digest('hex');
fs.writeFileSync(path.join(DIST, 'jmh-os-paquet.sha256'), empreinte + '\n');
for (const f of ['preseed.cfg', 'jmh-os-setup.sh']) copier(path.join(RACINE, 'installation', f), path.join(DIST, f));
// Fige l'empreinte du paquet dans le script d'installation copié (contrôle d'intégrité non TOFU).
const setup = path.join(DIST, 'jmh-os-setup.sh');
fs.writeFileSync(setup, fs.readFileSync(setup, 'utf8').replace('PAQUET_SHA256=""', 'PAQUET_SHA256="' + empreinte + '"'));
fs.rmSync(TRAVAIL, { recursive: true, force: true });

console.log(`JMH OS Salon : ${client.size} fichiers du client JMH, version ${require(path.join(CODE, 'build-info.json')).version}`);
console.log(`Paquet : ${(fs.statSync(path.join(DIST, 'jmh-os-paquet.tar.gz')).size / 1024).toFixed(0)} Ko · sha256 ${empreinte.slice(0, 16)}…`);
console.log('Dossier prêt :', DIST);
