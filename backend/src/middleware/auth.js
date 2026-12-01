import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { one } from '../db.js';
import { HttpError, forbidden } from '../utils/http.js';

export const signToken = (user) =>
  jwt.sign({ sub: user.id }, config.jwtSecret, { expiresIn: '30d' });

export async function userFromToken(token) {
  const payload = jwt.verify(token, config.jwtSecret);
  const user = await one(
    'SELECT id, phone, full_name, role, preferred_lang, is_active FROM users WHERE id = ?',
    [payload.sub]
  );
  if (!user || !user.is_active) throw new Error('inactive');
  return user;
}

export async function requireAuth(req, _res, next) {
  try {
    const h = req.headers.authorization || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : null;
    if (!token) throw new Error('no token');
    req.user = await userFromToken(token);
    next();
  } catch {
    next(new HttpError(401, 'يجب تسجيل الدخول'));
  }
}

export const requireRole = (...roles) => (req, _res, next) =>
  roles.includes(req.user?.role) ? next() : next(forbidden());

/** للصيادلة: يضع req.pharmacy (الصيدلية التي يعمل فيها المستخدم) */
export async function loadPharmacy(req, _res, next) {
  try {
    req.pharmacy = await one(
      `SELECT p.*, s.staff_role FROM pharmacy_staff s
       JOIN pharmacies p ON p.id = s.pharmacy_id
       WHERE s.user_id = ? ORDER BY p.id LIMIT 1`,
      [req.user.id]
    );
    next();
  } catch (e) {
    next(e);
  }
}

/** يمنع الوصول إذا لم تكن للصيدلي صيدلية موثّقة ونشطة */
export function requireVerifiedPharmacy(req, _res, next) {
  if (!req.pharmacy) return next(new HttpError(409, 'سجّل صيدليتك أولاً', { code: 'NO_PHARMACY' }));
  if (!req.pharmacy.is_active) return next(forbidden('الصيدلية موقوفة'));
  if (!req.pharmacy.is_verified)
    return next(new HttpError(403, 'صيدليتك في انتظار التحقق من الإدارة', { code: 'NOT_VERIFIED' }));
  next();
}
