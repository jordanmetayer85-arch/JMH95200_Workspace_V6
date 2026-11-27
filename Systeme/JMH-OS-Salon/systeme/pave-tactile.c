// JMH OS Salon : réglages du pavé tactile pour Cage.
// Cage ne règle pas les pavés tactiles, donc libinput garde ses valeurs par défaut : le toucher pour cliquer
// (« tap ») reste coupé. Ce petit module est chargé dans Cage (LD_PRELOAD) et règle chaque pavé tactile
// dès qu'il apparaît : toucher pour cliquer, glisser en touchant, défilement à deux doigts dans le sens
// du contenu (comme sous Windows), clic droit à deux doigts.
// Compilé à l'installation : gcc -shared -fPIC -O2 -o jmh-pave-tactile.so pave-tactile.c -ldl
#define _GNU_SOURCE
#include <dlfcn.h>
#include <stdio.h>
#include <libinput.h>

static void regler(struct libinput_device *d) {
  if (libinput_device_config_tap_get_finger_count(d) <= 0) return; // pas un pavé tactile
  libinput_device_config_tap_set_enabled(d, LIBINPUT_CONFIG_TAP_ENABLED);
  libinput_device_config_tap_set_drag_enabled(d, LIBINPUT_CONFIG_DRAG_ENABLED);
  libinput_device_config_tap_set_button_map(d, LIBINPUT_CONFIG_TAP_MAP_LRM); // 1 doigt : clic, 2 doigts : clic droit
  if (libinput_device_config_scroll_get_methods(d) & LIBINPUT_CONFIG_SCROLL_2FG)
    libinput_device_config_scroll_set_method(d, LIBINPUT_CONFIG_SCROLL_2FG);
  if (libinput_device_config_scroll_has_natural_scroll(d))
    libinput_device_config_scroll_set_natural_scroll_enabled(d, 1);
  if (libinput_device_config_dwt_is_available(d))
    libinput_device_config_dwt_set_enabled(d, LIBINPUT_CONFIG_DWT_ENABLED); // ignoré pendant la frappe
  if (libinput_device_config_click_get_methods(d) & LIBINPUT_CONFIG_CLICK_METHOD_CLICKFINGER)
    libinput_device_config_click_set_method(d, LIBINPUT_CONFIG_CLICK_METHOD_CLICKFINGER); // appui à 2 doigts : clic droit
  fprintf(stderr, "[JMH OS] pavé tactile réglé : %s (toucher pour cliquer, défilement à deux doigts)\n", libinput_device_get_name(d));
}

struct libinput_event *libinput_get_event(struct libinput *li) {
  static struct libinput_event *(*vraie)(struct libinput *) = NULL;
  if (!vraie) vraie = (struct libinput_event *(*)(struct libinput *))dlsym(RTLD_NEXT, "libinput_get_event");
  struct libinput_event *e = vraie(li);
  if (e && libinput_event_get_type(e) == LIBINPUT_EVENT_DEVICE_ADDED) regler(libinput_event_get_device(e));
  return e;
}
