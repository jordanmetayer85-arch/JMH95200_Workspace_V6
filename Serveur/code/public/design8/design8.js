// JMH 8 · Choix du design (Nuit Cinéma / Salon TV) et menu principal.
// Chargé en premier dans <head> pour appliquer le design avant le premier affichage (pas de flash).
(() => {
  'use strict';
  try { localStorage.removeItem('jmh.fond.cache'); } catch {}
  const KEY = 'jmh-design';
  const DESIGNS = {
    nuit: { name: 'Nuit Cinéma', hint: 'Plein écran, immersif, médias d’abord' },
    salon: { name: 'Salon TV', hint: 'Grand écran, contrasté, pensé pour la télécommande' },
    halo: { name: 'Halo', hint: 'Verre dépoli, barre latérale, couleur au choix' }
  };
  // Halo devient le design par défaut. Une seule fois, tout le monde y passe ; ensuite le choix fait dans Paramètres est respecté.
  const read = () => {
    try {
      if (!localStorage.getItem('jmh-design-halo')) { localStorage.setItem('jmh-design-halo', '1'); localStorage.setItem(KEY, 'halo'); }
      const value = localStorage.getItem(KEY); return DESIGNS[value] ? value : 'halo';
    } catch { return 'halo'; }
  };
  const root = document.documentElement;
  root.dataset.design = read();

  // Rubriques affichées directement dans la barre (Nuit Cinéma) ; les autres vont dans « Plus ».
  const PRIMARY = ['homePage', 'cinemaPage', 'musicPage', 'photosPage', 'storagePage', 'atelierPage'];
  const ICONS = { atelierPage: 'M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2z M19 15l1 2 2 1-2 1-1 2-1-2-2-1 2-1z' };
  const phone = window.matchMedia('(max-width: 760px)');
  let toggle = null, panel = null;

  function buildMenu() {
    const nav = document.querySelector('.main-nav');
    if (!nav) return;
    const buttons = [...nav.querySelectorAll(':scope > .nav[data-page], .d8-more-panel > .nav[data-page]')];
    if (!toggle) {
      toggle = document.createElement('button');
      toggle.type = 'button'; toggle.className = 'd8-more-toggle'; toggle.textContent = 'Plus';
      toggle.setAttribute('aria-haspopup', 'true'); toggle.setAttribute('aria-expanded', 'false');
      panel = document.createElement('div');
      panel.className = 'd8-more-panel'; panel.setAttribute('role', 'menu');
      toggle.addEventListener('click', event => { event.stopPropagation(); setOpen(!panel.classList.contains('open')); });
      document.addEventListener('click', event => { if (!panel.contains(event.target)) setOpen(false); });
      document.addEventListener('keydown', event => { if (event.key === 'Escape') setOpen(false); });
      panel.addEventListener('click', event => { if (event.target.closest('.nav')) setOpen(false); });
    }
    // Ordre : principales dans l'ordre voulu, puis le bouton « Plus » et son panneau.
    const primary = phone.matches ? PRIMARY.slice(0, 4) : PRIMARY;
    for (const id of primary) { const button = buttons.find(b => b.dataset.page === id); if (button) { button.classList.remove('d8-more-item'); nav.append(button); } }
    nav.append(toggle);
    for (const button of buttons) if (!primary.includes(button.dataset.page)) { button.classList.add('d8-more-item'); panel.append(button); }
    nav.append(panel);
    // Icône manquante (bouton de l'Atelier ajouté par le code) : nécessaire pour le rail et les onglets.
    for (const button of buttons) {
      // Le bouton « Atelier IA » est créé sans action par l'Atelier (il ne servait qu'à surligner la rubrique) :
      // maintenant qu'il est visible dans le menu, il doit ouvrir l'Atelier.
      if (button.classList.contains('atelier-nav-proxy') && !button.dataset.d8Bound) {
        button.dataset.d8Bound = '1';
        button.addEventListener('click', () => window.navigateWorkspace?.('atelierPage'));
      }
      if (!button.querySelector('svg') && ICONS[button.dataset.page]) button.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[button.dataset.page]}"/></svg>`);
      // Libellé posé en texte brut : on l'enveloppe pour pouvoir le masquer dans le rail.
      for (const node of [...button.childNodes]) if (node.nodeType === 3 && node.textContent.trim()) { const span = document.createElement('span'); span.textContent = node.textContent.trim(); node.replaceWith(span); }
    }
    // En Salon TV et en Halo sur grand écran, toutes les rubriques sont dans le rail ; sur téléphone, « Plus » reste utile.
    if (['salon', 'halo'].includes(root.dataset.design) && !phone.matches) for (const button of [...panel.children]) nav.insertBefore(button, toggle);
    fitMenu(nav);
    const visible = [...panel.children].some(b => !b.hidden && !b.classList.contains('hidden') && !b.classList.contains('studio-retired'));
    toggle.hidden = !visible;
    placePanel();
  }
  // Nuit Cinéma sur ordinateur : l'horloge et la recherche flottent à droite au-dessus de la barre.
  // Le menu leur laisse la place, et les rubriques qui ne tiennent plus passent dans « Plus »
  // (sinon « Plus » se retrouve caché sous l'horloge et ne se clique plus, sur les écrans moyens).
  function fitMenu(nav) {
    const topbar = document.querySelector('.topbar');
    const wide = root.dataset.design === 'nuit' && !phone.matches;
    root.style.setProperty('--d8-topbar-w', wide && topbar ? Math.ceil(topbar.getBoundingClientRect().width) + 16 + 'px' : '0px');
    if (!wide) return;
    toggle.hidden = false;
    for (let guard = 0; guard < PRIMARY.length && nav.scrollWidth > nav.clientWidth + 1; guard++) {
      const last = [...nav.querySelectorAll(':scope > .nav[data-page]')].filter(b => !b.hidden).pop();
      if (!last) break;
      last.classList.add('d8-more-item');
      panel.prepend(last);
    }
  }
  let fitting = false;
  function refit() {
    if (fitting) return;
    fitting = true;
    requestAnimationFrame(() => { fitting = false; buildMenu(); });
  }
  function placePanel() {
    if (!toggle || !panel) return;
    const box = toggle.getBoundingClientRect();
    panel.style.left = Math.max(12, Math.min(box.left, window.innerWidth - 260)) + 'px';
  }
  function setOpen(open) {
    if (!panel) return;
    if (open) placePanel();
    panel.classList.toggle('open', open);
    toggle.setAttribute('aria-expanded', String(open));
  }

  function set(design) {
    if (!DESIGNS[design]) return;
    try { localStorage.setItem(KEY, design); } catch {}
    root.dataset.design = design;
    buildMenu();
    window.dispatchEvent(new CustomEvent('jmh:design', { detail: { design } }));
  }

  window.JMHDesign = { get: () => root.dataset.design, set, list: () => Object.entries(DESIGNS).map(([id, d]) => ({ id, ...d })) };
  window.addEventListener('resize', () => { placePanel(); refit(); });
  phone.addEventListener('change', () => buildMenu());
  document.addEventListener('DOMContentLoaded', () => {
    buildMenu();
    // Le code de l'application réorganise le menu après la connexion : on suit ses changements.
    // Le menu est surveillé seulement pour les changements venus d'ailleurs : pendant sa propre
    // réorganisation, l'observateur est débranché, sinon il se relancerait sans fin et bloquerait les clics.
    const nav = document.querySelector('.main-nav');
    if (!nav) return;
    const options = { childList: true, attributes: true, subtree: true, attributeFilter: ['hidden', 'class'] };
    let pending = false;
    const observer = new MutationObserver(() => {
      if (pending) return;
      pending = true;
      requestAnimationFrame(() => {
        observer.disconnect();
        try { buildMenu(); } finally { observer.takeRecords(); observer.observe(nav, options); pending = false; }
      });
    });
    observer.observe(nav, options);
    // L'horloge et la recherche changent de largeur (heure, connexion) : on recalcule la place du menu.
    const topbar = document.querySelector('.topbar');
    if (topbar && window.ResizeObserver) new ResizeObserver(refit).observe(topbar);
  });
})();
