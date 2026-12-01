import { Router } from 'express';
import { z } from 'zod';
import { query, one } from '../db.js';
import { ah, parse, notFound } from '../utils/http.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const r = Router();
r.use(requireAuth, requireRole('admin'));

r.get('/stats', ah(async (_req, res) => {
  res.json(await one(`SELECT
    (SELECT COUNT(*) FROM users WHERE role = 'patient') AS patients,
    (SELECT COUNT(*) FROM pharmacies WHERE is_verified = 1 AND is_active = 1) AS pharmacies,
    (SELECT COUNT(*) FROM pharmacies WHERE is_verified = 0) AS pendingPharmacies,
    (SELECT COUNT(*) FROM medicine_requests WHERE DATE(created_at) = CURDATE()) AS requestsToday,
    (SELECT COUNT(*) FROM orders WHERE status = 'completed') AS completedOrders,
    (SELECT COUNT(*) FROM prescriptions WHERE status = 'flagged') AS flaggedPrescriptions`));
}));

// ---------- الصيدليات ----------
r.get('/pharmacies', ah(async (req, res) => {
  const { verified } = parse(z.object({ verified: z.enum(['0', '1', 'all']).default('all') }), req.query);
  const where = verified === 'all' ? '' : 'WHERE p.is_verified = ' + Number(verified);
  res.json(await query(
    `SELECT p.id, p.name, p.license_number AS licenseNumber, p.phone, p.district, p.address_hint AS addressHint,
            p.latitude, p.longitude, p.is_verified AS isVerified, p.is_active AS isActive, p.created_at AS createdAt,
            (SELECT u.full_name FROM pharmacy_staff s JOIN users u ON u.id = s.user_id
             WHERE s.pharmacy_id = p.id AND s.staff_role = 'owner' LIMIT 1) AS ownerName,
            (SELECT u.phone FROM pharmacy_staff s JOIN users u ON u.id = s.user_id
             WHERE s.pharmacy_id = p.id AND s.staff_role = 'owner' LIMIT 1) AS ownerPhone
     FROM pharmacies p ${where} ORDER BY p.is_verified, p.id DESC`
  ));
}));

r.post('/pharmacies/:id', ah(async (req, res) => {
  const b = parse(z.object({ isVerified: z.boolean().optional(), isActive: z.boolean().optional() }), req.body);
  const out = await query(
    'UPDATE pharmacies SET is_verified = COALESCE(?, is_verified), is_active = COALESCE(?, is_active) WHERE id = ?',
    [b.isVerified ?? null, b.isActive ?? null, req.params.id]
  );
  if (!out.affectedRows) throw notFound();
  res.json({ ok: true });
}));

// ---------- الأدوية ----------
const medBody = z.object({
  brandName: z.string().trim().min(2).max(150),
  genericName: z.string().trim().max(150).optional().nullable(),
  form: z.string().trim().max(50).optional().nullable(),
  strength: z.string().trim().max(50).optional().nullable(),
  requiresPrescription: z.boolean().default(false),
  isRestricted: z.boolean().default(false),
});

r.get('/medicines', ah(async (req, res) => {
  const { q } = parse(z.object({ q: z.string().max(100).optional() }), req.query);
  res.json(await query(
    `SELECT id, brand_name AS brandName, generic_name AS genericName, form, strength,
            requires_prescription AS requiresPrescription, is_restricted AS isRestricted
     FROM medicines ${q ? 'WHERE brand_name LIKE ? OR generic_name LIKE ?' : ''}
     ORDER BY is_restricted DESC, brand_name LIMIT 500`,
    q ? [`%${q}%`, `%${q}%`] : []
  ));
}));

r.post('/medicines', ah(async (req, res) => {
  const b = parse(medBody, req.body);
  const ins = await query(
    'INSERT INTO medicines (brand_name, generic_name, form, strength, requires_prescription, is_restricted) VALUES (?, ?, ?, ?, ?, ?)',
    [b.brandName, b.genericName ?? null, b.form ?? null, b.strength ?? null, b.requiresPrescription, b.isRestricted]
  );
  res.status(201).json({ id: ins.insertId });
}));

r.put('/medicines/:id', ah(async (req, res) => {
  const b = parse(medBody, req.body);
  await query(
    'UPDATE medicines SET brand_name=?, generic_name=?, form=?, strength=?, requires_prescription=?, is_restricted=? WHERE id = ?',
    [b.brandName, b.genericName ?? null, b.form ?? null, b.strength ?? null, b.requiresPrescription, b.isRestricted, req.params.id]
  );
  res.json({ ok: true });
}));

// ---------- الأطباء ----------
const docBody = z.object({
  fullName: z.string().trim().min(2).max(120),
  specialty: z.string().trim().min(2).max(100),
  orderNumber: z.string().trim().max(50).optional().nullable(),
  clinicName: z.string().trim().max(150).optional().nullable(),
  clinicPhone: z.string().trim().max(20).optional().nullable(),
  district: z.string().trim().max(80).optional().nullable(),
  isVerified: z.boolean().default(true),
});

r.get('/doctors', ah(async (_req, res) => {
  res.json(await query(
    `SELECT id, full_name AS fullName, specialty, order_number AS orderNumber, clinic_name AS clinicName,
            clinic_phone AS clinicPhone, district, is_verified AS isVerified FROM doctors ORDER BY id DESC`
  ));
}));

r.post('/doctors', ah(async (req, res) => {
  const b = parse(docBody, req.body);
  const ins = await query(
    `INSERT INTO doctors (full_name, specialty, order_number, clinic_name, clinic_phone, district, is_verified)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [b.fullName, b.specialty, b.orderNumber || null, b.clinicName ?? null, b.clinicPhone ?? null, b.district ?? null, b.isVerified]
  );
  res.status(201).json({ id: ins.insertId });
}));

r.put('/doctors/:id', ah(async (req, res) => {
  const b = parse(docBody, req.body);
  await query(
    `UPDATE doctors SET full_name=?, specialty=?, order_number=?, clinic_name=?, clinic_phone=?, district=?, is_verified=? WHERE id = ?`,
    [b.fullName, b.specialty, b.orderNumber || null, b.clinicName ?? null, b.clinicPhone ?? null, b.district ?? null, b.isVerified, req.params.id]
  );
  res.json({ ok: true });
}));

// ---------- الوصفات المشبوهة ----------
r.get('/prescriptions/flagged', ah(async (_req, res) => {
  res.json(await query(
    `SELECT pr.id, pr.flag_reason AS flagReason, pr.created_at AS createdAt, pr.patient_name AS patientName,
            u.full_name AS uploaderName, u.phone AS uploaderPhone
     FROM prescriptions pr JOIN users u ON u.id = pr.patient_user_id
     WHERE pr.status = 'flagged' ORDER BY pr.id DESC LIMIT 200`
  ));
}));

r.post('/prescriptions/:id', ah(async (req, res) => {
  const { status } = parse(z.object({ status: z.enum(['active', 'cancelled']) }), req.body);
  await query('UPDATE prescriptions SET status = ? WHERE id = ?', [status, req.params.id]);
  res.json({ ok: true });
}));

// ---------- المستخدمون ----------
r.get('/users', ah(async (req, res) => {
  const { q } = parse(z.object({ q: z.string().max(50).optional() }), req.query);
  res.json(await query(
    `SELECT id, phone, full_name AS fullName, role, is_active AS isActive, created_at AS createdAt FROM users
     ${q ? 'WHERE phone LIKE ? OR full_name LIKE ?' : ''} ORDER BY id DESC LIMIT 200`,
    q ? [`%${q}%`, `%${q}%`] : []
  ));
}));

r.post('/users/:id', ah(async (req, res) => {
  const { isActive } = parse(z.object({ isActive: z.boolean() }), req.body);
  await query('UPDATE users SET is_active = ? WHERE id = ?', [isActive, req.params.id]);
  res.json({ ok: true });
}));

export default r;
