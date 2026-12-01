// FMS Portal — Service Worker (sirf "Install app" ke liye)
// Kuch bhi cache NAHI karta: har request seedha network se jati hai,
// isliye portal hamesha latest data / latest deploy dikhata hai.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => { /* pass-through: browser ka normal network request */ });
