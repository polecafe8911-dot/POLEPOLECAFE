importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');
firebase.initializeApp({
  apiKey: 'AIzaSyC3xILzwEFVRfPhUGA8nbovtQrBPABZ90o',
  authDomain: 'polepolecafe.firebaseapp.com',
  projectId: 'polepolecafe',
  storageBucket: 'polepolecafe.firebasestorage.app',
  messagingSenderId: '904738626681',
  appId: '1:904738626681:web:3353825a57c7bd194e88a8'
});
const messaging = firebase.messaging();
messaging.onBackgroundMessage(payload => {
  const title = payload?.notification?.title || 'POLEPOLE CAFE';
  const options = {
    body: payload?.notification?.body || '未完了の作業があります',
    icon: './icon-192.png',
    data: { url: './' }
  };
  self.registration.showNotification(title, options);
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = event.notification.data?.url || './';
  event.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const client of list) {
      if ('focus' in client) {
        client.navigate(target);
        return client.focus();
      }
    }
    return clients.openWindow(target);
  }));
});
