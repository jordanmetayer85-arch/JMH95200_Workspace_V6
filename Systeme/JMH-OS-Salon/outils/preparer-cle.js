// Prépare une clé USB Ventoy pour installer JMH OS Salon sans le PC.
// Usage : node outils/fabriquer-paquet.js   puis   node outils/preparer-cle.js G: <image Debian 13 netinst>
// Rien n'est effacé sur la clé : on ajoute l'image Debian, les fichiers JMH et les réglages Ventoy
// (installation automatique + injection des fichiers JMH dans l'installateur, dans /jmh-os).
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const [lecteur, image] = process.argv.slice(2);
if (!/^[A-Za-z]:$/.test(lecteur || '') || !image || !fs.existsSync(image)) {
  console.error('Usage : node outils/preparer-cle.js G: chemin/vers/debian-13.x-amd64-netinst.iso'); process.exit(1);
}
const CLE = lecteur.toUpperCase() + '/', DIST = path.resolve(__dirname, '..', 'dist');
if (!fs.existsSync(CLE + 'ventoy') && !fs.readdirSync(CLE).some(f => /\.iso$/i.test(f))) console.warn('Attention : cette clé ne ressemble pas à une clé Ventoy.');
for (const f of ['preseed.cfg', 'jmh-os-setup.sh', 'jmh-os-paquet.tar.gz', 'jmh-os-paquet.sha256'])
  if (!fs.existsSync(path.join(DIST, f))) { console.error('Manque dist/' + f + ' : lance d’abord outils/fabriquer-paquet.js'); process.exit(1); }

// 1. Image Debian (copiée une seule fois)
const nomIso = path.basename(image), isoCle = CLE + 'JMH-OS-Salon/' + nomIso;
fs.mkdirSync(CLE + 'JMH-OS-Salon', { recursive: true });
if (!fs.existsSync(isoCle) || fs.statSync(isoCle).size !== fs.statSync(image).size) { console.log('Copie de', nomIso, '…'); fs.copyFileSync(image, isoCle); }

// 2. Fichiers JMH : réponses de l'installateur + archive injectée (jmh-os/…)
const jmh = CLE + 'ventoy/jmh/', travail = path.join(DIST, '_cle');
fs.mkdirSync(jmh, { recursive: true });
fs.copyFileSync(path.join(DIST, 'preseed.cfg'), jmh + 'preseed.cfg');
fs.rmSync(travail, { recursive: true, force: true }); fs.mkdirSync(path.join(travail, 'jmh-os'), { recursive: true });
for (const f of ['jmh-os-setup.sh', 'jmh-os-paquet.tar.gz', 'jmh-os-paquet.sha256']) fs.copyFileSync(path.join(DIST, f), path.join(travail, 'jmh-os', f));
execFileSync('tar', ['-czf', '../jmh-os-injection.tar.gz', 'jmh-os'], { cwd: travail });
fs.copyFileSync(path.join(DIST, 'jmh-os-injection.tar.gz'), jmh + 'jmh-os.tar.gz');
fs.rmSync(travail, { recursive: true, force: true });

// 3. Réglages Ventoy (les entrées des autres images de la clé sont gardées)
const json = CLE + 'ventoy/ventoy.json', isoV = '/JMH-OS-Salon/' + nomIso;
let conf = {}; try { conf = JSON.parse(fs.readFileSync(json, 'utf8')); } catch {}
const poser = (cle, entree) => { conf[cle] = (conf[cle] || []).filter(e => e.image !== isoV).concat(entree); };
poser('auto_install', { image: isoV, template: ['/ventoy/jmh/preseed.cfg'], autosel: 1 });
poser('injection', { image: isoV, archive: '/ventoy/jmh/jmh-os.tar.gz' });
const version = (fs.readFileSync(path.resolve(__dirname, '../systeme/os-release-jmh'), 'utf8').match(/^VERSION="?([^"\n]+)/m) || [, ''])[1];
poser('menu_alias', { image: isoV, alias: `JMH OS Salon ${version} : installation (efface le disque choisi)` });
fs.writeFileSync(json, JSON.stringify(conf, null, 2) + '\n');

console.log('Clé prête :', CLE, '→ menu Ventoy « JMH OS Salon', version + ' »');
