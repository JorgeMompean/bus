/**
 * BusPass service worker: cachea solo la shell de la app (HTML/CSS/JS/icono)
 * para poder abrirla sin conexión e instalarla como PWA.
 *
 * Todas las rutas son relativas: en GitHub Pages la app vive bajo /bus/ y
 * el scope del SW es esa carpeta.
 *
 * data.json y las llamadas a la API de GitHub NO se cachean: son la fuente
 * de verdad y deben leerse siempre de red (la app ya guarda una copia local
 * en localStorage como respaldo).
 */
const CACHE_NAME = "buspass-shell-v1";
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./css/styles.css",
  "./js/icons.js",
  "./js/app.js",
  "./manifest.webmanifest",
  "./icon.svg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  // Solo GET del propio origen; el resto (API de GitHub, POST /api/save)
  // va siempre a red.
  if (event.request.method !== "GET" || url.origin !== self.location.origin) {
    return;
  }

  // data.json: siempre de red para no servir viajes desactualizados.
  if (url.pathname.endsWith("/data.json")) {
    return;
  }

  // Shell: stale-while-revalidate. Se sirve la copia cacheada al instante
  // (funciona sin conexión) y en segundo plano se refresca desde red, para
  // que una versión nueva de la app llegue en la siguiente visita sin tener
  // que subir CACHE_NAME a mano en cada cambio.
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then((cached) => {
      const network = fetch(event.request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return response;
      });
      if (cached) {
        event.waitUntil(network.catch(() => {}));
        return cached;
      }
      return network.catch(() => {
        // Sin conexión y sin copia: para navegaciones, servir la shell.
        if (event.request.mode === "navigate") {
          return caches.match("./index.html");
        }
        throw new Error("Sin conexión y recurso no cacheado");
      });
    })
  );
});
