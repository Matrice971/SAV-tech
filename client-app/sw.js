// Service worker de client-app (V2.16, notifications V4.06, historique V4.07) : rend l'appli installable sur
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

// V4.07 : historique des 10 dernières notifications reçues, gardé sur
// l'appareil seulement (IndexedDB, partagée avec la page). Effacé par la page
// à la déconnexion ou quand un autre compte se connecte.
const HISTORIQUE_BASE = "technizen-notifications";
const HISTORIQUE_MAX = 10;

function ouvrirBaseHistorique() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(HISTORIQUE_BASE, 1);
    req.onupgradeneeded = () => req.result.createObjectStore("donnees");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// Lecture-modification-écriture de la liste dans une seule transaction.
async function modifierHistorique(modifier) {
  const base = await ouvrirBaseHistorique();
  try {
    await new Promise((resolve, reject) => {
      const tx = base.transaction("donnees", "readwrite");
      const magasin = tx.objectStore("donnees");
      const req = magasin.get("liste");
      req.onsuccess = () => magasin.put(modifier(Array.isArray(req.result) ? req.result : []), "liste");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    base.close();
  }
}

async function prevenirPagesOuvertes() {
  const fenetres = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  fenetres.forEach((c) => c.postMessage({ type: "technizen-notif-recue" }));
}

// V4.06 : notifications envoyées par le relais (Web Push). Contenu JSON
// { titre, corps, url, tag }. Toujours affichée (Safari retire l'autorisation
// si une notification reçue n'est pas montrée) ; même « tag » = la nouvelle
// remplace la précédente du même type (l'historique, lui, garde les deux).
self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { corps: event.data ? event.data.text() : "" }; }
  const titre = typeof d.titre === "string" && d.titre ? d.titre : "TECHNIZEN";
  const corps = typeof d.corps === "string" && d.corps ? d.corps : "Du nouveau dans votre appli TECHNIZEN.";
  const url = typeof d.url === "string" ? d.url : "";
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const options = {
    body: corps,
    icon: "icon-192.png",
    badge: "icon-192.png",
    data: { url, id },
  };
  if (typeof d.tag === "string" && d.tag) {
    options.tag = d.tag;
    options.renotify = true;
  }
  const entree = { id, date: Date.now(), titre, corps, url, lue: false };
  event.waitUntil(Promise.all([
    self.registration.showNotification(titre, options),
    modifierHistorique((liste) => [entree].concat(liste).slice(0, HISTORIQUE_MAX))
      .then(prevenirPagesOuvertes)
      .catch(() => {}),
  ]));
});

// Appui sur la notification : fenêtre de l'appli déjà ouverte ramenée au
// premier plan (vue transmise à la page), sinon ouverture sur la vue.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "";
  const id = (event.notification.data && event.notification.data.id) || "";
  const vue = (/^\?vue=([a-z]+)$/.exec(url) || [])[1] || "";
  const cible = new URL(url || "./", self.registration.scope).href;
  event.waitUntil((async () => {
    // V4.07 : notification touchée = lue dans l'historique.
    if (id) {
      await modifierHistorique((liste) => liste.map((e) => (e.id === id ? Object.assign({}, e, { lue: true }) : e))).catch(() => {});
    }
    const fenetres = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const fenetre = fenetres.find((c) => c.url.startsWith(self.registration.scope));
    if (fenetre) {
      // V4.07 : vue transmise avant le premier plan (un refus de focus ne
      // l'empêche plus).
      if (vue) fenetre.postMessage({ type: "technizen-vue", vue });
      await fenetre.focus().catch(() => {});
      return;
    }
    await self.clients.openWindow(cible);
  })());
});
