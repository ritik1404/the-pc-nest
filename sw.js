self.addEventListener('fetch',()=>{});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(clients.matchAll({type:'window'}).then(l=>{const w=l.find(c=>c.url.includes('owner'));return w?w.focus():clients.openWindow('owner.html')}))});
