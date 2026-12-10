// Service worker de client-app (V2.16, notifications V4.06) : rend l'appli installable sur
// l'écran d'accueil. Aucune mise en cache — l'appli et les données sont
// toujours relues en ligne (une nouvelle version publiée arrive aussitôt) ;
// sans connexion, un message clair remplace la page d'erreur du navigateur.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(
    fetch(event.request).catch(() => new Response(
      '<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8">' +
      '<meta name="viewport" content="width=device-width, initial-scale=1.0"><title>TECHNIZEN</title></head>' +
      '<body style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;text-align:center;padding:3rem 1.5rem;color:#1c1e21;background:#f5f6f8;">' +
      '<h1 style="color:#1a3a5c;">TECHNIZEN</h1>' +
      '<p>Pas de connexion Internet.</p><p>Vérifiez le Wi-Fi ou les données mobiles, puis rouvrez l\'appli.</p>' +
      '</body></html>',
      { headers: { "Content-Type": "text/html; charset=utf-8" } }
    ))
  );
});

// V4.06 : notifications envoyées par le relais (Web Push). Contenu JSON
// { titre, corps, url, tag }. Toujours affichée (Safari retire l'autorisation
// si une notification reçue n'est pas montrée) ; même « tag » = la nouvelle
// remplace la précédente du même type.
self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { corps: event.data ? event.data.text() : "" }; }
  const titre = typeof d.titre === "string" && d.titre ? d.titre : "TECHNIZEN";
  const options = {
    body: typeof d.corps === "string" ? d.corps : "Du nouveau dans votre appli TECHNIZEN.",
    icon: "icon-192.png",
    badge: "icon-192.png",
    data: { url: typeof d.url === "string" ? d.url : "" },
  };
  if (typeof d.tag === "string" && d.tag) {
    options.tag = d.tag;
    options.renotify = true;
  }
  event.waitUntil(self.registration.showNotification(titre, options));
});

// Appui sur la notification : fenêtre de l'appli déjà ouverte ramenée au
// premier plan (vue transmise à la page), sinon ouverture sur la vue.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "";
  const vue = (/^\?vue=([a-z]+)$/.exec(url) || [])[1] || "";
  const cible = new URL(url || "./", self.registration.scope).href;
  event.waitUntil((async () => {
    const fenetres = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const fenetre = fenetres.find((c) => c.url.startsWith(self.registration.scope));
    if (fenetre) {
      await fenetre.focus();
      if (vue) fenetre.postMessage({ type: "technizen-vue", vue });
      return;
    }
    await self.clients.openWindow(cible);
  })());
});
