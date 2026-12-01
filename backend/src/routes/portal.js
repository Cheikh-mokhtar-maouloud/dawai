// واجهة الصيدليات (تستعملها لوحة التحكم على الويب)
import { Router } from 'express';
import { z } from 'zod';
import { query, one, tx } from '../db.js';
import { ah, parse, bad, notFound, forbidden } from '../utils/http.js';
import { distanceSql } from '../utils/geo.js';
import { emitTo, pushToUser } from '../utils/notify.js';
import { requireAuth, requireRole, loadPharmacy, requireVerifiedPharmacy } from '../middleware/auth.js';

const r = Router();
r.use(requireAuth, requireRole('pharmacist', 'admin'), loadPharmacy);

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'الوقت بصيغة HH:MM');
const pharmacyBody = z.object({
  name: z.string().trim().min(3).max(150),
  licenseNumber: z.string().trim().min(3).max(60),
  phone: z.string().trim().min(8).max(20),
  whatsapp: z.string().trim().max(20).optional().nullable(),
  district: z.string().trim().min(2).max(80),
  addressHint: z.string().trim().max(255).optional().nullable(),
  latitude: z.number().min(14).max(28),     // حدود موريتانيا تقريباً
  longitude: z.number().min(-18).max(-4),
  opensAt: time.optional().nullable(),
  closesAt: time.optional().nullable(),
  offersDelivery: z.boolean().default(false),
});

const pharmacyOut = (p) => p && ({
  id: p.id, name: p.name, licenseNumber: p.license_number, phone: p.phone, whatsapp: p.whatsapp,
  district: p.district, addressHint: p.address_hint, latitude: Number(p.latitude), longitude: Number(p.longitude),
  opensAt: p.opens_at?.slice(0, 5) ?? null, closesAt: p.closes_at?.slice(0, 5) ?? null,
  offersDelivery: !!p.offers_delivery, isVerified: !!p.is_verified, isActive: !!p.is_active,
  staffRole: p.staff_role,
});

// ---------- الصيدلية ----------
r.get('/pharmacy', ah(async (req, res) => res.json({ pharmacy: pharmacyOut(req.pharmacy) })));

r.post('/pharmacy', ah(async (req, res) => {
  if (req.pharmacy) throw bad('لديك صيدلية مسجلة بالفعل');
  const b = parse(pharmacyBody, req.body);
  const exists = await one('SELECT id FROM pharmacies WHERE license_number = ?', [b.licenseNumber]);
  if (exists) throw bad('رقم الترخيص مسجل مسبقاً');
  const id = await tx(async (q) => {
    const ins = await q(
      `INSERT INTO pharmacies (name, license_number, phone, whatsapp, district, address_hint, latitude, longitude,
                               opens_at, closes_at, offers_delivery, is_verified)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      [b.name, b.licenseNumber, b.phone, b.whatsapp ?? null, b.district, b.addressHint ?? null,
       b.latitude, b.longitude, b.opensAt ?? null, b.closesAt ?? null, b.offersDelivery]
    );
    await q(`INSERT INTO pharmacy_staff (pharmacy_id, user_id, staff_role) VALUES (?, ?, 'owner')`, [ins.insertId, req.user.id]);
    return ins.insertId;
  });
  const p = await one(`SELECT p.*, 'owner' AS staff_role FROM pharmacies p WHERE id = ?`, [id]);
  res.status(201).json({ pharmacy: pharmacyOut(p) });
}));

r.put('/pharmacy', ah(async (req, res) => {
  if (!req.pharmacy) throw notFound('لا توجد صيدلية');
  if (req.pharmacy.staff_role !== 'owner') throw forbidden('فقط مالك الصيدلية يستطيع التعديل');
  const b = parse(pharmacyBody.omit({ licenseNumber: true }), req.body);
  await query(
    `UPDATE pharmacies SET name=?, phone=?, whatsapp=?, district=?, address_hint=?, latitude=?, longitude=?,
                           opens_at=?, closes_at=?, offers_delivery=? WHERE id = ?`,
    [b.name, b.phone, b.whatsapp ?? null, b.district, b.addressHint ?? null, b.latitude, b.longitude,
     b.opensAt ?? null, b.closesAt ?? null, b.offersDelivery, req.pharmacy.id]
  );
  const p = await one(`SELECT p.*, ? AS staff_role FROM pharmacies p WHERE id = ?`, [req.pharmacy.staff_role, req.pharmacy.id]);
  res.json({ pharmacy: pharmacyOut(p) });
}));

// كل ما يلي يتطلب صيدلية موثّقة
r.use(requireVerifiedPharmacy);

// ---------- الموظفون ----------
r.get('/staff', ah(async (req, res) => {
  res.json(await query(
    `SELECT u.id, u.full_name AS fullName, u.phone, s.staff_role AS staffRole
     FROM pharmacy_staff s JOIN users u ON u.id = s.user_id WHERE s.pharmacy_id = ?`,
    [req.pharmacy.id]
  ));
}));

r.post('/staff', ah(async (req, res) => {
  if (req.pharmacy.staff_role !== 'owner') throw forbidden('فقط المالك يضيف الموظفين');
  const b = parse(z.object({ phone: z.string().trim(), staffRole: z.enum(['pharmacist', 'assistant']).default('pharmacist') }), req.body);
  const u = await one('SELECT id, role FROM users WHERE phone = ?', [b.phone]);
  if (!u) throw notFound('هذا الرقم لم يسجّل بعد. اطلب منه الدخول إلى اللوحة مرة واحدة أولاً');
  const other = await one('SELECT pharmacy_id FROM pharmacy_staff WHERE user_id = ?', [u.id]);
  if (other) throw bad('هذا المستخدم مرتبط بصيدلية بالفعل');
  await tx(async (q) => {
    if (u.role === 'patient') await q(`UPDATE users SET role = 'pharmacist' WHERE id = ?`, [u.id]);
    await q('INSERT INTO pharmacy_staff (pharmacy_id, user_id, staff_role) VALUES (?, ?, ?)', [req.pharmacy.id, u.id, b.staffRole]);
  });
  res.status(201).json({ ok: true });
}));

r.delete('/staff/:userId', ah(async (req, res) => {
  if (req.pharmacy.staff_role !== 'owner') throw forbidden();
  if (Number(req.params.userId) === req.user.id) throw bad('لا يمكنك حذف نفسك');
  await query('DELETE FROM pharmacy_staff WHERE pharmacy_id = ? AND user_id = ?', [req.pharmacy.id, req.params.userId]);
  res.json({ ok: true });
}));

// ---------- طلبات المرضى القريبة ----------
r.get('/requests', ah(async (req, res) => {
  const p = req.pharmacy;
  const rows = await query(
    `SELECT mr.id, mr.query_text AS queryText, mr.prescription_id AS prescriptionId, mr.created_at AS createdAt,
            mr.expires_at AS expiresAt, pr.status AS prescriptionStatus, pr.flag_reason AS prescriptionFlag,
            pr.patient_name AS patientName, pr.issued_at AS issuedAt,
            ROUND(${distanceSql('mr.latitude', 'mr.longitude')}, 2) AS distanceKm, mr.radius_km AS radiusKm,
            rr.availability AS myAvailability, rr.price_mru AS myPrice, rr.note AS myNote
     FROM medicine_requests mr
     LEFT JOIN prescriptions pr ON pr.id = mr.prescription_id
     LEFT JOIN request_responses rr ON rr.request_id = mr.id AND rr.pharmacy_id = ?
     WHERE mr.status = 'open' AND mr.expires_at > NOW()
     HAVING distanceKm <= radiusKm
     ORDER BY (myAvailability IS NULL) DESC, id DESC
     LIMIT 100`,
    [p.latitude, p.longitude, p.latitude, p.id]
  );
  res.json(rows);
}));

r.post('/requests/:id/respond', ah(async (req, res) => {
  const b = parse(
    z.object({
      availability: z.enum(['available', 'partial', 'unavailable']),
      priceMru: z.number().nonnegative().max(1_000_000).optional().nullable(),
      note: z.string().trim().max(255).optional().nullable(),
    }),
    req.body
  );
  const p = req.pharmacy;
  const mr = await one(
    `SELECT mr.*, ${distanceSql('mr.latitude', 'mr.longitude')} AS d FROM medicine_requests mr WHERE mr.id = ?`,
    [p.latitude, p.longitude, p.latitude, req.params.id]
  );
  if (!mr || mr.d > mr.radius_km) throw notFound('الطلب غير موجود');
  if (mr.status !== 'open' || new Date(mr.expires_at) < new Date()) throw bad('الطلب لم يعد مفتوحاً');
  if (b.availability !== 'unavailable' && b.priceMru == null) throw bad('أدخل السعر');

  await query(
    `INSERT INTO request_responses (request_id, pharmacy_id, availability, price_mru, note, responded_by)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE availability = VALUES(availability), price_mru = VALUES(price_mru),
                             note = VALUES(note), responded_by = VALUES(responded_by), responded_at = NOW()`,
    [mr.id, p.id, b.availability, b.priceMru ?? null, b.note ?? null, req.user.id]
  );

  emitTo(`user:${mr.user_id}`, 'request:response', { requestId: mr.id, pharmacyId: p.id, availability: b.availability });
  if (b.availability !== 'unavailable') {
    pushToUser(mr.user_id, 'الدواء متوفر ✅', `${p.name}${b.priceMru != null ? ` — ${b.priceMru} أوقية` : ''}`, { requestId: mr.id });
  }
  res.json({ ok: true });
}));

// ---------- الحجوزات ----------
const orderFields = `
  o.id, o.status, o.fulfillment, o.total_mru AS totalMru, o.delivery_fee_mru AS deliveryFeeMru,
  o.delivery_address AS deliveryAddress, o.delivery_lat AS deliveryLat, o.delivery_lng AS deliveryLng,
  o.payment_method AS paymentMethod, o.payment_status AS paymentStatus, o.original_rx_checked AS originalRxChecked,
  o.created_at AS createdAt, o.completed_at AS completedAt, o.prescription_id AS prescriptionId,
  mr.query_text AS queryText, rr.note AS responseNote,
  u.full_name AS patientName, u.phone AS patientPhone,
  pr.flag_reason AS prescriptionFlag, pr.patient_name AS prescriptionPatientName`;

const orderFrom = `
  FROM orders o
  JOIN users u ON u.id = o.user_id
  LEFT JOIN medicine_requests mr ON mr.id = o.request_id
  LEFT JOIN request_responses rr ON rr.id = o.response_id
  LEFT JOIN prescriptions pr ON pr.id = o.prescription_id`;

r.get('/orders', ah(async (req, res) => {
  const { status } = parse(z.object({ status: z.enum(['active', 'done', 'all']).default('active') }), req.query);
  const filter = {
    active: `AND o.status IN ('pending','confirmed','ready','out_for_delivery')`,
    done: `AND o.status IN ('completed','cancelled','rejected')`,
    all: '',
  }[status];
  res.json(await query(
    `SELECT ${orderFields} ${orderFrom} WHERE o.pharmacy_id = ? ${filter} ORDER BY o.id DESC LIMIT 200`,
    [req.pharmacy.id]
  ));
}));

r.get('/orders/:id', ah(async (req, res) => {
  const o = await one(`SELECT ${orderFields} ${orderFrom} WHERE o.id = ? AND o.pharmacy_id = ?`, [req.params.id, req.pharmacy.id]);
  if (!o) throw notFound();
  o.events = await query('SELECT status, note, created_at AS createdAt FROM order_events WHERE order_id = ? ORDER BY id', [o.id]);
  res.json(o);
}));

const transitions = {
  pending: ['confirmed', 'rejected'],
  confirmed: ['ready', 'out_for_delivery', 'rejected'],
  ready: ['rejected'],
  out_for_delivery: [],
};
const statusText = {
  confirmed: 'أكدت الصيدلية حجزك',
  ready: 'دواؤك جاهز للاستلام',
  out_for_delivery: 'دواؤك في الطريق إليك',
  rejected: 'اعتذرت الصيدلية عن الطلب',
  completed: 'تم تسليم الدواء، شفاك الله',
};

r.post('/orders/:id/status', ah(async (req, res) => {
  const b = parse(
    z.object({
      status: z.enum(['confirmed', 'ready', 'out_for_delivery', 'rejected']),
      note: z.string().trim().max(255).optional(),
      deliveryFeeMru: z.number().nonnegative().optional(),
    }),
    req.body
  );
  const o = await one('SELECT * FROM orders WHERE id = ? AND pharmacy_id = ?', [req.params.id, req.pharmacy.id]);
  if (!o) throw notFound();
  if (!(transitions[o.status] || []).includes(b.status)) throw bad(`لا يمكن الانتقال من ${o.status} إلى ${b.status}`);
  if (b.status === 'ready' && o.fulfillment !== 'pickup') throw bad('هذا الطلب للتوصيل');
  if (b.status === 'out_for_delivery' && o.fulfillment !== 'delivery') throw bad('هذا الطلب للاستلام من الصيدلية');

  await tx(async (q) => {
    await q(
      'UPDATE orders SET status = ?, delivery_fee_mru = COALESCE(?, delivery_fee_mru) WHERE id = ?',
      [b.status, b.deliveryFeeMru ?? null, o.id]
    );
    await q('INSERT INTO order_events (order_id, status, actor_id, note) VALUES (?, ?, ?, ?)', [o.id, b.status, req.user.id, b.note ?? null]);
  });
  emitTo(`user:${o.user_id}`, 'order:updated', { orderId: o.id, status: b.status });
  pushToUser(o.user_id, req.pharmacy.name, statusText[b.status] + (b.note ? ` — ${b.note}` : ''), { orderId: o.id });
  res.json({ ok: true });
}));

// تسليم الدواء: يتطلب رمز المريض + رؤية الوصفة الأصلية
r.post('/orders/:id/complete', ah(async (req, res) => {
  const b = parse(
    z.object({ code: z.string().regex(/^\d{4}$/, 'الرمز 4 أرقام'), originalRxChecked: z.boolean().default(false) }),
    req.body
  );
  const o = await one('SELECT * FROM orders WHERE id = ? AND pharmacy_id = ?', [req.params.id, req.pharmacy.id]);
  if (!o) throw notFound();
  if (!['ready', 'out_for_delivery'].includes(o.status)) throw bad('يجب أن يكون الطلب جاهزاً أو في الطريق');

  const fails = await one(`SELECT COUNT(*) AS n FROM order_events WHERE order_id = ? AND status = 'code_failed'`, [o.id]);
  if (fails.n >= 5) throw bad('محاولات خاطئة كثيرة. تواصل مع المريض أو الإدارة');

  if (b.code !== o.handover_code) {
    await query(`INSERT INTO order_events (order_id, status, actor_id) VALUES (?, 'code_failed', ?)`, [o.id, req.user.id]);
    throw bad('رمز التسليم غير صحيح');
  }
  if (o.prescription_id && !b.originalRxChecked) throw bad('يجب التحقق من الوصفة الأصلية قبل التسليم');

  await tx(async (q) => {
    await q(
      `UPDATE orders SET status = 'completed', completed_at = NOW(), original_rx_checked = ?,
              payment_status = IF(payment_method = 'cash', 'paid', payment_status) WHERE id = ?`,
      [b.originalRxChecked, o.id]
    );
    await q(`INSERT INTO order_events (order_id, status, actor_id) VALUES (?, 'completed', ?)`, [o.id, req.user.id]);
    if (o.prescription_id) {
      await q(
        `UPDATE prescriptions SET status = 'dispensed', dispensed_pharmacy_id = ?, dispensed_at = NOW() WHERE id = ?`,
        [o.pharmacy_id, o.prescription_id]
      );
    }
    if (o.request_id) await q(`UPDATE medicine_requests SET status = 'closed' WHERE id = ?`, [o.request_id]);
  });
  emitTo(`user:${o.user_id}`, 'order:updated', { orderId: o.id, status: 'completed' });
  pushToUser(o.user_id, req.pharmacy.name, statusText.completed, { orderId: o.id });
  res.json({ ok: true });
}));

r.post('/orders/:id/paid', ah(async (req, res) => {
  const out = await query(
    `UPDATE orders SET payment_status = 'paid' WHERE id = ? AND pharmacy_id = ? AND status <> 'cancelled'`,
    [req.params.id, req.pharmacy.id]
  );
  if (!out.affectedRows) throw notFound();
  res.json({ ok: true });
}));

// ---------- المناوبة ----------
r.get('/shifts', ah(async (req, res) => {
  res.json(await query(
    `SELECT id, starts_at AS startsAt, ends_at AS endsAt FROM duty_shifts
     WHERE pharmacy_id = ? AND ends_at > NOW() - INTERVAL 1 DAY ORDER BY starts_at`,
    [req.pharmacy.id]
  ));
}));

r.post('/shifts', ah(async (req, res) => {
  const b = parse(z.object({ startsAt: z.coerce.date(), endsAt: z.coerce.date() }), req.body);
  if (b.endsAt <= b.startsAt) throw bad('وقت النهاية يجب أن يكون بعد البداية');
  if (b.endsAt - b.startsAt > 3 * 86400000) throw bad('المناوبة لا تتجاوز 3 أيام');
  const ins = await query('INSERT INTO duty_shifts (pharmacy_id, starts_at, ends_at) VALUES (?, ?, ?)', [req.pharmacy.id, b.startsAt, b.endsAt]);
  res.status(201).json({ id: ins.insertId });
}));

r.delete('/shifts/:id', ah(async (req, res) => {
  await query('DELETE FROM duty_shifts WHERE id = ? AND pharmacy_id = ?', [req.params.id, req.pharmacy.id]);
  res.json({ ok: true });
}));

// ---------- إحصائيات ----------
r.get('/stats', ah(async (req, res) => {
  const id = req.pharmacy.id;
  const s = await one(
    `SELECT
       (SELECT COUNT(*) FROM request_responses WHERE pharmacy_id = ? AND DATE(responded_at) = CURDATE()) AS responsesToday,
       (SELECT COUNT(*) FROM orders WHERE pharmacy_id = ? AND status IN ('pending','confirmed','ready','out_for_delivery')) AS activeOrders,
       (SELECT COUNT(*) FROM orders WHERE pharmacy_id = ? AND status = 'completed' AND DATE(completed_at) = CURDATE()) AS completedToday,
       (SELECT COALESCE(SUM(total_mru),0) FROM orders WHERE pharmacy_id = ? AND status = 'completed' AND completed_at >= CURDATE() - INTERVAL 30 DAY) AS revenue30d`,
    [id, id, id, id]
  );
  res.json(s);
}));

export default r;
