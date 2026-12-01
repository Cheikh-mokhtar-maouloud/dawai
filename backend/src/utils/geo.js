// مركز نواكشوط: يُستعمل إذا لم يرسل المستخدم موقعه
export const NOUAKCHOTT = { lat: 18.0858, lng: -15.9785 };

/**
 * تعبير SQL لحساب المسافة بالكيلومتر (Haversine)
 * يحتاج 3 قيم بالترتيب: lat, lng, lat
 */
export const distanceSql = (latCol, lngCol) => `
  (6371 * ACOS(LEAST(1,
    COS(RADIANS(?)) * COS(RADIANS(${latCol})) * COS(RADIANS(${lngCol}) - RADIANS(?))
    + SIN(RADIANS(?)) * SIN(RADIANS(${latCol}))
  )))`;

// هل الصيدلية مفتوحة الآن؟ (يدعم الدوام الذي يتجاوز منتصف الليل)
export const openNowSql = (alias = 'p') => `
  (
    (${alias}.opens_at IS NOT NULL AND ${alias}.closes_at IS NOT NULL) AND (
      (${alias}.opens_at <= ${alias}.closes_at AND CURTIME() BETWEEN ${alias}.opens_at AND ${alias}.closes_at)
      OR
      (${alias}.opens_at > ${alias}.closes_at AND (CURTIME() >= ${alias}.opens_at OR CURTIME() <= ${alias}.closes_at))
    )
  )`;

export const onDutySql = (alias = 'p') => `
  EXISTS (SELECT 1 FROM duty_shifts d
          WHERE d.pharmacy_id = ${alias}.id AND NOW() BETWEEN d.starts_at AND d.ends_at)`;
