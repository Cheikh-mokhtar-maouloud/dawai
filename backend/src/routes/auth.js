import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../config.js';
import { query, one } from '../db.js';
import { ah, parse, bad, HttpError } from '../utils/http.js';
import { sendSms } from '../utils/notify.js';
import { requireAuth, signToken } from '../middleware/auth.js';

const r = Router();

// أرقام موريتانيا: 8 أرقام تبدأ بـ 2 أو 3 أو 4 (مع +222 اختيارياً)
const phoneSchema = z
  .string()
  .transform((s) => s.replace(/[\s-]/g, ''))
  .transform((s) => (s.startsWith('+222') ? s : s.startsWith('00222') ? '+' + s.slice(2) : '+222' + s))
  .refine((s) => /^\+222[234]\d{7}$/.test(s), 'رقم هاتف موريتاني غير صحيح');

const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });

// 1) طلب رمز التحقق
r.post('/otp/request', limiter, ah(async (req, res) => {
  const { phone } = parse(z.object({ phone: phoneSchema }), req.body);

  const recent = await one(
    'SELECT COUNT(*) AS n FROM phone_verifications WHERE phone = ? AND created_at > NOW() - INTERVAL 1 HOUR',
    [phone]
  );
  if (recent.n >= 5) throw new HttpError(429, 'طلبات كثيرة، حاول بعد ساعة');

  const code = String(crypto.randomInt(0, 10000)).padStart(4, '0');
  await query(
    'INSERT INTO phone_verifications (phone, code_hash, expires_at) VALUES (?, ?, NOW() + INTERVAL 10 MINUTE)',
    [phone, await bcrypt.hash(code, 8)]
  );
  await sendSms(phone, `رمز التحقق في تطبيق دوائي: ${code}`);

  const exists = await one('SELECT id FROM users WHERE phone = ?', [phone]);
  res.json({
    ok: true,
    phone,
    isNewUser: !exists,
    // في وضع التطوير فقط: نعيد الرمز لتسهيل الاختبار
    ...(config.isProd ? {} : { devCode: code }),
  });
}));

// 2) التحقق من الرمز → إنشاء الحساب أو الدخول
r.post('/otp/verify', limiter, ah(async (req, res) => {
  const body = parse(
    z.object({
      phone: phoneSchema,
      code: z.string().regex(/^\d{4}$/),
      fullName: z.string().trim().min(2).max(120).optional(),
      // تطبيق الهاتف يرسل patient، ولوحة الصيدليات ترسل pharmacist
      appRole: z.enum(['patient', 'pharmacist']).default('patient'),
    }),
    req.body
  );

  const v = await one(
    `SELECT * FROM phone_verifications
     WHERE phone = ? AND used_at IS NULL AND expires_at > NOW()
     ORDER BY id DESC LIMIT 1`,
    [body.phone]
  );
  if (!v) throw bad('الرمز منتهي الصلاحية، اطلب رمزاً جديداً');
  if (v.attempts >= 5) throw bad('محاولات كثيرة، اطلب رمزاً جديداً');

  if (!(await bcrypt.compare(body.code, v.code_hash))) {
    await query('UPDATE phone_verifications SET attempts = attempts + 1 WHERE id = ?', [v.id]);
    throw bad('الرمز غير صحيح');
  }
  await query('UPDATE phone_verifications SET used_at = NOW() WHERE id = ?', [v.id]);

  let user = await one('SELECT * FROM users WHERE phone = ?', [body.phone]);
  const isAdmin = config.adminPhones.includes(body.phone);

  if (!user) {
    if (!body.fullName) throw bad('الاسم مطلوب لإنشاء حساب جديد', { code: 'NAME_REQUIRED' });
    const role = isAdmin ? 'admin' : body.appRole;
    const ins = await query(
      'INSERT INTO users (phone, full_name, role, phone_verified_at) VALUES (?, ?, ?, NOW())',
      [body.phone, body.fullName, role]
    );
    user = await one('SELECT * FROM users WHERE id = ?', [ins.insertId]);
  } else {
    if (!user.is_active) throw new HttpError(403, 'الحساب موقوف');
    // مريض يفتح لوحة الصيدليات لأول مرة: نرقّيه إلى صيدلي (يبقى بلا صلاحيات حتى توثَّق صيدليته)
    let role = user.role;
    if (isAdmin) role = 'admin';
    else if (body.appRole === 'pharmacist' && role === 'patient') role = 'pharmacist';
    await query('UPDATE users SET role = ?, phone_verified_at = NOW() WHERE id = ?', [role, user.id]);
    user.role = role;
  }

  res.json({
    token: signToken(user),
    user: { id: user.id, phone: user.phone, fullName: user.full_name, role: user.role, preferredLang: user.preferred_lang },
  });
}));

// الملف الشخصي
r.get('/me', requireAuth, ah(async (req, res) => {
  const u = req.user;
  res.json({ id: u.id, phone: u.phone, fullName: u.full_name, role: u.role, preferredLang: u.preferred_lang });
}));

r.patch('/me', requireAuth, ah(async (req, res) => {
  const b = parse(
    z.object({
      fullName: z.string().trim().min(2).max(120).optional(),
      preferredLang: z.enum(['ar', 'fr']).optional(),
      pushToken: z.string().max(255).nullable().optional(),
    }),
    req.body
  );
  await query(
    `UPDATE users SET
       full_name = COALESCE(?, full_name),
       preferred_lang = COALESCE(?, preferred_lang),
       push_token = IF(?, ?, push_token)
     WHERE id = ?`,
    [b.fullName ?? null, b.preferredLang ?? null, b.pushToken !== undefined, b.pushToken ?? null, req.user.id]
  );
  res.json({ ok: true });
}));

export default r;
