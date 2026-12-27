// The app moved: switch off the old offline copy so phones follow the new address.
// Saved caches are left alone, because the new address shares them.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.registration.unregister()));
