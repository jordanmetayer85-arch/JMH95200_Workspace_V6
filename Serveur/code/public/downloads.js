'use strict';
// Page Téléchargements : torrents sur le NAS, dans le tunnel VPN du NAS.
// Le serveur refuse tout tant que le VPN ne répond pas ; ici on l'affiche clairement.
(() => {
  const $ = s => document.querySelector(s);
  const fmtGo = octets => octets >= 1024 ** 3 ? (octets / 1024 ** 3).toFixed(2) + ' Go' : Math.round(octets / 1024) + ' Mo';
  const fmtVitesse = o => o > 0 ? fmtGo(o) + '/s' : '';
  const TYPES = { musique: '🎵 Musiques', film: '🎬 Cinéma', application: '📦 Applications', 'à-vérifier': '⚠️ À vérifier avant d\'ouvrir', livre: '📚 Livres', fichier: '📁 Téléchargements' };
  const ÉTATS = { downloading: 'En téléchargement', stalledDL: 'En attente de pairs', uploadDL: 'En téléchargement', pausedDL: 'En pause', stoppedDL: 'En pause', uploading: 'Partage en cours', stalledUP: 'Terminé — partage', pausedUP: 'Terminé', stoppedUP: 'Terminé', queuedDL: 'En file', queuedUP: 'En file', checkingDL: 'Vérification', checkingUP: 'Vérification', moving: 'Déplacement', error: 'Erreur', missingFiles: 'Fichiers absents', metaDL: 'Recherche de pairs' };
  let minuterie = null, dernierÉtat = null;

  function statut(état) {
    const box = $('#downloadsStatut');
    if (!état.configured) { box.className = 'downloads-statut attention'; box.textContent = me?.role === 'admin' ? 'Le moteur de téléchargement n\'est pas encore réglé : remplis « Réglages du moteur » en bas de cette page.' : 'Le moteur de téléchargement n\'est pas encore réglé. Demande à l\'administrateur de régler le moteur en bas de la page Téléchargements.'; return; }
    if (!état.vpn?.ok) { box.className = 'downloads-statut attention'; box.textContent = état.enPauseVpn ? '🔒 VPN coupé : téléchargements en pause. ' + (état.vpn?.erreur || '') : '🔒 ' + (état.vpn?.erreur || 'Le VPN du NAS est absent : téléchargements bloqués.'); return; }
    if (!état.moteur) { box.className = 'downloads-statut attention'; box.textContent = 'Le VPN du NAS est actif, mais le moteur de téléchargement ne répond pas.'; return; }
    box.className = 'downloads-statut ok'; box.textContent = '🔒 VPN du NAS actif · moteur prêt · les téléchargements ne sortent que par le tunnel.';
  }

  function ligneTorrent(t) {
    const ligne = document.createElement('div'); ligne.className = 'torrent-ligne';
    const tête = document.createElement('div'); tête.className = 'torrent-tête';
    const nom = document.createElement('strong'); nom.textContent = t.nom; tête.append(nom);
    const taille = document.createElement('small'); taille.textContent = fmtGo(t.taille); tête.append(taille);
    const barre = document.createElement('progress'); barre.max = 1000; barre.value = Math.round((t.progression || 0) * 1000);
    const info = document.createElement('small'); info.className = 'torrent-info';
    info.textContent = `${ÉTATS[t.état] || t.état} · ${Math.round((t.progression || 0) * 100)} %` + (t.état.includes('DL') ? ` · ${fmtVitesse(t.vitesse)}` : '') + (t.pairs ? ` · ${t.pairs} pair(s)` : '');
    const actions = document.createElement('div'); actions.className = 'torrent-actions';
    const enCours = ['downloading', 'stalledDL', 'uploadDL', 'queuedDL', 'metaDL'].includes(t.état);
    const pause = document.createElement('button'); pause.type = 'button'; pause.className = 'secondary'; pause.textContent = enCours ? 'Pause' : 'Reprendre';
    pause.onclick = async () => {
      pause.disabled = true;
      try { await api('/api/torrents/' + (enCours ? 'pause' : 'resume'), { method: 'POST', body: JSON.stringify({ hash: t.hash }) }); }
      catch (e) { toast(e.message); }
      load();
    };
    const ranger = document.createElement('button'); ranger.type = 'button'; ranger.className = 'secondary'; ranger.textContent = 'Ranger maintenant';
    ranger.onclick = async () => { ranger.disabled = true; try { await api('/api/torrents/ranger', { method: 'POST', body: JSON.stringify({ hash: t.hash }) }); toast('Fichiers rangés.'); } catch (e) { toast(e.message); ranger.disabled = false; } load(); };
    const supprimer = document.createElement('button'); supprimer.type = 'button'; supprimer.className = 'secondary'; supprimer.textContent = 'Supprimer';
    supprimer.onclick = async () => {
      if (!confirm('Supprimer ce torrent et ses fichiers du NAS ?')) return;
      supprimer.disabled = true;
      try { await api('/api/torrents/remove', { method: 'POST', body: JSON.stringify({ hash: t.hash, files: true }) }); }
      catch (e) { toast(e.message); supprimer.disabled = false; }
      load();
    };
    actions.append(pause, ranger, supprimer);
    ligne.append(tête, barre, info, actions);
    return ligne;
  }

  function rendreHistorique(rangés) {
    const liste = $('#torrentsHistorique'); liste.replaceChildren();
    if (!rangés?.length) { liste.textContent = 'Aucun torrent rangé pour le moment.'; return; }
    for (const entrée of rangés.slice(0, 20)) {
      const ligne = document.createElement('div'); ligne.className = 'torrent-ligne';
      const titre = document.createElement('strong'); titre.textContent = entrée.nom;
      const détail = document.createElement('small'); détail.className = 'torrent-info';
      détail.textContent = `${new Date(entrée.at).toLocaleString('fr-FR')} · ${entrée.destinations.map(d => TYPES[d.type] || d.type).join(', ') || 'aucun fichier'}`;
      ligne.append(titre, détail); liste.append(ligne);
    }
  }

  async function load() {
    let état;
    try { état = await api('/api/torrents/status'); } catch (e) { $('#downloadsStatut').className = 'downloads-statut attention'; $('#downloadsStatut').textContent = e.message; return; }
    dernierÉtat = état; statut(état);
    // Réglages du moteur : valeurs rechargées ici (me est connu à ce moment),
    // pas au chargement du document où la session n'est pas encore établie.
    if (me?.role === 'admin') api('/api/torrents/settings').then(r => { $('#torrentEngineUrl').value = r.url || ''; $('#torrentEngineUser').value = r.username || ''; }).catch(() => {});
    const liste = $('#torrentsListe'); liste.replaceChildren();
    if (!état.torrents?.length) liste.textContent = 'Aucun téléchargement en cours.';
    for (const t of état.torrents) liste.append(ligneTorrent(t));
    rendreHistorique(état.rangés);
    // On rafraîchit tant qu'au moins un torrent télécharge.
    if (minuterie) { clearInterval(minuterie); minuterie = null; }
    if (état.torrents?.some(t => ['downloading', 'stalledDL', 'uploadDL', 'queuedDL', 'metaDL', 'checkingDL'].includes(t.état))) minuterie = setInterval(load, 3000);
  }

  window.JMHDownloads = {
    load,
    stop: () => { if (minuterie) { clearInterval(minuterie); minuterie = null; } }
  };

  document.addEventListener('DOMContentLoaded', () => {
    $('#torrentMagnetForm').addEventListener('submit', async event => {
      event.preventDefault();
      const bouton = event.target.querySelector('button'); bouton.disabled = true;
      try { await api('/api/torrents/add-magnet', { method: 'POST', body: JSON.stringify({ magnet: $('#torrentMagnet').value.trim() }) }); $('#torrentMagnet').value = ''; toast('Torrent ajouté : téléchargement via le VPN du NAS.'); load(); }
      catch (e) { toast(e.message); }
      bouton.disabled = false;
    });
    $('#torrentFichierForm').addEventListener('submit', async event => {
      event.preventDefault();
      const fichier = $('#torrentFichier').files[0];
      if (!fichier) return toast('Choisis un fichier .torrent.');
      const bouton = event.target.querySelector('button'); bouton.disabled = true;
      const données = new FormData(); données.append('torrent', fichier);
      try { await api('/api/torrents/add-fichier', { method: 'POST', body: données }); $('#torrentFichier').value = ''; toast('Torrent ajouté : téléchargement via le VPN du NAS.'); load(); }
      catch (e) { toast(e.message); }
      bouton.disabled = false;
    });
    // Réglages du moteur (administrateur) : le serveur vérifie lui-même le
    // rôle de l'appelant, donc le formulaire est toujours branché ici.
    $('#torrentReglagesForm')?.addEventListener('submit', async event => {
      event.preventDefault();
      const bouton = event.target.querySelector('button'); bouton.disabled = true;
      try {
        await api('/api/torrents/settings', { method: 'PUT', body: JSON.stringify({ url: $('#torrentEngineUrl').value.trim(), username: $('#torrentEngineUser').value.trim(), password: $('#torrentEnginePass').value }) });
        $('#torrentEnginePass').value = ''; toast('Réglages enregistrés.'); load();
      } catch (e) { toast(e.message); }
      bouton.disabled = false;
    });
  });
})();
