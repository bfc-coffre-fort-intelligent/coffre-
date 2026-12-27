/* BFC Safe : service worker v5. L'application s'ouvre tout de suite depuis la mémoire du téléphone,
   puis se met à jour en arrière-plan quand le réseau répond. Les données (documents, comptes) ne sont jamais mises en cache ici. */
var CACHE = "bfc-shell-v5";
var CDN = [
  "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2",
  "https://cdn.jsdelivr.net/npm/tus-js-client@4.1.0/dist/tus.min.js"
];
var LOCAL = ["./", "index.html", "accueil.html", "manifest.json", "bfc-icone-192.png", "symbole-fond-vert.svg"];
self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(LOCAL.concat(CDN).map(function (u) { return fetch(new Request(u, { cache: "reload" })).then(function (resp) { if (resp && resp.ok) return c.put(u, resp); }).catch(function () {}); }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
/* Partage depuis le téléphone (bouton « Partager » > BFC Safe) : on garde le fichier quelques instants
   sur l'appareil, puis la page l'ajoute au formulaire et vide cette mémoire. Rien n'est envoyé sur Internet ici. */
function recevoirPartage(r) {
  return r.formData().then(function (fd) {
    var files = fd.getAll("fichiers").filter(function (f) { return f && typeof f === "object" && f.size > 0; });
    return caches.open("bfc-partage").then(function (c) {
      return c.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return c.delete(k); })); }).then(function () {
        return Promise.all(files.map(function (f, i) {
          return c.put("./partage-" + i, new Response(f, { headers: { "Content-Type": f.type || "application/octet-stream", "X-Nom": encodeURIComponent(f.name || "document") } }));
        }));
      });
    }).then(function () { return Response.redirect(new URL("./?partage=" + files.length, self.registration.scope).href, 303); });
  }).catch(function () { return Response.redirect(new URL("./", self.registration.scope).href, 303); });
}
self.addEventListener("fetch", function (e) {
  var r = e.request;
  if (r.method === "POST" && new URL(r.url).pathname.slice(-8) === "/partage") { e.respondWith(recevoirPartage(r)); return; }
  if (r.method !== "GET") return;
  var u = new URL(r.url);
  var isCdn = u.hostname === "cdn.jsdelivr.net";
  var isShell = u.origin === self.location.origin && (r.mode === "navigate" || /\.(html|json|png|js|svg|jpg)$/.test(u.pathname) || u.pathname.slice(-1) === "/");
  if (!isCdn && !isShell) return;
  e.respondWith(caches.open(CACHE).then(function (c) {
    /* Une seule copie par page : « /?app=1 » et « / » partagent la même, pour que les mises à jour arrivent. */
    var cle = isCdn ? r : u.origin + u.pathname;
    return c.match(cle).then(function (hit) {
      var net = fetch(r, { cache: "no-cache" }).then(function (resp) {
        if (resp && resp.ok) c.put(cle, resp.clone());
        return resp;
      }).catch(function () { return null; });
      if (hit) { e.waitUntil(net); return hit; }
      return net.then(function (resp) {
        if (resp) return resp;
        if (r.mode === "navigate") return c.match("index.html") || c.match("./");
        return Response.error();
      });
    });
  }));
});
