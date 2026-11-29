'use strict';
// Valeurs par défaut du client Windows. installation-defaults.json est générique (publié) ;
// installation-defaults.local.json, s'il existe, apporte l'adresse d'un NAS précis (jamais publié).
const base = require('./installation-defaults.json');
let local = {};
try { local = require('./installation-defaults.local.json'); } catch {}
module.exports = { ...base, ...local, nas: { ...base.nas, ...local.nas }, vpn: { ...base.vpn, ...local.vpn } };
