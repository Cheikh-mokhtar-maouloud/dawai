import { Router } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import multer from 'multer';
import { z } from 'zod';
import { config } from '../config.js';
import { query, one, tx } from '../db.js';
import { ah, parse, bad, notFound, forbidden, HttpError } from '../utils/http.js';
import { NOUAKCHOTT, distanceSql, openNowSql, onDutySql } from '../utils/geo.js';
import { emitTo } from '../utils/notify.js';
import { requireAuth } from '../middleware/auth.js';

const r = Router();
r.use(requireAuth);

const uploadDir = fileURLToPath(config.uploadDir);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) =>
    ['image/jpeg', 'image/png', 'image/webp', 'image/heic'].includes(file.mimetype)
      ? cb(null, true)
      : cb(bad('يجب أن تكون الوصفة صورة (JPG / PNG / WEBP)')),
});

/** يبحث عن أدوية ممنوعة داخل نص */
export async function findRestricted(text) {
  if (!text) return [];
  return query(
    `SELECT brand_name AS brandName, generic_name AS genericName FROM medicines
     WHERE is_restricted = 1 AND (
       ? LIKE CONCAT('%', brand_name, '%')
       OR (generic_name IS NOT NULL AND ? LIKE CONCAT('%', generic_name, '%'))
     )`,
    [text, text]
  );
}

// ================= الوصفات =================

r.post('/prescriptions', upload.single('image'), ah(async (req, res) => {
  if (!req.file) throw bad('صورة الوصفة مطلوبة (الحقل image)');
  const b = parse(
    z.object({
      patientName: z.string().trim().max(120).optional(),
      issuedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      doctorId: z.coerce.number().int().positive().optional(),
    }),
    req.body
  );

  if (b.issuedAt) {
    const issued = new Date(b.issuedAt);
    const ageDays = (Date.now() - issued.getTime()) / 86400000;
    if (ageDays < -1) throw bad('تاريخ الوصفة في المستقبل');
    if (ageDays > 90) throw bad('هذه الوصفة قديمة (أكثر من 3 أشهر)، راجع طبيبك');
  }

  // بصمة الصورة لكشف رفع نفس الوصفة أكثر من مرة
  const hash = crypto.createHash('sha256').update(req.file.buffer).digest('hex');
  const dup = await one(
    `SELECT id, patient_user_id, status FROM prescriptions
     WHERE image_hash = ? AND (patient_user_id <> ? OR status = 'dispensed') LIMIT 1`,
    [hash, req.user.id]
  );
  let status = 'active';
  let flagReason = null;
  if (dup) {
    status = 'flagged';
    flagReason = dup.status === 'dispensed'
      ? `نفس صورة وصفة صُرفت سابقاً (#${dup.id})`
      : `نفس الصورة رُفعت من حساب آخر (#${dup.id})`;
  }

  const ext = { 'image/png': '.png', 'image/webp': '.webp', 'image/heic': '.heic' }[req.file.mimetype] || '.jpg';
  const fileName = crypto.randomUUID() + ext;
  await fs.mkdir(uploadDir, { recursive: true });
  await fs.writeFile(path.join(uploadDir, fileName), req.file.buffer);

  const ins = await query(
    `INSERT INTO prescriptions
       (patient_user_id, patient_name, doctor_id, source, image_path, image_hash, issued_at, expires_at, status, flag_reason)
     VALUES (?, ?, ?, 'photo', ?, ?, ?, DATE_ADD(COALESCE(?, CURDATE()), INTERVAL 90 DAY), ?, ?)`,
    [req.user.id, b.patientName ?? null, b.doctorId ?? null, fileName, hash, b.issuedAt ?? null, b.issuedAt ?? null, status, flagReason]
  );
  res.status(201).json({ id: ins.insertId, status, flagReason });
}));

/** صورة الوصفة: لصاحبها، وللإدارة، وللصيدليات المعنية بالطلب فقط */
r.get('/prescriptions/:id/image', ah(async (req, res) => {
  const p = await one('SELECT * FROM prescriptions WHERE id = ?', [req.params.id]);
  if (!p || !p.image_path) throw notFound();

  let allowed = p.patient_user_id === req.user.id || req.user.role === 'admin';
  if (!allowed && req.user.role === 'pharmacist') {
    const ph = await one(
      `SELECT p.* FROM pharmacy_staff s JOIN pharmacies p ON p.id = s.pharmacy_id
       WHERE s.user_id = ? AND p.is_verified = 1 AND p.is_active = 1 LIMIT 1`,
      [req.user.id]
    );
    if (ph) {
      const ok = await one(
        `SELECT 1 AS ok FROM orders WHERE prescription_id = ? AND pharmacy_id = ?
         UNION
         SELECT 1 FROM medicine_requests mr
         WHERE mr.prescription_id = ? AND mr.status = 'open'
           AND ${distanceSql('mr.latitude', 'mr.longitude')} <= mr.radius_km
         LIMIT 1`,
        [p.id, ph.id, p.id, ph.latitude, ph.longitude, ph.latitude]
      );
      allowed = !!ok;
    }
  }
  if (!allowed) throw forbidden();

  res.setHeader('Cache-Control', 'private, no-store');
  res.sendFile(path.join(uploadDir, path.basename(p.image_path)));
}));

// ================= طلبات البحث عن دواء =================

r.post('/requests', ah(async (req, res) => {
  const b = parse(
    z.object({
      queryText: z.string().trim().max(255).optional(),
      prescriptionId: z.number().int().positive().optional(),
      lat: z.number().min(-90).max(90).optional(),
      lng: z.number().min(-180).max(180).optional(),
      radiusKm: z.number().min(1).max(50).default(5),
    }),
    req.body
  );
  if (!b.queryText && !b.prescriptionId) throw bad('اكتب اسم الدواء أو أرفق صورة الوصفة');

  const restricted = await findRestricted(b.queryText);
  if (restricted.length) {
    throw new HttpError(422, `لا يمكن طلب ${restricted.map((m) => m.brandName).join('، ')} عبر التطبيق. هذا الدواء يُصرف فقط بالحضور إلى الصيدلية مع الوصفة الأصلية وبطاقة التعريف.`, { code: 'RESTRICTED' });
  }

  if (b.prescriptionId) {
    const p = await one('SELECT * FROM prescriptions WHERE id = ? AND patient_user_id = ?', [b.prescriptionId, req.user.id]);
    if (!p) throw notFound('الوصفة غير موجودة');
    if (['dispensed', 'cancelled', 'expired'].includes(p.status)) throw bad('هذه الوصفة لم تعد صالحة');
  }

  const open = await one(`SELECT COUNT(*) AS n FROM medicine_requests WHERE user_id = ? AND status = 'open'`, [req.user.id]);
  if (open.n >= 5) throw bad('لديك 5 طلبات مفتوحة، أغلق بعضها أولاً');

  const lat = b.lat ?? NOUAKCHOTT.lat;
  const lng = b.lng ?? NOUAKCHOTT.lng;
  const ins = await query(
    `INSERT INTO medicine_requests (user_id, prescription_id, query_text, latitude, longitude, radius_km, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, NOW() + INTERVAL ? MINUTE)`,
    [req.user.id, b.prescriptionId ?? null, b.queryText ?? null, lat, lng, b.radiusKm, config.requestTtlMinutes]
  );

  // إشعار الصيدليات القريبة المفتوحة أو المناوِبة
  const pharmacies = await query(
    `SELECT p.id FROM pharmacies p
     WHERE p.is_active = 1 AND p.is_verified = 1
       AND (${openNowSql('p')} OR ${onDutySql('p')})
       AND ${distanceSql('p.latitude', 'p.longitude')} <= ?`,
    [lat, lng, lat, b.radiusKm]
  );
  for (const p of pharmacies) emitTo(`pharmacy:${p.id}`, 'request:new', { requestId: ins.insertId });

  res.status(201).json({ id: ins.insertId, notifiedPharmacies: pharmacies.length });
}));

r.get('/requests', ah(async (req, res) => {
  const rows = await query(
    `SELECT mr.id, mr.query_text AS queryText, mr.prescription_id AS prescriptionId, mr.status,
            mr.created_at AS createdAt, mr.expires_at AS expiresAt,
            (SELECT COUNT(*) FROM request_responses rr WHERE rr.request_id = mr.id) AS responses,
            (SELECT COUNT(*) FROM request_responses rr WHERE rr.request_id = mr.id AND rr.availability <> 'unavailable') AS available
     FROM medicine_requests mr WHERE mr.user_id = ? ORDER BY mr.id DESC LIMIT 50`,
    [req.user.id]
  );
  res.json(rows);
}));

r.get('/requests/:id', ah(async (req, res) => {
  const mr = await one('SELECT * FROM medicine_requests WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
  if (!mr) throw notFound();
  const responses = await query(
    `SELECT rr.id, rr.availability, rr.price_mru AS priceMru, rr.note, rr.responded_at AS respondedAt,
            p.id AS pharmacyId, p.name AS pharmacyName, p.phone, p.whatsapp, p.district,
            p.address_hint AS addressHint, p.latitude, p.longitude, p.offers_delivery AS offersDelivery,
            ROUND(${distanceSql('p.latitude', 'p.longitude')}, 2) AS distanceKm
     FROM request_responses rr JOIN pharmacies p ON p.id = rr.pharmacy_id
     WHERE rr.request_id = ?
     ORDER BY FIELD(rr.availability, 'available', 'partial', 'unavailable'), distanceKm`,
    [mr.latitude, mr.longitude, mr.latitude, mr.id]
  );
  const order = await one(
    `SELECT id, status FROM orders WHERE request_id = ? AND status NOT IN ('cancelled','rejected') ORDER BY id DESC LIMIT 1`,
    [mr.id]
  );
  res.json({
    id: mr.id,
    queryText: mr.query_text,
    prescriptionId: mr.prescription_id,
    status: mr.status,
    createdAt: mr.created_at,
    expiresAt: mr.expires_at,
    responses: responses.map((x) => ({ ...x, offersDelivery: !!x.offersDelivery })),
    activeOrder: order,
  });
}));

r.post('/requests/:id/close', ah(async (req, res) => {
  const out = await query(
    `UPDATE medicine_requests SET status = 'closed' WHERE id = ? AND user_id = ? AND status = 'open'`,
    [req.params.id, req.user.id]
  );
  if (!out.affectedRows) throw notFound();
  res.json({ ok: true });
}));

// ================= الحجز والتوصيل =================

r.post('/orders', ah(async (req, res) => {
  const b = parse(
    z.object({
      responseId: z.number().int().positive(),
      fulfillment: z.enum(['pickup', 'delivery']).default('pickup'),
      deliveryAddress: z.string().trim().max(255).optional(),
      deliveryLat: z.number().optional(),
      deliveryLng: z.number().optional(),
      paymentMethod: z.enum(['cash', 'bankily', 'masrvi', 'sedad']).default('cash'),
    }),
    req.body
  );

  const rr = await one(
    `SELECT rr.*, mr.user_id, mr.status AS request_status, mr.prescription_id, p.offers_delivery, p.name AS pharmacy_name
     FROM request_responses rr
     JOIN medicine_requests mr ON mr.id = rr.request_id
     JOIN pharmacies p ON p.id = rr.pharmacy_id
     WHERE rr.id = ?`,
    [b.responseId]
  );
  if (!rr || rr.user_id !== req.user.id) throw notFound('الرد غير موجود');
  if (rr.request_status !== 'open') throw bad('الطلب لم يعد مفتوحاً');
  if (rr.availability === 'unavailable') throw bad('الدواء غير متوفر في هذه الصيدلية');
  if (b.fulfillment === 'delivery') {
    if (!rr.offers_delivery) throw bad('هذه الصيدلية لا توفر التوصيل');
    if (!b.deliveryAddress) throw bad('عنوان التوصيل مطلوب');
  }

  const active = await one(
    `SELECT id FROM orders WHERE request_id = ? AND status IN ('pending','confirmed','ready','out_for_delivery')`,
    [rr.request_id]
  );
  if (active) throw bad('لديك حجز نشط لهذا الطلب بالفعل', { orderId: active.id });

  const code = String(crypto.randomInt(0, 10000)).padStart(4, '0');
  const orderId = await tx(async (q) => {
    const ins = await q(
      `INSERT INTO orders (request_id, response_id, user_id, pharmacy_id, prescription_id, fulfillment,
                           handover_code, total_mru, delivery_address, delivery_lat, delivery_lng, payment_method)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [rr.request_id, rr.id, req.user.id, rr.pharmacy_id, rr.prescription_id, b.fulfillment, code,
       rr.price_mru, b.deliveryAddress ?? null, b.deliveryLat ?? null, b.deliveryLng ?? null, b.paymentMethod]
    );
    await q(`INSERT INTO order_events (order_id, status, actor_id) VALUES (?, 'pending', ?)`, [ins.insertId, req.user.id]);
    return ins.insertId;
  });

  emitTo(`pharmacy:${rr.pharmacy_id}`, 'order:new', { orderId });
  res.status(201).json({ id: orderId, handoverCode: code });
}));

const orderSelect = `
  SELECT o.id, o.status, o.fulfillment, o.total_mru AS totalMru, o.delivery_fee_mru AS deliveryFeeMru,
         o.delivery_address AS deliveryAddress, o.payment_method AS paymentMethod, o.payment_status AS paymentStatus,
         o.handover_code AS handoverCode, o.created_at AS createdAt, o.completed_at AS completedAt,
         o.request_id AS requestId, o.prescription_id AS prescriptionId,
         mr.query_text AS queryText,
         p.id AS pharmacyId, p.name AS pharmacyName, p.phone AS pharmacyPhone, p.whatsapp AS pharmacyWhatsapp,
         p.district, p.address_hint AS addressHint, p.latitude, p.longitude
  FROM orders o
  JOIN pharmacies p ON p.id = o.pharmacy_id
  LEFT JOIN medicine_requests mr ON mr.id = o.request_id`;

r.get('/orders', ah(async (req, res) => {
  res.json(await query(`${orderSelect} WHERE o.user_id = ? ORDER BY o.id DESC LIMIT 50`, [req.user.id]));
}));

r.get('/orders/:id', ah(async (req, res) => {
  const o = await one(`${orderSelect} WHERE o.id = ? AND o.user_id = ?`, [req.params.id, req.user.id]);
  if (!o) throw notFound();
  o.events = await query(
    'SELECT status, note, created_at AS createdAt FROM order_events WHERE order_id = ? ORDER BY id',
    [o.id]
  );
  res.json(o);
}));

r.post('/orders/:id/cancel', ah(async (req, res) => {
  const o = await one('SELECT * FROM orders WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
  if (!o) throw notFound();
  if (!['pending', 'confirmed'].includes(o.status)) throw bad('لا يمكن إلغاء الحجز في هذه المرحلة');
  await tx(async (q) => {
    await q(`UPDATE orders SET status = 'cancelled' WHERE id = ?`, [o.id]);
    await q(`INSERT INTO order_events (order_id, status, actor_id) VALUES (?, 'cancelled', ?)`, [o.id, req.user.id]);
  });
  emitTo(`pharmacy:${o.pharmacy_id}`, 'order:updated', { orderId: o.id, status: 'cancelled' });
  res.json({ ok: true });
}));

export default r;
