// Reminders: show a push message and open the right screen when it's tapped. Loaded into the app's service worker.
self.addEventListener('push', (event) => {
  let data = {}
  try { data = event.data ? event.data.json() : {} } catch { data = { title: 'BestiePT', body: event.data ? event.data.text() : '' } }
  event.waitUntil(self.registration.showNotification(data.title || 'BestiePT', {
    body: data.body || '',
    icon: '/pwa-192.png',
    badge: '/pwa-192.png',
    tag: data.tag || 'bestiept',
    data: { url: data.url || '/' },
  }))
})
// Tapping it opens the screen it's about (e.g. Your week on a plate). Phones don't always honour the address
// (iPhone home-screen apps can open at the start page, and an open app may ignore navigate), so the screen is also
// left in a small cache for the app to pick up, and sent to an open app as a message.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const path = (event.notification.data && event.notification.data.url) || '/'
  const url = new URL(path, self.location.origin).href
  event.waitUntil((async () => {
    try { const c = await caches.open('bp-open'); await c.put('/__open', new Response(JSON.stringify({ path, at: Date.now() }))) } catch { /* the message and the address still work */ }
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const c of all) {
      if (new URL(c.url).origin === self.location.origin) {
        await c.focus()
        c.postMessage({ type: 'bp-open', path })
        return
      }
    }
    await self.clients.openWindow(url)
  })())
})
