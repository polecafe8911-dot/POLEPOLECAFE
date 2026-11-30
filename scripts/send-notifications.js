const admin = require('firebase-admin');

function tokyoDateTime() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(new Date());
  const p = Object.fromEntries(parts.map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

async function main() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT secret is missing');
  const serviceAccount = JSON.parse(raw);
  admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
  const db = admin.firestore();
  const ref = db.collection('shared').doc('appData');
  const snap = await ref.get();
  if (!snap.exists) {
    console.log('Shared app data is not created yet.');
    return;
  }
  const data = snap.data() || {};
  const { date, time } = tokyoDateTime();
  const scheduled = data.dailyReminderTimes?.[date] || '';
  if (!scheduled || time < scheduled) {
    console.log(`Not due: Tokyo ${date} ${time}, configured ${scheduled || 'none'}`);
    return;
  }
  if (data.pushNotificationSentDate === date) {
    console.log(`Already sent for ${date}`);
    return;
  }
  const todayTasks = data.dailyCheckTasks?.[date] || [];
  const latestCheck = (data.checklists || []).filter(x => x.date === date).slice(-1)[0];
  const done = new Set([
    ...(data.dailyTaskDone?.[date] || []),
    ...(latestCheck?.done || [])
  ]);
  const pending = todayTasks.filter(task => !done.has(task));
  if (!pending.length) {
    console.log('No unfinished today-tasks; notification skipped.');
    return;
  }
  const tokens = [...new Set((data.pushTokens || []).filter(x => typeof x === 'string' && x.length > 20))];
  if (!tokens.length) {
    console.log('No registered push devices yet.');
    return;
  }
  const message = {
    tokens,
    notification: {
      title: 'POLEPOLE CAFE｜未完了のお知らせ',
      body: `未完了の作業が ${pending.length} 件あります：${pending.slice(0, 4).join('、')}${pending.length > 4 ? ' ほか' : ''}`
    },
    webpush: {
      notification: { icon: './icon-192.png', badge: './icon-192.png', requireInteraction: true },
      fcmOptions: { link: 'https://polecafe8911-dot.github.io/POLEPOLECAFE/' }
    }
  };
  const result = await admin.messaging().sendEachForMulticast(message);
  console.log(`Push result: ${result.successCount} success, ${result.failureCount} failure`);
  if (result.successCount > 0) {
    await ref.set({ pushNotificationSentDate: date, pushNotificationSentAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
  } else {
    throw new Error('All push deliveries failed; will retry on the next scheduled run.');
  }
}
main().catch(error => { console.error(error); process.exit(1); });
