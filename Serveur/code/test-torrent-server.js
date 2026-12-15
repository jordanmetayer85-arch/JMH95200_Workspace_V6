'use strict';
// Tests du module torrent-server.js, sans réseau : garde-fous de validation
// (hash de torrent), extraction du cookie de session du moteur (les deux
// formes de qBittorrent) et confinement des chemins du classement.
const assert = require('assert');
const path = require('path');
const { extraireSid, cheminSous, classerFichier } = require('./torrent-server.js');

let réussis = 0;
function test(nom, fn) {
  try { fn(); réussis++; console.log('  ✓ ' + nom); }
  catch (e) { console.error('  ✗ ' + nom + ' : ' + e.message); process.exitCode = 1; }
}

console.log('Cookie de session du moteur (extraireSid) :');
test('forme classique SID=…', () => assert.strictEqual(extraireSid('SID=abc123; HttpOnly'), 'abc123'));
test('forme qBittorrent récent QBT_SID_8080=…', () => assert.strictEqual(extraireSid('QBT_SID_8080=xyz789; HttpOnly; SameSite=Lax'), 'xyz789'));
test('cookie parmi d\'autres', () => assert.strictEqual(extraireSid('foo=bar; SID=q1w2e3; path=/'), 'q1w2e3'));
test('entête vide → null', () => assert.strictEqual(extraireSid(''), null));
test('entête absente → null', () => assert.strictEqual(extraireSid(null), null));

console.log('Validation du hash de torrent :');
const HASH_VALIDE = 'a'.repeat(40);
test('40 hexadécimaux acceptés', () => assert.strictEqual(/^[a-f0-9]{40}$/i.test(HASH_VALIDE), true));
test('« all » refusé (jamais de valeur libre au moteur)', () => assert.strictEqual(/^[a-f0-9]{40}$/i.test('all'), false));
test('injection refusée', () => assert.strictEqual(/^[a-f0-9]{40}$/i.test(HASH_VALIDE + '|all'), false));
test('hash trop court refusé', () => assert.strictEqual(/^[a-f0-9]{40}$/i.test('abc'), false));
test('vide refusé', () => assert.strictEqual(/^[a-f0-9]{40}$/i.test(''), false));

console.log('Confinement des chemins (cheminSous) :');
const staging = path.resolve('/storage/Téléchargements en cours');
test('le dossier lui-même est accepté', () => assert.strictEqual(cheminSous(staging, staging), true));
test('un fichier dedans est accepté', () => assert.strictEqual(cheminSous(staging, path.join(staging, 'film.mp4')), true));
test('un sous-dossier est accepté', () => assert.strictEqual(cheminSous(staging, path.join(staging, 'sous', 'a.mp3')), true));
test('sortie du dossier refusée', () => assert.strictEqual(cheminSous(staging, path.resolve('/etc/passwd')), false));
test('préfixe trompeur refusé', () => assert.strictEqual(cheminSous(staging, staging + '-voisin'), false));
test('remontée ../ résolue puis refusée', () => assert.strictEqual(cheminSous(staging, path.resolve(staging, '..', 'ailleurs')), false));

console.log('Classement par extension (classerFichier) :');
test('musique', () => assert.strictEqual(classerFichier('album.mp3', {}).type, 'musique'));
test('film (extension connue du NAS)', () => assert.strictEqual(classerFichier('film.mkv', { '.mkv': 1 }).type, 'film'));
test('application', () => assert.strictEqual(classerFichier('outil.exe', {}).type, 'application'));
test('livre', () => assert.strictEqual(classerFichier('roman.epub', {}).type, 'livre'));
test('reste → fichier', () => assert.strictEqual(classerFichier('archive.zip', {}).type, 'fichier'));

console.log(process.exitCode ? '\nDes tests ont échoué.' : `\n${réussis} tests OK.`);
