// Push notifications (FR8) through the Expo push service. The mobile app sends
// its Expo push token to POST /api/me/push-token after login.
//
// createNotifier() is injected into the app so tests can capture messages
// instead of calling the real service. Set PUSH_DISABLED=1 to only log.
const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

export function createNotifier(db, { send = sendExpoPush, log = console.log } = {}) {
  return async function notify(userId, title, body, data = {}) {
    if (userId == null) return;
    log(`[notify] user=${userId}: ${title} – ${body}`);
    const user = db.users.get(userId);
    if (!user?.push_token || process.env.PUSH_DISABLED === '1') return;
    try {
      await send({ to: user.push_token, title, body, data, sound: 'default' });
    } catch (err) {
      // A failed push must never break event processing; the app also polls.
      log(`[notify] push failed: ${err.message}`);
    }
  };
}

export async function sendExpoPush(message) {
  if (!/^Expo(nent)?PushToken\[.+\]$/.test(message.to)) return;
  const res = await fetch(EXPO_PUSH_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(message),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`Expo push HTTP ${res.status}`);
}
