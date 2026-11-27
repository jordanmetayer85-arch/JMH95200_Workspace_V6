// JMH OS Salon · bureau : écran d'accueil, barre des tâches, menu et panneaux (réseau, son, extinction).
'use strict';
(() => {
  const os = window.jmhOS || {
    // Aperçu hors du système (navigateur) : fausses réponses pour voir l'interface.
    mode: async () => ({ ok: true }), jmh: async () => ({ ok: true }), fermer: async () => ({ ok: true }),
    info: async () => ({ ok: true, host: 'jmh-salon', ip: '192.168.1.50', version: '0.5', app: '8.0.0' }),
    reseau: async () => ({ ok: true, wifi: true, wifiOn: true, devices: [{ type: 'ethernet', state: 'connected', connection: 'Câble' }], networks: [{ ssid: 'Box-Maison', signal: 82, secure: true, active: true }, { ssid: 'Voisin 5G', signal: 40, secure: true }] }),
    wifiConnecter: async () => ({ ok: true }), wifiOublier: async () => ({ ok: true }), wifiRadio: async () => ({ ok: true }),
    son: async v => ({ ok: true, volume: typeof v === 'number' ? v : .6, muet: false }), alimentation: async () => ({ ok: false, error: 'Aperçu' }),
    web: async () => ({ ok: true }), onWeb() {},
    onMode() {}, onToast() {}, onJmh() {}
  };
  const $ = id => document.getElementById(id);
  const html = document.documentElement;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  let base = 'accueil', ouvert = null;
  const ouverts = new Set();
  function taches() { $('tacheJmh').hidden = !ouverts.has('jmh'); $('tacheWeb').hidden = !ouverts.has('web'); }

  // ── Modes : accueil (plein écran), jmh / web (application au-dessus de la barre), menu (panneau ouvert) ──
  function afficher(nouvelle) {
    base = nouvelle;
    html.dataset.mode = base === 'accueil' ? 'accueil' : 'barre';
    if (base !== 'accueil') { html.dataset.app = base; ouverts.add(base); }
    taches();
    $('btnAccueil').classList.toggle('is-active', base === 'accueil');
    $('btnJmh').classList.toggle('is-active', base === 'jmh');
    $('btnWeb').classList.toggle('is-active', base === 'web');
  }
  function montrer(nouvelle) {
    fermer(false); afficher(nouvelle); os.mode(base);
    if (base === 'accueil') document.querySelector('.tuile-jmh')?.focus();
  }
  function ouvrir(nom) {
    if (ouvert === nom) { fermer(); return; }
    fermer(false);
    const p = $('panneau-' + nom); if (!p) return;
    ouvert = nom; p.hidden = false; html.classList.add('panneau-ouvert');
    document.querySelectorAll(`.barre [data-panneau="${nom}"]`).forEach(b => b.classList.add('is-open'));
    if (base !== 'accueil') { html.dataset.mode = 'menu'; os.mode('menu'); }
    if (nom === 'wifi') chargerReseau();
    if (nom === 'son') chargerSon();
    if (nom === 'alimentation') { $('alimEtat').textContent = 'Appuie deux fois pour confirmer.'; document.querySelectorAll('.alim button').forEach(b => b.classList.remove('is-confirm')); }
    setTimeout(() => p.querySelector('button, input')?.focus(), 30);
  }
  function fermer(retour = true) {
    if (ouvert) $('panneau-' + ouvert).hidden = true;
    ouvert = null; html.classList.remove('panneau-ouvert');
    document.querySelectorAll('.barre .is-open').forEach(b => b.classList.remove('is-open'));
    if (retour && base !== 'accueil') { html.dataset.mode = 'barre'; os.mode(base); }
  }
  os.onMode(m => {
    const mode = typeof m === 'string' ? m : m.mode;
    if (Array.isArray(m?.ouverts)) { ouverts.clear(); m.ouverts.forEach(n => ouverts.add(n)); taches(); }
    if (mode === 'menu') { if (!ouvert) ouvrir('menu'); }
    else { if (ouvert) fermer(false); if (mode !== base) afficher(mode); }
  });

  document.addEventListener('click', async e => {
    const f = e.target.closest('[data-fermer]'); if (f) { fermer(false); const nom = f.dataset.fermer; ouverts.delete(nom); taches(); if (base === nom) afficher('accueil'); os.fermer(nom); return; }
    const p = e.target.closest('[data-panneau]'); if (p) { ouvrir(p.dataset.panneau); return; }
    const u = e.target.closest('[data-url]'); if (u) { fermer(false); afficher('web'); os.web('aller', u.dataset.url); return; }
    const w = e.target.closest('[data-web]'); if (w) { os.web(w.dataset.web); return; }
    const a = e.target.closest('[data-action]');
    if (a) {
      const action = a.dataset.action;
      if (action === 'accueil') montrer('accueil');
      else if (action === 'ouvrir-jmh') montrer('jmh');
      else if (action === 'ouvrir-web') montrer('web');
      else if (action === 'recharger') { fermer(false); afficher('jmh'); os.jmh('recharger'); }
      else if (action === 'connexion') { fermer(); os.jmh('connexion'); }
      return;
    }
    if (e.target === $('voile')) fermer();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && ouvert) { e.preventDefault(); fermer(); }
    else if (e.key === 'Meta') { e.preventDefault(); ouvrir('menu'); }
  });

  // ── Navigateur : barre d'adresse dans la barre des tâches ──
  $('barreWeb').addEventListener('submit', e => { e.preventDefault(); const v = $('adresseWeb').value; $('adresseWeb').blur(); os.web('aller', v); });
  $('adresseWeb').addEventListener('focus', e => setTimeout(() => e.target.select(), 0));
  os.onWeb(etat => {
    if (document.activeElement !== $('adresseWeb')) $('adresseWeb').value = etat.url && !etat.url.startsWith('https://www.google.com/') ? etat.url : (etat.url || '').includes('/search?') ? decodeURIComponent((etat.url.match(/[?&]q=([^&]*)/) || [, ''])[1].replace(/\+/g, ' ')) : '';
    document.querySelector('[data-web="retour"]').disabled = !etat.retour;
    document.querySelector('[data-web="avant"]').disabled = !etat.avant;
    $('icoRecharger').dataset.ico = etat.charge ? 'stop' : 'reload';
  });

  // ── Heure ──
  function horloge() {
    const d = new Date();
    const h = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    $('heure').textContent = h; $('grandeHeure').textContent = h;
    $('date').textContent = d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
    $('grandeDate').textContent = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
    const hr = d.getHours(); $('salut').textContent = hr < 5 ? 'Bonne nuit' : hr < 12 ? 'Bonjour' : hr < 18 ? 'Bon après-midi' : 'Bonsoir';
  }
  horloge(); setInterval(horloge, 5000);

  // ── Infos système ──
  os.info().then(i => {
    if (!i.ok) return;
    const parts = [i.host && 'Appareil : ' + i.host, i.ip && 'Adresse : ' + i.ip, i.version && 'JMH OS ' + i.version, 'JMH ' + i.app].filter(Boolean);
    $('infos').replaceChildren(...parts.map(t => el('span', '', t)));
    $('menuInfos').textContent = [i.ip, 'JMH ' + i.app].filter(Boolean).join(' · ');
  });

  // ── Réseau ──
  const barres = s => { const n = s > 75 ? 4 : s > 50 ? 3 : s > 25 ? 2 : 1; const w = el('span', 'signal'); for (let i = 1; i <= 4; i++) w.append(el('i', i <= n ? 'on' : '')); return w; };
  let dernierReseau = null;
  function iconeReseau(r) {
    const cable = r.devices?.find(d => d.type === 'ethernet' && d.state === 'connected');
    const wifi = r.networks?.find(n => n.active);
    const ico = cable ? 'ethernet' : wifi ? 'wifi' : 'offline';
    $('icoReseau').querySelector('.ico').dataset.ico = ico;
    $('tuileReseau').textContent = cable ? 'Câble branché' : wifi ? wifi.ssid : r.wifi ? 'Choisir un Wi-Fi' : 'Pas de connexion';
  }
  async function chargerReseau(silencieux = false) {
    if (!silencieux) $('reseauEtat').textContent = 'Recherche des réseaux…';
    const r = await os.reseau(); dernierReseau = r;
    if (!r.ok) { $('reseauEtat').textContent = r.error || 'Réseau indisponible.'; return; }
    iconeReseau(r);
    if (silencieux && ouvert !== 'wifi') return;
    const liste = $('reseaux'); liste.replaceChildren();
    for (const d of r.devices.filter(d => d.type === 'ethernet')) {
      const box = el('div', 'filaire'), icone = el('span', 'ico'); icone.dataset.ico = 'ethernet'; box.append(icone);
      const t = el('div'); t.append(el('b', '', 'Câble réseau'), el('small', '', d.state === 'connected' ? 'Connecté' + (d.connection ? ' · ' + d.connection : '') : 'Débranché'));
      box.append(t); liste.append(box);
    }
    $('wifiBascule').hidden = !r.wifi; $('wifiOn').checked = r.wifiOn;
    if (!r.wifi) { $('reseauEtat').textContent = r.devices.some(d => d.state === 'connected') ? 'Cet appareil n’a pas de Wi-Fi : il utilise le câble.' : 'Aucune carte réseau sans fil sur cet appareil.'; return; }
    if (!r.wifiOn) { $('reseauEtat').textContent = 'Le Wi-Fi est coupé.'; return; }
    $('reseauEtat').textContent = r.networks.length ? 'Choisis ton réseau Wi-Fi :' : 'Aucun réseau Wi-Fi trouvé.';
    for (const n of r.networks) {
      const item = el('div', 'reseau' + (n.active ? ' is-active' : ''));
      const b = el('button'); b.type = 'button';
      b.append(barres(n.signal), el('span', 'nom', n.ssid));
      if (n.active) b.append(el('small', '', 'Connecté'));
      if (n.secure) { const l = el('span', 'ico lock'); l.dataset.ico = 'lock'; b.append(l); }
      b.addEventListener('click', () => formulaire(item, n));
      item.append(b); liste.append(item);
    }
  }
  function formulaire(item, n) {
    document.querySelectorAll('.reseau form').forEach(f => f.remove());
    const f = el('form');
    if (n.active) {
      const oublier = el('button', 'petit', 'Oublier ce réseau'); oublier.type = 'button';
      oublier.addEventListener('click', async () => { const r = await os.wifiOublier(n.ssid); toast(r.ok ? 'Réseau oublié.' : r.error); chargerReseau(); });
      f.append(oublier); item.append(f); return;
    }
    const mdp = el('input'); mdp.type = 'password'; mdp.placeholder = n.secure ? 'Mot de passe du Wi-Fi' : 'Réseau ouvert'; mdp.disabled = !n.secure; mdp.autocomplete = 'off';
    const go = el('button', 'bouton', 'Connecter'); go.type = 'submit';
    f.append(mdp, go); item.append(f);
    f.addEventListener('submit', async e => {
      e.preventDefault(); go.disabled = true; go.textContent = 'Connexion…';
      const r = await os.wifiConnecter(n.ssid, n.secure ? mdp.value : undefined);
      go.disabled = false; go.textContent = 'Connecter';
      if (r.ok) { toast('Connecté à ' + n.ssid + '.'); chargerReseau(); } else { toast(r.error || 'Connexion impossible.'); mdp.select(); }
    });
    (n.secure ? mdp : go).focus();
  }
  $('wifiOn').addEventListener('change', async e => { await os.wifiRadio(e.target.checked); setTimeout(() => chargerReseau(), 1500); });
  chargerReseau(true); setInterval(() => chargerReseau(true), 30000);

  // ── Son ──
  function afficherSon(r) {
    if (!r.ok) { $('tuileSon').textContent = 'Indisponible'; return; }
    const v = Math.round(r.volume * 100);
    $('sonNiveau').value = v; $('sonValeur').textContent = r.muet ? 'Muet' : v + ' %';
    $('sonMuet').textContent = r.muet ? 'Rétablir' : 'Couper';
    $('tuileSon').textContent = r.muet ? 'Coupé' : 'Volume ' + v + ' %';
    $('icoSon').querySelector('.ico').dataset.ico = r.muet || v === 0 ? 'muet' : 'son';
  }
  const chargerSon = async () => afficherSon(await os.son());
  let attenteSon = null;
  $('sonNiveau').addEventListener('input', e => { $('sonValeur').textContent = e.target.value + ' %'; clearTimeout(attenteSon); attenteSon = setTimeout(async () => afficherSon(await os.son(Number(e.target.value) / 100)), 80); });
  $('sonMuet').addEventListener('click', async () => afficherSon(await os.son('muet')));
  chargerSon();

  // ── Éteindre / redémarrer (deux appuis) ──
  document.querySelectorAll('.alim button').forEach(b => b.addEventListener('click', async () => {
    const action = b.dataset.alim;
    if (!b.classList.contains('is-confirm')) {
      document.querySelectorAll('.alim button').forEach(x => x.classList.remove('is-confirm'));
      b.classList.add('is-confirm');
      $('alimEtat').textContent = action === 'eteindre' ? 'Appuie encore pour éteindre.' : 'Appuie encore pour redémarrer.';
      return;
    }
    $('alimEtat').textContent = action === 'eteindre' ? 'Extinction…' : 'Redémarrage…';
    const r = await os.alimentation(action);
    if (!r.ok) { $('alimEtat').textContent = r.error || 'Impossible.'; b.classList.remove('is-confirm'); }
  }));

  // ── Messages ──
  let tempo = null;
  function toast(text) { const t = $('toast'); t.textContent = text; t.classList.add('is-on'); clearTimeout(tempo); tempo = setTimeout(() => t.classList.remove('is-on'), 3500); }
  os.onToast(t => { if (base === 'barre' && !ouvert) ouvrir('menu'); toast(t); });
  os.onJmh(() => {});
  // Fond du menu : image figée de JMH (la transparence ne marche pas sous Cage).
  (os.onFond || (() => {}))(url => { $('fond').style.backgroundImage = url ? 'url("' + url + '")' : ''; });

  afficher('accueil');
})();
