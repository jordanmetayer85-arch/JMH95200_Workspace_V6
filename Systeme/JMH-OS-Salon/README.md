# JMH OS Salon

Un ordinateur qui démarre directement sur JMH, comme un boîtier TV : pas de Windows, pas de bureau, pas d'icônes. On allume, le logo JMH apparaît, puis JMH s'ouvre en plein écran, déjà relié au NAS.

Tout est libre : la base est **Debian 13**, l'affichage plein écran est assuré par **Cage** (un compositeur Wayland fait pour les bornes), et l'application est **le même client JMH que sous Windows**, lancé avec **Electron 44.7.2** pour Linux.

## Ce que fait le système

| Étape | Ce qui se passe |
|---|---|
| Allumage | GRUB est masqué, l'écran de démarrage JMH (logo qui respire) s'affiche |
| Session | Le compte `jmh` (sans mot de passe, sans droits d'administration) ouvre Cage sur l'écran 1 |
| Application | JMH s'ouvre en plein écran. S'il se ferme ou plante, il est relancé en 2 secondes |
| Connexion au NAS | Adresse `https://adresse-du-nas:3443` et empreinte du certificat, enregistrées dans le client JMH à l'installation. Au premier lancement, l'assistant de connexion de JMH s'affiche si besoin |
| Mises à jour | Debian applique tout seul ses mises à jour de sécurité. L'interface JMH vient du NAS : elle est à jour dès que le NAS l'est |
| Maintenance | `Ctrl + Alt + F2` ouvre une console. Le compte `jmhadmin` (mot de passe choisi à l'installation) peut administrer avec `sudo` |

## Organisation des fichiers

```
installation/preseed.cfg       réponses automatiques de l'installateur Debian
installation/jmh-os-setup.sh   transforme le Debian installé en JMH OS Salon
systeme/jmh-salon.service      service qui lance Cage et JMH sur l'écran 1
systeme/jmh-session            commande de lancement de JMH (Wayland)
systeme/plymouth/              écran de démarrage JMH
systeme/os-release-jmh         nom et version du système
outils/fabriquer-paquet.js     prépare le dossier dist/ (client JMH + réglages)
outils/serveur-installation.js sert dist/ pendant une installation de test
outils/preparer-cle.js        prépare une clé USB Ventoy (installation sans le PC)
```

## Installer avec une clé USB Ventoy (sans le PC)

1. Sur ce PC : `node outils/fabriquer-paquet.js` puis `node outils/preparer-cle.js G: <image debian-13.x-amd64-netinst.iso>` (G: = la clé Ventoy). Rien n'est effacé sur la clé.
2. Brancher la clé (et un câble réseau si possible) sur la machine, démarrer sur la clé (touche F12 sur un Dell).
3. Dans le menu Ventoy, choisir « JMH OS Salon … : installation », puis **Install** dans le menu Debian. Langue et clavier AZERTY sont réglés d'office (problème connu : le clavier reste en QWERTY au tout début de l'installation, et le Wi-Fi WPA3 de certaines box est refusé ; dans ce cas, brancher un câble réseau).
4. L'installateur demande : le réseau Wi-Fi et sa clé (sans câble), le mot de passe de `jmhadmin`, le **disque** à utiliser (il sera effacé : ni la clé, ni un disque à garder). Un SSD externe convient : il démarre aussi avec F12.
5. Internet est nécessaire pendant l'installation (paquets Debian et moteur Electron).

## Installer (test dans VMware ou sur un PC)

1. Sur ce PC : `node outils/fabriquer-paquet.js` puis `node outils/serveur-installation.js`. Le serveur affiche l'adresse à utiliser.
2. Démarrer la machine (ou la machine virtuelle) sur l'image officielle **Debian 13 netinst** (amd64).
3. Au menu de démarrage : **Advanced options › Automated install**, puis saisir l'adresse affichée, par exemple
   `http://192.168.1.50:8095/preseed.cfg`.
4. L'installateur pose deux questions : le **disque** à utiliser (il sera effacé) et le **mot de passe** du compte d'administration `jmhadmin`. Tout le reste est automatique.
5. Au redémarrage, la machine ouvre JMH.

Aucun mot de passe n'est écrit dans ces fichiers. Le mot de passe de ton compte JMH se tape dans JMH, comme sur Windows.

## Limites de la version 0.5

- Les outils propres à Windows ne fonctionnent pas : réglage du son par Windows, dictée Windows, proxy VPN « mode Windows », page Ordinateur. Le reste de JMH fonctionne : films, musique, photos, fichiers, VPN « mode JMH ».
- Le client JMH désactive l'accélération graphique (choix fait pour Windows). À réactiver sous Linux si la lecture des films 4K manque de fluidité.
- Le clavier est en QWERTY au tout début d'une installation par clé Ventoy, et le Wi-Fi WPA3 de certaines box est refusé pendant l'installation (un câble réseau évite les deux).
- Pour une clé USB « qui s'installe toute seule » sans serveur sur le PC, une image ISO personnalisée sera fabriquée ensuite (par exemple avec GitHub Actions).

## Depuis la version 0.3

- Bureau sous Cage : plusieurs fenêtres possibles (JMH, navigateur), rendu par XWayland.
- Son par PipeWire, Bluetooth (casques et enceintes), Wi-Fi géré par le compte du salon, pavé tactile du portable.
- Widevine inclus dans le moteur (Electron castLabs) : Netflix, Spotify et les services qui l'exigent fonctionnent.
- Bouton « Éteindre » dans JMH : le compte du salon peut éteindre et redémarrer sans mot de passe.
- Trousseau de clés déverrouillé au démarrage (TPM si la machine en a un) : les identifiants retenus par JMH restent chiffrés.
- Installation par clé USB Ventoy, sans le PC.
