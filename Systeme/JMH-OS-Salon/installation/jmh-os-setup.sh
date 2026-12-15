#!/bin/sh
# JMH OS Salon — transforme un Debian 13 minimal en boîtier qui démarre directement sur JMH.
# Lancé par l'installateur (preseed), en root, dans le système installé. Rejouable sans risque.
set -eu

SOURCE="${JMH_OS_SOURCE:?adresse des fichiers d'installation manquante}"
# Empreinte du paquet JMH, figée par outils/fabriquer-paquet.js au moment de la fabrication :
# un paquet ou un fichier .sha256 modifié sur le serveur d'installation est refusé.
PAQUET_SHA256=""
# Moteur : Electron de castLabs (ECS), identique à Electron avec en plus le module Widevine (Netflix, Spotify…).
# L'empreinte de l'archive est figée ici : un fichier modifié sur le serveur est refusé.
ELECTRON_VERSION="44.10.1+wvcus"
ELECTRON_ZIP="electron-v${ELECTRON_VERSION}-linux-x64.zip"
ELECTRON_URL="https://github.com/castlabs/electron-releases/releases/download/v44.10.1%2Bwvcus/electron-v44.10.1%2Bwvcus-linux-x64.zip"
ELECTRON_SHA256="ee726ff1e8db21a1975b827063cb9d1f6fd024122d6ae07da4661451a00daa93"
DEST=/opt/jmh
log() { echo "[JMH OS] $*"; }

log "1/7 Compte du salon"
id jmh >/dev/null 2>&1 || useradd --create-home --shell /usr/sbin/nologin --comment "JMH Salon" jmh
for g in video audio render input; do getent group "$g" >/dev/null && usermod -aG "$g" jmh; done
passwd -l jmh >/dev/null

log "2/7 Paquet JMH (application et réglages du système)"
tmp=$(mktemp -d)
curl -fsSL "$SOURCE/jmh-os-paquet.tar.gz" -o "$tmp/paquet.tar.gz"
curl -fsSL "$SOURCE/jmh-os-paquet.sha256" -o "$tmp/paquet.sha256"
( cd "$tmp" && if [ -n "$PAQUET_SHA256" ]; then
    echo "$PAQUET_SHA256  paquet.tar.gz" | sha256sum -c -
  else
    echo "$(cat paquet.sha256)  paquet.tar.gz" | sha256sum -c -
  fi )
rm -rf "$DEST/client" "$DEST/systeme"; mkdir -p "$DEST"
tar -xzf "$tmp/paquet.tar.gz" -C "$DEST"
cp "$tmp/paquet.sha256" "$DEST/paquet.sha256"

log "3/7 Moteur Electron ${ELECTRON_VERSION} (castLabs, empreinte vérifiée)"
if [ ! -x "$DEST/electron/electron" ] || [ "$(cat "$DEST/electron/.jmh-moteur" 2>/dev/null)" != "$ELECTRON_VERSION" ]; then
  curl -fsSL "$ELECTRON_URL" -o "$tmp/$ELECTRON_ZIP"
  echo "$ELECTRON_SHA256  $tmp/$ELECTRON_ZIP" | sha256sum -c -
  rm -rf "$DEST/electron"; mkdir -p "$DEST/electron"
  unzip -q "$tmp/$ELECTRON_ZIP" -d "$DEST/electron"
  echo "$ELECTRON_VERSION" > "$DEST/electron/.jmh-moteur"
fi
chown root:root "$DEST/electron/chrome-sandbox"; chmod 4755 "$DEST/electron/chrome-sandbox"
install -m 0755 "$DEST/systeme/jmh-session" "$DEST/jmh-session"
install -m 0755 "$DEST/systeme/jmh-cage" "$DEST/jmh-cage"
install -m 0755 "$DEST/systeme/jmh-diagnostic" "$DEST/jmh-diagnostic"
install -m 0755 "$DEST/systeme/jmh-maj-test" "$DEST/jmh-maj-test"

log "4/7 Démarrage direct sur JMH (session Cage sur l'écran 1)"
install -m 0644 "$DEST/systeme/jmh-salon.service" /etc/systemd/system/jmh-salon.service
systemctl disable getty@tty1.service >/dev/null 2>&1 || true
systemctl enable jmh-salon.service
systemctl set-default graphical.target
# Installations de test : rapport de démarrage et mise à jour depuis le serveur d'installation du PC.
# « rm /etc/jmh-os-diagnostic » coupe les deux.
# Installation depuis la clé USB (source file://) : aucun PC à prévenir, ces deux services restent coupés.
case "$SOURCE" in
  file://*) rm -f /etc/jmh-os-diagnostic ;;
  *) echo "$SOURCE" > /etc/jmh-os-diagnostic
     for s in jmh-diagnostic jmh-maj-test; do
       install -m 0644 "$DEST/systeme/$s.service" "/etc/systemd/system/$s.service"
       systemctl enable "$s.service"
     done ;;
esac
systemctl daemon-reload 2>/dev/null || true

log "Bureau : trousseau de clés, Wi-Fi, son et extinction"
apt-get install -y --no-install-recommends gnome-keyring libsecret-1-0 dbus-user-session polkitd >/dev/null || log "(paquets du bureau non installés : réseau ?)"
# Bluetooth : enceintes et casques (le son passe par PipeWire). Le groupe « bluetooth » donne accès à BlueZ.
apt-get install -y --no-install-recommends bluez libspa-0.2-bluetooth rfkill >/dev/null || log "(Bluetooth non installé : réseau ?)"
getent group bluetooth >/dev/null && usermod -aG bluetooth jmh
rfkill unblock bluetooth 2>/dev/null || true
systemctl enable bluetooth.service >/dev/null 2>&1 || true
# Pavé tactile : Cage ne le règle pas (toucher pour cliquer coupé). Un petit module, compilé ici, s'en charge.
if [ ! -f "$DEST/jmh-pave-tactile.so" ] || ! cmp -s "$DEST/systeme/pave-tactile.c" "$DEST/pave-tactile.c"; then
  apt-get install -y --no-install-recommends gcc libc6-dev libinput-dev >/dev/null 2>&1 || log "(outils de compilation non installés : réseau ?)"
  if gcc -shared -fPIC -O2 -Wl,-z,lazy -o "$DEST/jmh-pave-tactile.so" "$DEST/systeme/pave-tactile.c" -ldl; then
    cp "$DEST/systeme/pave-tactile.c" "$DEST/pave-tactile.c"; log "Pavé tactile : toucher pour cliquer et défilement à deux doigts"
  else rm -f "$DEST/jmh-pave-tactile.so"; log "(pavé tactile : module non compilé)"; fi
fi
# Clé du trousseau : aléatoire, propre à cette machine, chiffrée par systemd (puce TPM si présente).
install -d -m 0700 /etc/jmh-os
if [ ! -s /etc/jmh-os/trousseau.cred ] && [ ! -s /etc/jmh-os/trousseau.cle ]; then
  umask 077; head -c 48 /dev/urandom | base64 -w0 > /etc/jmh-os/trousseau.tmp
  if systemd-creds encrypt --name=jmh-trousseau /etc/jmh-os/trousseau.tmp /etc/jmh-os/trousseau.cred; then rm -f /etc/jmh-os/trousseau.tmp
  else mv /etc/jmh-os/trousseau.tmp /etc/jmh-os/trousseau.cle; fi
  umask 022
fi
mkdir -p /etc/systemd/system/jmh-salon.service.d
if [ -s /etc/jmh-os/trousseau.cred ]; then
  printf '[Service]
LoadCredentialEncrypted=jmh-trousseau:/etc/jmh-os/trousseau.cred
' > /etc/systemd/system/jmh-salon.service.d/trousseau.conf
else
  printf '[Service]
LoadCredential=jmh-trousseau:/etc/jmh-os/trousseau.cle
' > /etc/systemd/system/jmh-salon.service.d/trousseau.conf
fi
# Le compte du salon peut gérer le Wi-Fi, éteindre et redémarrer (sans mot de passe).
install -d /etc/polkit-1/rules.d
install -m 0644 "$DEST/systeme/50-jmh-salon.rules" /etc/polkit-1/rules.d/50-jmh-salon.rules
systemctl daemon-reload 2>/dev/null || true

log "Clavier français (AZERTY)"
# En installation automatique, Debian retient parfois « us » : JMH OS Salon impose le clavier français.
if [ -f /etc/default/keyboard ]; then
  sed -i 's/^XKBLAYOUT=.*/XKBLAYOUT="fr"/; s/^XKBVARIANT=.*/XKBVARIANT="latin9"/' /etc/default/keyboard
else
  printf 'XKBMODEL="pc105"\nXKBLAYOUT="fr"\nXKBVARIANT="latin9"\nXKBOPTIONS=""\nBACKSPACE="guess"\n' > /etc/default/keyboard
fi
setupcon --save >/dev/null 2>&1 || true

log "Son sans grésillement (PipeWire)"
for d in pipewire.conf.d pipewire-pulse.conf.d; do
  mkdir -p "/etc/pipewire/$d"
  install -m 0644 "$DEST/systeme/pipewire/$d/jmh-salon.conf" "/etc/pipewire/$d/jmh-salon.conf"
done
if systemd-detect-virt --quiet --vm 2>/dev/null; then
  mkdir -p /etc/wireplumber/wireplumber.conf.d
  install -m 0644 "$DEST/systeme/wireplumber-vm.conf" /etc/wireplumber/wireplumber.conf.d/jmh-salon-vm.conf
fi

log "5/7 Écran de démarrage JMH"
mkdir -p /usr/share/plymouth/themes/jmh
cp "$DEST/systeme/plymouth/"* /usr/share/plymouth/themes/jmh/
plymouth-set-default-theme -R jmh

log "6/7 Démarrage silencieux"
sed -i 's/^GRUB_TIMEOUT=.*/GRUB_TIMEOUT=0/' /etc/default/grub
grep -q '^GRUB_TIMEOUT_STYLE=' /etc/default/grub && sed -i 's/^GRUB_TIMEOUT_STYLE=.*/GRUB_TIMEOUT_STYLE=hidden/' /etc/default/grub || echo 'GRUB_TIMEOUT_STYLE=hidden' >> /etc/default/grub
sed -i 's/^GRUB_CMDLINE_LINUX_DEFAULT=.*/GRUB_CMDLINE_LINUX_DEFAULT="quiet splash loglevel=3 rd.udev.log_level=3 vt.global_cursor_default=0"/' /etc/default/grub
sed -i 's/^GRUB_DISTRIBUTOR=.*/GRUB_DISTRIBUTOR="JMH OS Salon"/' /etc/default/grub
# Autres systèmes sur la machine (Windows, Ubuntu…) : menu de choix pendant 5 secondes, JMH OS par défaut.
# Seul sur la machine : pas de menu.
apt-get install -y --no-install-recommends os-prober >/dev/null 2>&1 || true
mkdir -p /etc/default/grub.d
if command -v os-prober >/dev/null && [ -n "$(os-prober 2>/dev/null)" ]; then
  printf '# JMH OS Salon : menu de démarrage (autres systèmes trouvés)\nGRUB_TIMEOUT=5\nGRUB_TIMEOUT_STYLE=menu\nGRUB_DISABLE_OS_PROBER=false\n' > /etc/default/grub.d/jmh-menu.cfg
  log "Menu de démarrage : $(os-prober 2>/dev/null | cut -d: -f2 | tr '\n' ',' | sed 's/,$//')"
else
  rm -f /etc/default/grub.d/jmh-menu.cfg
fi
update-grub

log "7/7 Mises à jour de sécurité automatiques"
printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' > /etc/apt/apt.conf.d/20auto-upgrades
install -m 0644 "$DEST/systeme/os-release-jmh" /etc/jmh-os-release
echo "jmh-salon" > /etc/hostname

rm -rf "$tmp"
log "Terminé. Au prochain démarrage, la machine ouvre directement JMH."
