// Sterling notifications on iPhone (Web Push), adapted from Ember. Runs in the installed app's service worker,
// even when Sterling is closed. The text arrives locked and is unlocked here, on the phone.
function idbGet(key) {
  return new Promise((resolve) => {
    const req = indexedDB.open('keyval-store');
    req.onupgradeneeded = () => req.result.createObjectStore('keyval');
    req.onerror = () => resolve(undefined);
    req.onsuccess = () => { try { const g = req.result.transaction('keyval', 'readonly').objectStore('keyval').get(key); g.onsuccess = () => resolve(g.result); g.onerror = () => resolve(undefined); } catch { resolve(undefined); } };
  });
}
const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function unlock(text, nonce) {
  const k = await idbGet('previewKey'); if (!k || !text) return null;
  try { const key = await crypto.subtle.importKey('raw', b64(k), 'AES-GCM', false, ['decrypt']); return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(nonce) }, key, b64(text))); } catch { return null; }
}
const mine = (n) => String(n.tag).startsWith('self-');
async function badge() {
  if (!self.navigator.setAppBadge) return;
  try { const n = (await self.registration.getNotifications()).filter((x) => !mine(x)).length; if (n) await self.navigator.setAppBadge(n); else await self.navigator.clearAppBadge(); } catch { /* badges not allowed */ }
}
self.addEventListener('push', (event) => {
  let d = {}; try { d = event.data ? event.data.json() : {}; } catch { /* shown as a plain change */ }
  event.waitUntil((async () => {
    const text = (await unlock(d.preview, d.preview_nonce)) || (d.kind === 'reminder' && d.fallback ? d.fallback + ' Tap to type in your own pay.' : d.fallback) || 'Something changed in Sterling';
    (await clients.matchAll({ type: 'window', includeUncontrolled: true })).forEach((w) => w.postMessage({ type: 'push' })); // an open app fetches the change now
    await self.registration.showNotification('Sterling', { body: text, tag: d.tag || d.id || 'sterling-' + Date.now(), renotify: true, vibrate: [200, 100, 200], timestamp: Date.now(), data: { url: d.url || './' }, icon: 'icon-192.png', badge: 'notification-badge.png' });
    await badge();
  })());
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || './', self.registration.scope).href;
  event.waitUntil((async () => {
    await badge();
    for (const w of await clients.matchAll({ type: 'window', includeUncontrolled: true })) if ('focus' in w) { w.postMessage({ type: 'open', url }); return w.focus(); }
    return clients.openWindow(url);
  })());
});
self.addEventListener('notificationclose', (event) => event.waitUntil(badge()));
