# Téléchargements torrents sur le NAS (moteur dans le tunnel VPN)

Ce guide explique l'installation du moteur de téléchargement **qBittorrent
dans l'application VPN du NAS**, pour que chaque téléchargement sorte
uniquement par le tunnel VPN. Aucune adresse, aucun mot de passe : tout se
règle dans l'application JMH (page Téléchargements → Réglages du moteur) et
dans l'application VPN du NAS.

## Vue d'ensemble

Deux barrières indépendantes protègent l'anonymat :

1. **Réseau** : qBittorrent n'a **aucun réseau à lui** (`network_mode:
   "service:vpn"`). Il vit dans le même espace réseau que le tunnel WireGuard
   de l'application VPN, et le pare-feu du conteneur VPN (Gluetun,
   `FIREWALL=on` par défaut) bloque toute sortie hors du tunnel. **Si le
   tunnel tombe, plus rien ne sort** — c'est la barrière principale.
2. **Application** : le serveur JMH refuse d'ajouter un téléchargement tant
   que le tunnel ne répond pas ou que l'adresse publique vue du tunnel est
   inconnue. Pendant un téléchargement, la surveillance revérifie le tunnel
   toutes les 15 secondes : s'il tombe, les torrents de JMH sont mis en pause
   et repris à son retour.

## 1. Ajouter le service qBittorrent à l'application VPN

Dans la composition de l'application VPN du NAS (application `vpn-proton`,
type Gluetun), ajouter un service **frère du service `vpn`** :

```yaml
services:
  torrent:
    image: lscr.io/linuxserver/qbittorrent:latest
    container_name: ix-vpn-proton-torrent
    network_mode: "service:vpn"          # aucun réseau à lui : tout passe par le tunnel
    environment:
      PUID: "3000"                       # l'utilisateur du NAS qui possède le stockage
      PGID: "3000"
      TZ: "Europe/Paris"
      WEBUI_PORT: "8080"
    volumes:
      - /mnt/<pool>/<service>/runtime/torrent-config:/config
      - /mnt/<pool>/jmh:/storage         # même dossier que l'application JMH
    depends_on:
      - vpn
    mem_limit: 1g
    restart: unless-stopped
```

Publier le port de l'interface web **par le service `vpn`** (pas par le
service `torrent`, qui n'a pas de réseau) : dans le service `vpn`, ajouter à
`ports` une entrée du type `192.168.x.x:8080:8080/tcp` limitée à l'adresse
locale du NAS, et ajouter `8080` à la variable `FIREWALL_INPUT_PORTS` du
service `vpn` si elle existe déjà (avec `8888` et `8000`).

## 2. Vérifier la barrière réseau (à faire après installation)

Le test de référence : **couper le tunnel** (arrêter la connexion VPN depuis
l'application) et **constater que qBittorrent n'a plus aucune connexion**.
Dans l'interface de qBittorrent ouverte depuis le réseau local : les pairs
tombent à zéro et aucun transfert ne démarre. Le remonter ensuite.

Vérification complémentaire, depuis le conteneur VPN :

```sh
# doit échouer (aucune sortie hors tunnel) quand le VPN est arrêté :
docker exec <conteneur vpn> sh -c "wget -qO- https://ipecho.net/plain || echo BLOQUÉ"
```

Le message `BLOQUÉ` (ou une erreur de résolution) confirme le kill-switch.

## 3. Le même chemin de stockage des deux côtés

Le conteneur JMH et le conteneur qBittorrent doivent monter **le même dossier
de stockage sur le même chemin interne** (par exemple `/storage` des deux
côtés). Le classement automatique déplace les fichiers de
`/storage/Téléchargements en cours` vers leurs dossiers finaux ; si les
chemins diffèrent, le rangement refuse le torrent « par sécurité » et il
reste en place sans explication visible.

## 4. Réglages de qBittorrent (une fois)

Dans l'interface web locale de qBittorrent :

- **Compte** : changer l'identifiant/mot de passe administrateur
  (Outils → Options → Interface Web). Saisir ces identifiants dans
  l'application JMH (page Téléchargements → Réglages du moteur) : c'est JMH
  qui pilote le moteur ensuite.
- **Catégorie `jmh`** : chaque torrent ajouté par JMH porte cette catégorie ;
  ne pas la supprimer.
- **Partage** : limiter le ratio (par exemple 1,0) puis arrêt — rester
  courtois envers le réseau BitTorrent sans saturer la ligne.
- **Emplacement** : dossier de réception par défaut
  `/storage/Téléchargements en cours`.

## 5. Relier JMH au contrôle du tunnel

Le serveur JMH vérifie l'état du tunnel via l'API de contrôle de l'application
VPN. Il lui faut un fichier de liaison dans son dossier de données
(`/data` du conteneur JMH), sous-répertoire `vpn/`, fichier `controller.json`,
avec deux clés déjà présentes dans l'application VPN :

```json
{
  "controlUrl": "http://<adresse-locale-du-nas>:<port-de-contrôle>",
  "controlKey": "<clé de contrôle de l'application VPN>"
}
```

La clé de contrôle est celle que l'application VPN génère pour son API
(`controlKey` de son propre `controller.json`). Propriétaire et droits :
l'utilisateur de JMH, mode 600.

Après ce réglage, la page Téléchargements de JMH affiche
« 🔒 VPN du NAS actif · moteur prêt ». Tant qu'il n'est pas fait, elle affiche
un message renvoyant à ce guide.

## 6. Résumé de vérification

- [ ] Le service torrent démarre et son interface répond depuis le réseau local.
- [ ] Tunnel coupé → plus aucune connexion du moteur (barrière 1).
- [ ] JMH réglé → « moteur prêt » sur la page (barrière 2).
- [ ] Un torrent de test est ajouté depuis JMH, télécharge, et se range
      automatiquement dans Mes fichiers / Musiques / Cinéma.
- [ ] Le VPN coupé pendant un téléchargement met les torrents en pause,
      puis les reprend au retour du tunnel.
