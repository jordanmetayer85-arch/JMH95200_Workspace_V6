// JMH 8 · Fiche d'un film : affiche l'affiche du film en tête de la fiche (cinema.js ne pose qu'un dégradé).
(() => {
  'use strict';
  const dialog = document.getElementById('cinemaDetailsDialog');
  const art = document.getElementById('cinemaDetailsArt');
  const link = document.getElementById('cinemaDetailDownload');
  if (!dialog || !art || !link) return;
  function apply() {
    if (!dialog.open) return;
    const id = /\/movies\/([\w-]+)\//.exec(link.getAttribute('href') || '')?.[1];
    if (!id) { art.style.removeProperty('--d8-poster'); art.classList.remove('d8-has-poster'); return; }
    const url = `/api/cinema/movies/${encodeURIComponent(id)}/cover`;
    // L'affiche n'existe pas toujours : on vérifie qu'elle se charge avant de l'utiliser.
    const probe = new Image();
    probe.onload = () => { art.style.setProperty('--d8-poster', `url("${url}")`); art.classList.add('d8-has-poster'); };
    probe.onerror = () => { art.style.removeProperty('--d8-poster'); art.classList.remove('d8-has-poster'); };
    probe.src = url;
  }
  new MutationObserver(apply).observe(dialog, { attributes: true, attributeFilter: ['open'] });
  new MutationObserver(apply).observe(link, { attributes: true, attributeFilter: ['href'] });
})();
