import { Router } from 'express';
import { z } from 'zod';
import { query, one } from '../db.js';
import { ah, parse, notFound } from '../utils/http.js';
import { NOUAKCHOTT, distanceSql, openNowSql, onDutySql } from '../utils/geo.js';

const r = Router();

const pharmacyFields = `
  p.id, p.name, p.phone, p.whatsapp, p.district, p.address_hint AS addressHint,
  p.latitude, p.longitude, TIME_FORMAT(p.opens_at, '%H:%i') AS opensAt,
  TIME_FORMAT(p.closes_at, '%H:%i') AS closesAt, p.offers_delivery AS offersDelivery`;

// قائمة الصيدليات (مع المسافة، المفتوحة الآن، المناوِبة)
r.get('/pharmacies', ah(async (req, res) => {
  const q = parse(
    z.object({
      lat: z.coerce.number().min(-90).max(90).optional(),
      lng: z.coerce.number().min(-180).max(180).optional(),
      radiusKm: z.coerce.number().positive().max(100).default(30),
      onDuty: z.enum(['0', '1']).optional(),
      openNow: z.enum(['0', '1']).optional(),
      district: z.string().max(80).optional(),
      q: z.string().max(100).optional(),
    }),
    req.query
  );
  const lat = q.lat ?? NOUAKCHOTT.lat;
  const lng = q.lng ?? NOUAKCHOTT.lng;
  const dist = distanceSql('p.latitude', 'p.longitude');

  const where = ['p.is_active = 1', 'p.is_verified = 1'];
  const params = [lat, lng, lat];
  if (q.onDuty === '1') where.push(onDutySql('p'));
  if (q.openNow === '1') where.push(`(${openNowSql('p')} OR ${onDutySql('p')})`);
  if (q.district) { where.push('p.district = ?'); params.push(q.district); }
  if (q.q) { where.push('p.name LIKE ?'); params.push(`%${q.q}%`); }

  const rows = await query(
    `SELECT ${pharmacyFields},
            ROUND(${dist}, 2) AS distanceKm,
            ${openNowSql('p')} AS isOpenNow,
            ${onDutySql('p')} AS isOnDuty
     FROM pharmacies p
     WHERE ${where.join(' AND ')}
     HAVING distanceKm <= ?
     ORDER BY isOnDuty DESC, distanceKm ASC
     LIMIT 200`,
    [...params, q.radiusKm]
  );
  res.json(rows.map(fixBools));
}));

r.get('/pharmacies/:id', ah(async (req, res) => {
  const p = await one(
    `SELECT ${pharmacyFields}, ${openNowSql('p')} AS isOpenNow, ${onDutySql('p')} AS isOnDuty
     FROM pharmacies p WHERE p.id = ? AND p.is_active = 1 AND p.is_verified = 1`,
    [req.params.id]
  );
  if (!p) throw notFound();
  const shifts = await query(
    `SELECT starts_at AS startsAt, ends_at AS endsAt FROM duty_shifts
     WHERE pharmacy_id = ? AND ends_at > NOW() ORDER BY starts_at LIMIT 10`,
    [p.id]
  );
  res.json({ ...fixBools(p), upcomingShifts: shifts });
}));

// البحث في الأدوية (للاقتراح التلقائي أثناء الكتابة)
r.get('/medicines', ah(async (req, res) => {
  const { q } = parse(z.object({ q: z.string().trim().min(2).max(100) }), req.query);
  const rows = await query(
    `SELECT id, brand_name AS brandName, generic_name AS genericName, form, strength,
            requires_prescription AS requiresPrescription, is_restricted AS isRestricted
     FROM medicines
     WHERE brand_name LIKE ? OR generic_name LIKE ?
     ORDER BY brand_name LIMIT 20`,
    [`%${q}%`, `%${q}%`]
  );
  res.json(rows.map(fixBools));
}));

// دليل الأطباء
r.get('/doctors', ah(async (req, res) => {
  const q = parse(
    z.object({ specialty: z.string().max(100).optional(), q: z.string().max(100).optional(), district: z.string().max(80).optional() }),
    req.query
  );
  const where = ['is_verified = 1'];
  const params = [];
  if (q.specialty) { where.push('specialty = ?'); params.push(q.specialty); }
  if (q.district) { where.push('district = ?'); params.push(q.district); }
  if (q.q) { where.push('(full_name LIKE ? OR clinic_name LIKE ?)'); params.push(`%${q.q}%`, `%${q.q}%`); }
  const rows = await query(
    `SELECT id, full_name AS fullName, specialty, clinic_name AS clinicName,
            clinic_phone AS clinicPhone, district, order_number AS orderNumber
     FROM doctors WHERE ${where.join(' AND ')} ORDER BY specialty, full_name LIMIT 200`,
    params
  );
  res.json(rows);
}));

r.get('/doctors/specialties', ah(async (_req, res) => {
  const rows = await query('SELECT DISTINCT specialty FROM doctors WHERE is_verified = 1 ORDER BY specialty');
  res.json(rows.map((x) => x.specialty));
}));

r.get('/districts', ah(async (_req, res) => {
  const rows = await query('SELECT DISTINCT district FROM pharmacies WHERE is_active = 1 AND is_verified = 1 ORDER BY district');
  res.json(rows.map((x) => x.district));
}));

// MySQL يعيد القيم المنطقية كأرقام 0/1
export function fixBools(o) {
  const out = { ...o };
  for (const k of ['offersDelivery', 'isOpenNow', 'isOnDuty', 'requiresPrescription', 'isRestricted']) {
    if (k in out) out[k] = !!Number(out[k]);
  }
  return out;
}

export default r;
