/*!
 * offline-worker.js - the service worker behind App-Kit's "Offline" button, for a site of your own.
 * Copy it next to the page of your app as sw.js and register it from that page:
 *     if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js");
 * The button then shows in the app's toolbar. It keeps the page and every module and file the app needs (from your site
 * and from the CDN) on the device, and the app opens and works without the network. Without this file there is no
 * button, so a site never shows one that cannot work.
 *
 * It serves only the files the button kept: every other request of your site goes to the network as if it were not there.
 *   - a kept page, and a kept file of your site: the network first, asked for again every time ("no-cache": a 304 is
 *     cheap), so an update is never mixed with old code; the kept copy only without the network;
 *   - a kept file whose address has its exact version (a CDN's "@1.2.3", "?v="): the kept copy, which never changes.
 * Messages from a page (an answer goes to the port sent with the message):
 *   { type: "ol-offline-ping" } -> { type: "ol-offline-pong", version }    (App-Kit shows the button)
 *   { type: "cache", urls }      -> { type: "cached", ok, failed }          (keep these files now)
 * A classic worker script: no import / export. License: MIT. Part of @openlibsdev/app-kit (src/app-kit/offline-worker.js).
 */
"use strict";
const VERSION = "1.0.0";
const CACHE = "ol-offline-1";
// a kept copy is found by its address alone: a CDN's "Vary" (esm.sh: User-Agent …) would hide it from the page's request
const ANY = { ignoreVary: true };
const EXACT = /@\d+\.\d+\.\d+(?:[-+][\w.-]+)?(?:[/?]|$)|[?&]v=/;   // an address that never changes

/* the kept addresses: read from the cache when the worker starts (a browser stops an idle worker and starts it again) */
let kept = null, keptNow = null;
function load() {
    if (!kept) kept = caches.open(CACHE).then(function (c) { return c.keys(); })
        .then(function (reqs) { return new Set(reqs.map(function (r) { return r.url; })); })
        .catch(function () { return new Set(); })
        .then(function (s) { keptNow = s; return s; });
    return kept;
}
load();
function bare(u) { return u.split("#")[0].split("?")[0]; }
/* a kept file; a page also by its address without the query (?lang=…) */
function isKept(set, req) {
    if (set.has(req.url)) return true;
    if (req.mode !== "navigate") return false;
    const b = bare(req.url);
    for (const u of set) if (bare(u) === b) return true;
    return false;
}

self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) {
    // the page that registered the worker is in its charge at once (its button shows without a reload)
    e.waitUntil(caches.keys().then(function (keys) {
        return Promise.all(keys.filter(function (k) { return /^ol-offline-/.test(k) && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); }));
});

/* a file of the site asked for again: the browser's own copy only once the server has said it is still the same */
function fresh(req) {
    if (req.mode === "navigate" || req.cache !== "default" || new URL(req.url).origin !== self.location.origin) return req;
    return new Request(req, { cache: "no-cache" });
}
function store(key, res) {
    if (res && (res.ok || res.type === "opaque")) {
        const copy = res.clone();
        caches.open(CACHE).then(function (c) { return c.put(key, copy); }).catch(function () {});
    }
    return res;
}
function copyOf(req) {
    return caches.match(req, ANY).then(function (m) { return m || (req.mode === "navigate" ? caches.match(req, { ignoreSearch: true, ignoreVary: true }) : null); })
        .then(function (m) { return m || Response.error(); });
}
function serve(req) {
    if (EXACT.test(req.url)) return caches.match(req, ANY).then(function (m) { return m || fetch(req).then(function (res) { return store(req.url, res); }); });
    return fetch(fresh(req)).then(function (res) { return store(req.url, res); }).catch(function () { return copyOf(req); });
}
self.addEventListener("fetch", function (e) {
    const req = e.request;
    // a video or a sound is read in pieces (Range: 206 answers, which a cache cannot keep): not the worker's business
    if (req.method !== "GET" || req.headers.has("range") || req.destination === "video" || req.destination === "audio") return;
    if (keptNow) { if (isKept(keptNow, req)) e.respondWith(serve(req)); return; }
    // the worker has just started and is still reading its list: what is not kept goes to the network unchanged
    e.respondWith(load().then(function (set) { return isKept(set, req) ? serve(req) : fetch(req); }));
});

self.addEventListener("message", function (e) {
    const d = e.data, port = e.ports && e.ports[0];
    const reply = function (m) { if (port) port.postMessage(m); else if (e.source) e.source.postMessage(m); };
    if (!d) return;
    if (d.type === "ol-offline-ping") { reply({ type: "ol-offline-pong", version: VERSION }); return; }
    if (d.type !== "cache" || !Array.isArray(d.urls)) return;
    const urls = [];
    d.urls.forEach(function (u) {
        try { const url = new URL(u, self.location.href); url.hash = ""; if (/^https?:$/.test(url.protocol) && urls.indexOf(url.href) < 0) urls.push(url.href); } catch (_) {}
    });
    let ok = 0, failed = 0;
    e.waitUntil(Promise.all([caches.open(CACHE), load()]).then(function (both) {
        const cache = both[0], set = both[1];
        const get = function (url) {
            const req = new Request(url);
            // a file whose address never changes: the kept copy, if there is one; else the newest from the network
            const old = EXACT.test(url) ? cache.match(url, ANY) : Promise.resolve(null);
            return old.then(function (m) {
                if (m) return;
                return fetch(fresh(req)).catch(function () { return fetch(url, { mode: "no-cors" }); }).then(function (res) {
                    if (!res.ok && res.type !== "opaque") throw new Error(String(res.status));
                    return cache.put(url, res);
                }).catch(function (err) {
                    // no network now: a copy kept before still counts
                    return cache.match(url, ANY).then(function (m2) { if (!m2) throw err; });
                });
            }).then(function () { set.add(url); ok++; }, function () { failed++; });
        };
        return Promise.all(urls.map(get));
    }).then(function () { reply({ type: "cached", ok: ok, failed: failed }); }));
});
