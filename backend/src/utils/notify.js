import { config } from '../config.js';
import { one } from '../db.js';

let io = null;
export const setIo = (instance) => { io = instance; };

/** إشعار لحظي عبر Socket.io */
export function emitTo(room, event, payload) {
  if (io) io.to(room).emit(event, payload);
}

/** إشعار Push على هاتف المستخدم (Expo) — لا يوقف العملية إن فشل */
export async function pushToUser(userId, title, body, data = {}) {
  try {
    const u = await one('SELECT push_token FROM users WHERE id = ?', [userId]);
    if (!u?.push_token || !u.push_token.startsWith('ExponentPushToken')) return;
    await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: u.push_token, title, body, data, sound: 'default' }),
    });
  } catch (e) {
    console.warn('push failed:', e.message);
  }
}

/** إرسال رسالة قصيرة SMS */
export async function sendSms(to, message) {
  if (config.sms.provider === 'http' && config.sms.httpUrl) {
    const r = await fetch(config.sms.httpUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(config.sms.httpToken ? { Authorization: `Bearer ${config.sms.httpToken}` } : {}),
      },
      body: JSON.stringify({ to, message }),
    });
    if (!r.ok) throw new Error(`SMS provider error ${r.status}`);
    return;
  }
  console.log(`📱 [SMS → ${to}] ${message}`);
}
