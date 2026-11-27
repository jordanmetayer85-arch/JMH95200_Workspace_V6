// Petit serveur web local (lecture seule) qui sert le dossier « dist » pendant une installation de test.
// Usage : node outils/serveur-installation.js [port]   puis, à l'écran de démarrage Debian :
//   Advanced options › Automated install › url=http://<adresse affichée>:<port>/preseed.cfg
//   Sur le port 80, l'adresse IP seule suffit (Debian cherche alors /d-i/trixie/./preseed.cfg).
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const DIST = path.resolve(__dirname, '..', 'dist'), PORT = Number(process.argv[2]) || 8095;
const FICHIERS = new Set(['preseed.cfg', 'jmh-os-setup.sh', 'jmh-os-paquet.tar.gz', 'jmh-os-paquet.sha256']);
const TYPES = { '.cfg': 'text/plain; charset=utf-8', '.sh': 'text/x-shellscript; charset=utf-8', '.sha256': 'text/plain', '.gz': 'application/gzip' };
http.createServer((req, res) => {
  // Diagnostic : la machine de test peut envoyer un journal (« journalctl -b | curl -T - http://<adresse>/r »), 20 Mo au plus.
  if (req.method === 'PUT') {
    const dossier = path.join(DIST, 'journaux'); fs.mkdirSync(dossier, { recursive: true });
    const fichier = path.join(dossier, `journal-${Date.now()}.txt`), sortie = fs.createWriteStream(fichier); let taille = 0;
    req.on('data', d => { taille += d.length; if (taille > 20e6) { req.destroy(); sortie.destroy(); } else sortie.write(d); });
    req.on('end', () => { sortie.end(); console.log('Journal reçu :', fichier, taille, 'octets'); res.writeHead(200).end('Journal reçu, merci.\n'); });
    return;
  }
  // Seul le nom du fichier compte : « 192.168.x.y » tapé seul fait demander /d-i/trixie/./preseed.cfg.
  const nom = path.posix.basename(decodeURIComponent((req.url || '/').split('?')[0]));
  if (req.method !== 'GET' || !FICHIERS.has(nom)) { res.writeHead(404).end('Introuvable'); return; }
  const fichier = path.join(DIST, nom);
  if (!fs.existsSync(fichier)) { res.writeHead(404).end('Lance d’abord outils/fabriquer-paquet.js'); return; }
  console.log(new Date().toLocaleTimeString('fr-FR'), req.socket.remoteAddress, '→', nom);
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(nom)] || 'application/octet-stream', 'Content-Length': fs.statSync(fichier).size });
  fs.createReadStream(fichier).pipe(res);
}).listen(PORT, () => {
  console.log(`Serveur d'installation JMH OS Salon sur le port ${PORT}. Adresses de ce PC :`);
  for (const [nom, adresses] of Object.entries(os.networkInterfaces()))
    for (const a of adresses) if (a.family === 'IPv4' && !a.internal) console.log(`  ${nom.padEnd(28)} http://${a.address}:${PORT}/preseed.cfg`);
});
