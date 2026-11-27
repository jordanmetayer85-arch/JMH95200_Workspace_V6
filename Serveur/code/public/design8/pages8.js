// JMH 8 · Mise en page des rubriques « Importer » (tuiles) et « VPN » (grand interrupteur).
// Les éléments existants (formulaires, boutons, zones de dépôt) sont déplacés, jamais recréés :
// leurs actions restent celles de tools.js, design74.js et audit72.js.
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const ICONES = {
    music: '<path d="M9 18V6l10-2v12"/><circle cx="6" cy="18" r="3"/><circle cx="16" cy="16" r="3"/>',
    film: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 9h18M8 5v4M16 5v4"/>',
    youtube: '<rect x="3" y="5" width="18" height="14" rx="4"/><path d="M10 9.5v5l4.5-2.5z"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    shield: '<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/>',
    check: '<path d="M8.5 12l2.5 2.5 4.5-5"/>'
  };
  const svg = (nom, extra = '') => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONES[nom]}${extra}</svg>`;

  /* ---------------- Importer : quatre tuiles, un panneau détaillé, l'espace du NAS ---------------- */
  function importer() {
    const page = document.getElementById('downloadsPage');
    if (!page || page.dataset.d8Pages) return Boolean(page?.dataset.d8Pages);
    const musique = $('.d74-import-local', page), youtube = $('.d74-youtube', page), film = $('.d74-film-drop', page), dossier = $('.d74-film-folder', page);
    if (!musique || !youtube || !film || !dossier) return false;
    page.dataset.d8Pages = '1';
    page.classList.add('d8-import');
    const hero = $('.d74-import-hero h1', page); if (hero) hero.textContent = 'Que veux-tu ajouter ?';
    const intro = $('.d74-import-hero p', page); if (intro) intro.textContent = 'Choisis une tuile. Tout arrive sur le NAS, prêt à être lu sur tous tes appareils.';

    const corps = node('div', 'd8-import-layout'), gauche = node('div', 'd8-import-main'), droite = node('aside', 'd8-import-side');
    const tuiles = node('div', 'd8-import-tiles'); tuiles.setAttribute('role', 'tablist'); tuiles.setAttribute('aria-label', 'Type d’ajout');
    const panneau = node('section', 'd8-import-panel'); panneau.setAttribute('role', 'tabpanel');
    const CHOIX = [
      ['music', 'music', 'Des musiques', 'Depuis ce PC, fichiers ou dossier', musique],
      ['film', 'film', 'Un film', 'Jusqu’à 80 Go · pochette trouvée seule', film],
      ['youtube', 'youtube', 'Un lien YouTube', 'Un titre public dans Musique', youtube],
      ['folder', 'folder', 'Le dossier surveillé', 'Copie, c’est rangé au Cinéma', dossier]
    ];
    const boutons = [];
    for (const [id, icone, titre, texte, contenu] of CHOIX) {
      const b = node('button', 'd8-import-tile d8-tile-' + id); b.type = 'button'; b.setAttribute('role', 'tab'); b.dataset.choix = id;
      b.innerHTML = `<span class="d8-import-tile-icon">${svg(icone)}</span><span class="d8-import-tile-copy"><strong></strong><small></small></span>`;
      b.querySelector('strong').textContent = titre; b.querySelector('small').textContent = texte;
      contenu.classList.add('d8-import-content'); contenu.dataset.choix = id; panneau.append(contenu);
      b.addEventListener('click', () => choisir(id, true));
      tuiles.append(b); boutons.push(b);
    }
    tuiles.addEventListener('keydown', event => {
      const i = boutons.indexOf(document.activeElement); if (i < 0) return;
      const pas = { ArrowRight: 1, ArrowDown: 2, ArrowLeft: -1, ArrowUp: -2 }[event.key]; if (!pas) return;
      event.preventDefault(); const cible = boutons[(i + pas + boutons.length) % boutons.length]; cible.focus(); choisir(cible.dataset.choix);
    });
    function choisir(id, defiler = false) {
      for (const b of boutons) { const actif = b.dataset.choix === id; b.classList.toggle('is-active', actif); b.setAttribute('aria-selected', String(actif)); b.tabIndex = actif ? 0 : -1; }
      for (const c of panneau.children) c.hidden = c.dataset.choix !== id;
      if (defiler && panneau.getBoundingClientRect().top > innerHeight - 160) panneau.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    gauche.append(tuiles, panneau);

    // Colonne de droite : jauge de l'espace du NAS et envois en cours.
    const espace = node('section', 'd8-import-space');
    espace.innerHTML = '<div class="d8-ring" role="img"><div class="d8-ring-inner"><strong>—</strong><small>utilisé</small></div></div><h3>Espace du NAS</h3><p class="muted-text"></p>';
    const envois = node('section', 'd8-import-queue'); envois.append(node('h3', '', 'Envois en cours'));
    const file = $('.d74-queue', film), vide = node('p', 'muted-text d8-import-empty', 'Aucun envoi en cours.');
    if (file) envois.append(file); envois.append(vide);
    droite.append(espace, envois);
    corps.append(gauche, droite);
    for (const s of page.querySelectorAll('.d74-import-section')) s.classList.add('d8-import-old');
    page.append(corps);

    const source = $('.d74-space', film);
    const majEspace = () => {
      const barre = $('.d74-space-bar span', source || page), texte = $('p', source || page)?.textContent || '';
      const pourcent = Math.round(parseFloat(barre?.style.width) || parseFloat((texte.match(/(\d+(?:[.,]\d+)?)\s*%/) || [])[1]?.replace(',', '.')) || 0);
      espace.querySelector('.d8-ring').style.setProperty('--p', pourcent);
      espace.querySelector('.d8-ring').setAttribute('aria-label', pourcent + ' % de l’espace du NAS utilisé');
      espace.querySelector('strong').textContent = pourcent ? pourcent + ' %' : '—';
      const libre = (texte.match(/:\s*([\d\s.,]+\s*[KMGT]o)/i) || [])[1];
      espace.querySelector('p').textContent = libre ? libre.trim() + ' libres pour tes films et tes musiques' : texte;
      espace.classList.toggle('is-low', Boolean(source?.classList.contains('is-low') || source?.classList.contains('is-blocked')));
      vide.hidden = Boolean(file && file.children.length);
    };
    if (source) source.hidden = true;
    majEspace();
    // Surveille seulement la source (barre d'espace d'origine) et la file d'envoi : la jauge n'en fait pas partie, pas de boucle.
    const obs = new MutationObserver(majEspace);
    if (source) obs.observe(source, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['style', 'class'] });
    if (file) obs.observe(file, { childList: true });
    choisir('music');
    return true;
  }

  /* ---------------- VPN : bouclier, grand interrupteur, trois indicateurs ---------------- */
  function vpn() {
    const page = document.getElementById('vpnPage');
    const panneau = page && $('.studio-vpn-orb', page)?.closest('.panel');
    if (!panneau) return false;
    if (panneau.dataset.d8Pages) return true;
    panneau.dataset.d8Pages = '1';
    page.classList.add('d8-vpn');
    panneau.classList.add('d8-vpn-main');
    const activer = $('#vpnEnable', panneau), desactiver = $('#vpnDisable', panneau);
    if (!activer || !desactiver) return false;

    const tete = node('div', 'd8-vpn-head');
    const bouclier = node('div', 'd8-vpn-shield'); bouclier.innerHTML = svg('shield', ICONES.check);
    const titre = node('h2', 'd8-vpn-title', 'VPN');
    const sous = node('p', 'd8-vpn-sub');
    const interrupteur = node('button', 'd8-vpn-switch'); interrupteur.type = 'button'; interrupteur.setAttribute('role', 'switch');
    interrupteur.innerHTML = '<span class="d8-switch-track" aria-hidden="true"><span class="d8-switch-knob"></span></span><span class="d8-switch-label">Sur ce PC</span>';
    tete.append(node('span', 'eyebrow', 'PROTON · WIREGUARD'), bouclier, titre, sous, interrupteur);
    panneau.prepend(tete);
    for (const n of [$('.studio-vpn-orb', panneau), $(':scope > .eyebrow', panneau), $(':scope > h3', panneau), $('.studio-vpn-caption', panneau), $('#vpnState', panneau), $('#vpnLocalBadge', panneau)]) if (n) n.classList.add('d8-vpn-old');
    activer.classList.add('d8-vpn-old'); desactiver.classList.add('d8-vpn-old');

    // Outils secondaires regroupés sous les indicateurs.
    const outils = node('div', 'd8-vpn-tools');
    for (const id of ['#vpnVerify', '#vpnRefresh', '#vpnSecurity', '#vpnCredentials']) { const b = $(id, panneau); if (b) outils.append(b); }
    const resume = $('#a72VpnSummary', panneau);
    (resume || tete).after(outils);

    interrupteur.addEventListener('click', () => {
      if (interrupteur.getAttribute('aria-busy') === 'true') return;
      const cible = interrupteur.getAttribute('aria-checked') === 'true' ? desactiver : activer;
      if (cible.disabled) return;
      interrupteur.setAttribute('aria-busy', 'true');
      cible.click();
      setTimeout(() => interrupteur.removeAttribute('aria-busy'), 2500);
    });

    const maj = () => {
      const actif = !desactiver.disabled && (activer.disabled || /activ|par le vpn/i.test($('#vpnLocalBadge', panneau)?.textContent || '') && !/désactivé/i.test($('#vpnLocalBadge', panneau)?.textContent || ''));
      const indisponible = activer.disabled && desactiver.disabled;
      const tunnel = $('.a72-vpn-cell strong', panneau)?.textContent.trim() || '';
      const lieu = /connecté/i.test(tunnel) ? tunnel.split('·').pop().trim() : '';
      interrupteur.setAttribute('aria-checked', String(actif));
      interrupteur.disabled = indisponible;
      interrupteur.removeAttribute('aria-busy');
      panneau.dataset.vpn = indisponible ? 'indisponible' : actif ? 'actif' : 'inactif';
      titre.textContent = indisponible ? 'VPN indisponible' : actif ? 'VPN activé' : 'VPN désactivé';
      sous.textContent = indisponible ? (tunnel || 'Le tunnel du NAS ne répond pas.')
        : actif ? (lieu ? `Ce PC passe par le tunnel du NAS · sortie à ${lieu}` : 'Ce PC passe par le tunnel du NAS.')
        : (lieu ? `Le tunnel du NAS est prêt · sortie à ${lieu}` : 'Ce PC utilise sa connexion habituelle.');
    };
    maj();
    // Surveille seulement les boutons d'origine, le badge et les indicateurs : l'en-tête que l'on met à jour n'en fait pas partie.
    const obs = new MutationObserver(maj);
    for (const n of [activer, desactiver]) obs.observe(n, { attributes: true, attributeFilter: ['disabled'] });
    for (const n of [$('#vpnLocalBadge', panneau), $('#a72VpnSummary', panneau)]) if (n) obs.observe(n, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['data-state'] });
    return true;
  }

  const essayer = () => { const a = importer(), b = vpn(); return a && b; };
  if (!essayer()) {
    const suivi = new MutationObserver(() => { if (essayer()) suivi.disconnect(); });
    const demarrer = () => { if (!essayer()) suivi.observe(document.body, { childList: true, subtree: true }); };
    if (document.body) demarrer(); else document.addEventListener('DOMContentLoaded', demarrer, { once: true });
  }
})();
