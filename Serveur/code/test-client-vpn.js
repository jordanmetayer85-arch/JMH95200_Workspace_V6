'use strict';
// Test de la coupure automatique du VPN « Windows » : node test-client-vpn.js
const assert = require('assert');
const { createClientVpn } = require('./client-vpn');

async function scenario(probeResults) {
  const calls = [];
  let autoDisabled = 0, proxyMode = null;
  const probes = [...probeResults];
  const vpn = createClientVpn({
    getConfig: () => ({ serverUrl: 'https://nas.test:3443', vpn: { configured: true, host: '10.0.0.2', port: 8888, mode: 'system', enabled: true } }),
    getSession: () => ({ setProxy: async p => { proxyMode = p.mode; } }),
    getCredentials: async () => null,
    windowsOperation: async op => { calls.push('fenêtre:' + op); return { ok: true, active: true }; },
    systemOperation: async op => { calls.push('système:' + op); return { ok: true, active: op === 'Status' }; },
    saveState: async () => {},
    onAutoDisable: () => { autoDisabled++; },
    probe: async () => { const r = probes.shift(); if (r instanceof Error) throw r; return r; },
    interval: 60000,
  });
  await vpn.resume();
  assert.ok(vpn.isWatching(), 'la surveillance démarre quand le proxy Windows est actif');
  for (let i = 0; i < probeResults.length; i++) await vpn.check();
  return { vpn, calls, autoDisabled, proxyMode };
}

(async () => {
  if (process.platform !== 'win32') { console.log('Test ignoré : Windows seulement.'); return; }
  const panne = new Error('Le proxy VPN ne répond pas assez vite.');

  // Tunnel en panne trois fois de suite : Windows retrouve ses réglages et l'utilisateur est prévenu.
  let r = await scenario([panne, panne, panne]);
  assert.deepStrictEqual(r.calls, ['système:Status', 'système:Disable']);
  assert.strictEqual(r.autoDisabled, 1);
  assert.strictEqual(r.proxyMode, 'system');
  assert.ok(!r.vpn.isWatching(), 'la surveillance s’arrête après la coupure');

  // Deux échecs puis une réponse : rien n'est coupé (simple coupure passagère).
  r = await scenario([panne, panne, { verified: true, ip: '1.2.3.4' }, panne, panne]);
  assert.deepStrictEqual(r.calls, ['système:Status']);
  assert.strictEqual(r.autoDisabled, 0);
  assert.ok(r.vpn.isWatching());
  r.vpn.shutdown();

  // Fermeture de JMH avec le proxy actif : Windows retrouve ses réglages.
  r = await scenario([]);
  await r.vpn.shutdown();
  assert.deepStrictEqual(r.calls, ['système:Status', 'système:Disable']);
  assert.ok(!r.vpn.isWatching());

  console.log('Coupure automatique du VPN : 3 scénarios OK');
})().catch(error => { console.error(error); process.exit(1); });
