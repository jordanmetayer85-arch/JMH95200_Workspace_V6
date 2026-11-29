// JMH 8 · Paramètres > Apparence : choix du design (Nuit Cinéma ou Salon TV), appliqué immédiatement.
(() => {
  'use strict';
  const APERCUS = {
    nuit: '<span class="d8-pv-top"><i></i><i></i><i></i></span><span class="d8-pv-hero"><b></b><b></b></span><span class="d8-pv-row"><i></i><i></i><i></i><i></i><i></i></span>',
    salon: '<span class="d8-pv-rail"><i></i><i></i><i></i><i></i></span><span class="d8-pv-main"><span class="d8-pv-hero"><b></b><b></b></span><span class="d8-pv-row"><i></i><i></i><i></i><i></i></span></span>',
    halo: '<span class="d8-pv-rail"><i></i><i></i><i></i><i></i></span><span class="d8-pv-main"><span class="d8-pv-hero"><b></b><b></b></span><span class="d8-pv-row"><i></i><i></i><i></i></span></span>'
  };
  let picker = null;

  function refresh() {
    if (!picker) return;
    const actif = window.JMHDesign.get();
    for (const choix of picker.querySelectorAll('[data-design-choice]')) {
      const coche = choix.dataset.designChoice === actif;
      choix.setAttribute('aria-checked', String(coche));
      choix.tabIndex = coche ? 0 : -1;
    }
  }

  function build() {
    const page = document.getElementById('appearancePage');
    if (!page || !window.JMHDesign) return;
    if (picker && page.contains(picker)) return;
    picker = document.createElement('section');
    picker.className = 'd8-design-picker';
    picker.innerHTML = '<h2 id="d8DesignTitle">Apparence</h2><p class="muted-text">Choisis le design de JMH. Le changement est immédiat et propre à cet appareil.</p><div class="d8-design-options" role="radiogroup" aria-labelledby="d8DesignTitle"></div><p class="d8-design-status" role="status" aria-live="polite"></p>';
    const options = picker.querySelector('.d8-design-options');
    for (const design of window.JMHDesign.list()) {
      const bouton = document.createElement('button');
      bouton.type = 'button'; bouton.className = 'd8-design-option';
      bouton.dataset.designChoice = design.id; bouton.setAttribute('role', 'radio');
      bouton.innerHTML = `<span class="d8-pv d8-pv-${design.id}" aria-hidden="true">${APERCUS[design.id]}</span><strong></strong><small></small>`;
      bouton.querySelector('strong').textContent = design.name;
      bouton.querySelector('small').textContent = design.hint;
      bouton.addEventListener('click', () => choose(design));
      options.append(bouton);
    }
    options.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      const liste = window.JMHDesign.list(), index = liste.findIndex(d => d.id === window.JMHDesign.get());
      const suivant = liste[(index + (['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : liste.length - 1)) % liste.length];
      choose(suivant);
      options.querySelector(`[data-design-choice="${suivant.id}"]`).focus();
    });
    page.prepend(picker);
    refresh();
  }
  function choose(design) {
    window.JMHDesign.set(design.id);
    picker.querySelector('.d8-design-status').textContent = `Design « ${design.name} » activé.`;
  }

  window.addEventListener('jmh:design', refresh);
  document.addEventListener('DOMContentLoaded', build);
  // La page Apparence est déplacée dans les Paramètres après la connexion : on la complète à ce moment-là.
  new MutationObserver(build).observe(document.documentElement, { childList: true, subtree: true });
  build();
})();

// JMH 8 · « Mon espace » s'ouvre toujours sur « Mon compte », sauf si un autre onglet vient d'être demandé
// (par exemple « Choisir le design » qui ouvre directement Apparence).
(() => {
  'use strict';
  let dernierOnglet = 0;
  document.addEventListener('click', event => { if (event.target.closest?.('#settingsPage .preference-tab')) dernierOnglet = performance.now(); }, true);
  const suivre = () => {
    const page = document.getElementById('settingsPage');
    if (!page) return false;
    let visible = !page.classList.contains('hidden');
    new MutationObserver(() => {
      const maintenant = !page.classList.contains('hidden');
      if (maintenant && !visible) {
        const ouverture = performance.now();
        setTimeout(() => { if (dernierOnglet < ouverture) window.JMHPreferences?.openTab('account'); }, 150);
      }
      visible = maintenant;
    }).observe(page, { attributes: true, attributeFilter: ['class'] });
    return true;
  };
  if (!suivre()) document.addEventListener('DOMContentLoaded', suivre, { once: true });
})();
