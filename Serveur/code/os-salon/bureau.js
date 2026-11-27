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
    bluetooth: async () => ({ ok: true, present: true, allume: true, recherche: false, appareils: [{ mac: 'AA:BB:CC:DD:EE:01', nom: 'JBL Flip 5', apparie: true, connecte: true }, { mac: 'AA:BB:CC:DD:EE:02', nom: 'Enceinte salon', apparie: false, connecte: false }] }),
    batterie: async () => ({ ok: true, present: true, niveau: 72, enCharge: false, secteur: false }),
    sorties: async id => ({ ok: true, sorties: [{ id: '48', nom: 'Haut-parleurs', type: 'interne', actif: id !== '61' }, { id: '61', nom: 'JBL Flip 5', type: 'bluetooth', actif: id === '61' }] }),
    meteo: async () => ({ ok: true, ville: 'Montmorency', temperature: 8, ciel: 'Couvert', min: 4, max: 11 }),
    applis: async () => ({ ok: true, installees: ['netflix', 'spotify', 'youtube'], catalogue: [
      { id: 'netflix', nom: 'Netflix', type: 'Films et séries', couleur: '#e50914' }, { id: 'youtube', nom: 'YouTube', type: 'Vidéos', couleur: '#ff0033' },
      { id: 'spotify', nom: 'Spotify', type: 'Musique', couleur: '#1ed760', texte: '#000000' }, { id: 'deezer', nom: 'Deezer', type: 'Musique', couleur: '#a238ff' },
      { id: 'disney', nom: 'Disney+', type: 'Films et séries', couleur: '#0e3b8c' }, { id: 'arte', nom: 'Arte', type: 'Télévision', couleur: '#fa481c' }] }),
    applisInstaller: async (id, oui) => ({ ok: true, installees: oui ? ['netflix', 'spotify', 'youtube', id] : ['netflix', 'spotify', 'youtube'].filter(x => x !== id) }),
    onMode() {}, onToast() {}, onJmh() {}
  };
  const $ = id => document.getElementById(id);
  const html = document.documentElement;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  let base = 'accueil', ouvert = null, rubrique = 'wifi';
  // Une page est visible dans son panneau ou dans la fenêtre Réglages.
  const visible = nom => ouvert === nom || (ouvert === 'reglages' && rubrique === nom);
  const ouverts = new Set();
  function taches() { $('tacheJmh').hidden = !ouverts.has('jmh'); $('tacheWeb').hidden = !ouverts.has('web'); dessinerTaches(); }

  // ── Modes : accueil (plein écran), jmh / web (application au-dessus de la barre), menu (panneau ouvert) ──
  function afficher(nouvelle) {
    base = nouvelle;
    html.dataset.mode = base === 'accueil' ? 'accueil' : 'barre';
    if (base !== 'accueil') { html.dataset.app = base === 'jmh' ? 'jmh' : 'web'; html.dataset.courante = base; ouverts.add(base); }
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
    if (nom === 'bluetooth') chargerBt();
    if (nom === 'reglages') montrerRubrique(rubrique);
    if (nom === 'alimentation') { $('alimEtat').textContent = 'Appuie deux fois pour confirmer.'; document.querySelectorAll('.alim button').forEach(b => b.classList.remove('is-confirm')); }
    setTimeout(() => p.querySelector('button, input')?.focus(), 30);
  }
  function fermer(retour = true) {
    if (ouvert === 'reglages') rangerRubrique();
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
    const ap = e.target.closest('[data-appli]'); if (ap) { montrer(ap.dataset.appli); return; }
    const rb = e.target.closest('[data-rubrique]'); if (rb) { montrerRubrique(rb.dataset.rubrique); return; }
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
    $('titreAppli').textContent = etat.titre || '';
  });

  // ── Applications (Netflix, Spotify…) ──
  let catalogue = [], installees = [];
  const appliDe = id => catalogue.find(a => a.id === id);
  function vignette(a) {
    const v = el('span', 'vignette', a.nom.charAt(0).toUpperCase());
    v.style.background = a.couleur || '#333'; v.style.color = a.texte || '#fff';
    return v;
  }
  function dessinerTaches() {
    $('tachesApplis').replaceChildren(...[...ouverts].filter(id => id !== 'jmh' && id !== 'web').map(appliDe).filter(Boolean).map(a => {
      const t = el('div', 'barre-tache'), b = el('button', 'barre-app' + (base === a.id ? ' is-active' : '')), x = el('button', 'barre-fermer'), i = el('span', 'ico');
      b.dataset.appli = a.id; b.append(vignette(a), el('span', '', a.nom));
      x.dataset.fermer = a.id; x.setAttribute('aria-label', 'Fermer ' + a.nom); x.title = 'Fermer'; i.dataset.ico = 'stop'; x.append(i);
      t.append(b, x); return t;
    }));
  }
  function dessinerApplis() {
    $('mesApplis').replaceChildren(...installees.map(appliDe).filter(Boolean).map(a => {
      const b = el('button', 'appli'); b.dataset.appli = a.id; b.append(vignette(a), el('span', '', a.nom)); return b;
    }));
    $('mesApplis').hidden = !installees.length;
    $('catalogue').replaceChildren(...catalogue.map(a => {
      const present = installees.includes(a.id), carte = el('div', 'carte-appli'), texte = el('div', 'carte-texte'), actions = el('div', 'carte-actions');
      texte.append(el('b', '', a.nom), el('small', '', a.type || ''));
      const ouvrirB = el('button', 'petit', 'Ouvrir'); ouvrirB.dataset.appli = a.id;
      const ajout = el('button', present ? 'petit' : 'bouton', present ? 'Retirer' : 'Ajouter');
      ajout.addEventListener('click', async () => {
        const r = await os.applisInstaller(a.id, !present);
        if (!r.ok) { toast(r.error || 'Échec.'); return; }
        installees = r.installees; dessinerApplis();
        toast(present ? a.nom + ' est retiré de l’accueil.' : a.nom + ' est ajouté à l’accueil.');
      });
      actions.append(ouvrirB, ajout); carte.append(vignette(a), texte, actions); return carte;
    }));
    dessinerTaches();
  }
  os.applis().then(r => { if (r.ok) { catalogue = r.catalogue; installees = r.installees; dessinerApplis(); } });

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

  // ── Météo ──
  function afficherMeteo(r) {
    if (!r.ok) { toast(r.error || 'Météo indisponible.'); return; }
    $('meteoResume').textContent = r.ville ? `${r.temperature}° · ${r.ciel} · ${r.min}° / ${r.max}°` : 'Aucune ville choisie';
    if (document.activeElement !== $('meteoVilleR')) $('meteoVilleR').value = r.ville || '';
    $('meteoTexte').textContent = r.ville ? `${r.temperature}° · ${r.ciel} · ${r.min}° / ${r.max}° · ${r.ville}` : 'Météo : choisir une ville';
  }
  const meteo = () => os.meteo('lire').then(afficherMeteo).catch(() => {});
  $('meteo').addEventListener('click', () => { $('meteoVille').hidden = false; $('meteo').hidden = true; $('meteoNom').focus(); });
  $('meteoVille').addEventListener('submit', async e => {
    e.preventDefault();
    const r = await os.meteo('ville', $('meteoNom').value);
    $('meteoVille').hidden = true; $('meteo').hidden = false;
    afficherMeteo(r);
  });
  $('meteoForm').addEventListener('submit', async e => { e.preventDefault(); $('meteoVilleR').blur(); afficherMeteo(await os.meteo('ville', $('meteoVilleR').value)); });
  meteo(); setInterval(meteo, 20 * 60 * 1000);

  // ── Infos système ──
  os.info().then(i => {
    if (!i.ok) return;
    const parts = [i.host && 'Appareil : ' + i.host, i.ip && 'Adresse : ' + i.ip, i.version && 'JMH OS ' + i.version, 'JMH ' + i.app].filter(Boolean);
    $('infos').replaceChildren(...parts.map(t => el('span', '', t)));
    $('reglagesAppareil').textContent = i.host || 'Cet appareil';
    $('aPropos').replaceChildren(...[['Nom de l’appareil', i.host], ['Adresse sur le réseau', i.ip], ['JMH OS', i.version], ['Application JMH', i.app]].filter(([, v]) => v).map(([k, v]) => {
      const l = el('div', 'ligne'); l.append(el('span', '', k), el('b', '', v)); return l;
    }));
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
    if (silencieux && !visible('wifi')) return;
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
  const ICO_SORTIE = { bluetooth: 'bluetooth', ecran: 'ecran', interne: 'son' };
  function afficherSorties(r) {
    const liste = r && r.ok ? r.sorties : [];
    $('sorties').hidden = liste.length < 2;   // une seule sortie : rien à choisir
    $('sorties').replaceChildren(...liste.map(s => {
      const b = el('button', 'sortie'), rond = el('span', 'rond'), i = el('span', 'ico');
      b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(s.actif));
      i.dataset.ico = ICO_SORTIE[s.type] || 'son'; rond.append(i);
      b.append(rond, el('span', '', s.nom)); if (s.actif) b.append(el('small', '', 'Utilisée'));
      b.addEventListener('click', async () => {
        if (s.actif) return;
        const r2 = await os.sorties(s.id);
        if (!r2.ok) { toast(r2.error || 'Impossible de changer de sortie.'); return; }
        afficherSorties(r2); chargerSonSeul(); toast('Le son passe par : ' + s.nom + '.');
      });
      return b;
    }));
  }
  const chargerSonSeul = async () => afficherSon(await os.son());
  const chargerSon = async () => { chargerSonSeul(); afficherSorties(await os.sorties()); };
  let attenteSon = null;
  $('sonNiveau').addEventListener('input', e => { $('sonValeur').textContent = e.target.value + ' %'; clearTimeout(attenteSon); attenteSon = setTimeout(async () => afficherSon(await os.son(Number(e.target.value) / 100)), 80); });
  $('sonMuet').addEventListener('click', async () => afficherSon(await os.son('muet')));
  chargerSon();

  // ── Bluetooth ──
  let btRecherche = null;
  function afficherBt(r) {
    if (!r || !r.ok) return;
    $('icoBt').hidden = $('menuBt').hidden = $('rubriqueBt').hidden = !r.present;
    if (!r.present) { $('btEtat').textContent = 'Cet appareil n’a pas de Bluetooth.'; $('btBascule').hidden = $('btChercher').hidden = true; $('btAppareils').replaceChildren(); return; }
    $('btBascule').hidden = false; $('btOn').checked = r.allume;
    $('btChercher').hidden = !r.allume;
    $('btChercher').textContent = r.recherche ? 'Recherche en cours…' : 'Rechercher des appareils';
    if (!r.allume) { $('btEtat').textContent = 'Le Bluetooth est coupé.'; $('btAppareils').replaceChildren(); return; }
    const liste = [...r.appareils].sort((a, b) => b.connecte - a.connecte || b.apparie - a.apparie || a.nom.localeCompare(b.nom));
    $('btEtat').textContent = liste.length ? (r.recherche ? 'Choisis ton appareil (mets-le en mode appairage) :' : 'Tes appareils :') : r.recherche ? 'Recherche… mets ton enceinte en mode appairage.' : 'Aucun appareil. Lance une recherche.';
    $('btAppareils').replaceChildren(...liste.map(d => {
      const item = el('div', 'reseau' + (d.connecte ? ' is-active' : '')), b = el('button'), ic = el('span', 'ico');
      b.type = 'button'; ic.dataset.ico = 'bluetooth'; b.append(ic, el('span', 'nom', d.nom));
      if (d.connecte) b.append(el('small', '', 'Connecté')); else if (d.apparie) b.append(el('small', 'autre', 'Associé'));
      b.addEventListener('click', () => actionsBt(item, d)); item.append(b); return item;
    }));
  }
  function actionsBt(item, d) {
    document.querySelectorAll('#btAppareils form').forEach(f => f.remove());
    const f = el('form');
    const bouton = (texte, action, cls = 'petit') => {
      const x = el('button', cls, texte); x.type = 'button';
      x.addEventListener('click', async () => {
        f.querySelectorAll('button').forEach(y => { y.disabled = true; }); x.textContent = action === 'connecter' ? 'Connexion…' : '…';
        const r = await os.bluetooth(action, d.mac);
        if (!r.ok) toast(r.error || 'Échec.'); else if (action === 'connecter') toast(d.nom + ' est connecté : le son passe par lui.');
        afficherBt(r.ok ? r : await os.bluetooth());
      });
      return x;
    };
    if (d.connecte) f.append(bouton('Déconnecter', 'deconnecter'), bouton('Oublier', 'oublier'));
    else f.append(bouton('Connecter', 'connecter', 'bouton'), ...(d.apparie ? [bouton('Oublier', 'oublier')] : []));
    item.append(f);
  }
  const chargerBt = async () => afficherBt(await os.bluetooth());
  $('btOn').addEventListener('change', async e => afficherBt(await os.bluetooth(e.target.checked ? 'allumer' : 'eteindre')));
  $('btChercher').addEventListener('click', async () => {
    afficherBt(await os.bluetooth('chercher'));
    clearInterval(btRecherche); let tours = 0;
    btRecherche = setInterval(async () => {
      if (!visible('bluetooth') || ++tours > 10) { clearInterval(btRecherche); btRecherche = null; afficherBt(await os.bluetooth('arreter')); return; }
      afficherBt(await os.bluetooth());
    }, 3000);
  });
  chargerBt();

  // ── Réglages : rubriques à gauche ; la page reprend le contenu du panneau correspondant ──
  const TITRES = { wifi: 'Wi-Fi et réseau', bluetooth: 'Bluetooth', son: 'Son', batterie: 'Batterie', general: 'Général', applis: 'Applications', meteo: 'Météo', alimentation: 'Éteindre' };
  const maisons = new Map([...document.querySelectorAll('.contenu')].map(c => [c, c.parentNode]));
  function rangerRubrique() {
    const c = $('reglagesContenu').firstElementChild; if (!c) return;
    const maison = maisons.get(c); maison.append(c);
    if (maison.classList.contains('reglages-page')) c.hidden = true;
  }
  function montrerRubrique(nom) {
    if (!TITRES[nom] || !$('contenu-' + nom)) nom = 'wifi';
    rangerRubrique(); rubrique = nom;
    const c = $('contenu-' + nom); c.hidden = false; $('reglagesContenu').append(c);
    $('reglagesTitre').textContent = TITRES[nom];
    document.querySelectorAll('[data-rubrique]').forEach(b => b.classList.toggle('is-active', b.dataset.rubrique === nom));
    if (nom === 'wifi') chargerReseau();
    if (nom === 'bluetooth') chargerBt();
    if (nom === 'son') chargerSon();
    if (nom === 'batterie') batterie();
    if (nom === 'meteo') meteo();
    if (nom === 'alimentation') { $('alimEtat').textContent = 'Appuie deux fois pour confirmer.'; document.querySelectorAll('.alim button').forEach(b => b.classList.remove('is-confirm')); }
  }

  // ── Batterie ──
  async function batterie() {
    const r = await os.batterie(), b = $('batterie');
    if (!r.ok || !r.present) { b.hidden = true; $('rubriqueBat').hidden = true; return; }
    $('rubriqueBat').hidden = false; $('batNiveau').textContent = r.niveau + ' %';
    $('batEtat').textContent = r.plein ? 'Pleine' : r.enCharge ? 'En charge' : r.secteur ? 'Branchée sur secteur' : 'Sur batterie';
    b.hidden = false; $('batVal').textContent = r.niveau + ' %';
    b.style.setProperty('--niv', Math.max(4, r.niveau) + '%');
    b.classList.toggle('charge', r.enCharge || r.secteur);
    b.classList.toggle('faible', r.niveau <= 15 && !r.secteur);
    b.title = r.plein ? 'Batterie pleine' : r.enCharge ? 'En charge' : r.secteur ? 'Sur secteur' : 'Sur batterie';
  }
  // Toutes les 5 s : le branchement du chargeur se voit presque tout de suite (lecture de /sys, sans coût).
  batterie(); setInterval(batterie, 5000);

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
