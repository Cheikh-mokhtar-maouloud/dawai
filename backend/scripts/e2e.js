// اختبار شامل للمسار الكامل: npm run test:e2e  (يتطلب أن يكون الخادم يعمل ووضع التطوير)
import { io } from 'socket.io-client';

const BASE = process.env.API_URL || 'http://localhost:4000';
let passed = 0;

function check(cond, label) {
  if (!cond) { console.error('❌', label); process.exit(1); }
  passed++; console.log('✔', label);
}

async function api(method, path, { token, body, form } = {}) {
  const res = await fetch(BASE + '/api' + path, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: form ?? (body ? JSON.stringify(body) : undefined),
  });
  const ct = res.headers.get('content-type') || '';
  return { status: res.status, data: ct.includes('json') ? await res.json() : await res.arrayBuffer() };
}

async function login(phone, fullName, appRole = 'patient') {
  const a = await api('POST', '/auth/otp/request', { body: { phone } });
  const b = await api('POST', '/auth/otp/verify', { body: { phone, code: a.data.devCode, fullName, appRole } });
  return b.data;
}

const rnd = () => String(Math.floor(Math.random() * 1e7)).padStart(7, '0');

// --- الحسابات ---
const patient = await login('2' + rnd(), 'مريض تجريبي');
check(patient.token && patient.user.role === 'patient', 'تسجيل مريض بـ OTP');

const wrong = await api('POST', '/auth/otp/verify', { body: { phone: patient.user.phone, code: '0000' } });
check(wrong.status === 400, 'رفض رمز خاطئ أو مستعمل');

const pharmacist = await login('3' + rnd(), 'صيدلي تجريبي', 'pharmacist');
check(pharmacist.user.role === 'pharmacist', 'تسجيل صيدلي');

const admin = await login('+22240000000', 'المشرف', 'pharmacist');
check(admin.user.role === 'admin', 'المشرف يحصل على صلاحية admin');

// --- تسجيل صيدلية والتحقق منها ---
let r = await api('GET', '/portal/requests', { token: pharmacist.token });
check(r.status === 409 && r.data.code === 'NO_PHARMACY', 'الصيدلي بلا صيدلية لا يرى الطلبات');

r = await api('POST', '/portal/pharmacy', {
  token: pharmacist.token,
  body: {
    name: 'صيدلية الاختبار', licenseNumber: 'LIC-' + rnd(), phone: '+22220001111', district: 'تفرغ زينة',
    latitude: 18.0870, longitude: -15.9790, opensAt: '00:00', closesAt: '23:59', offersDelivery: true,
  },
});
check(r.status === 201 && r.data.pharmacy.isVerified === false, 'تسجيل صيدلية (غير موثّقة)');
const pharmacyId = r.data.pharmacy.id;

r = await api('GET', '/portal/requests', { token: pharmacist.token });
check(r.status === 403 && r.data.code === 'NOT_VERIFIED', 'الصيدلية غير الموثّقة محجوبة');

r = await api('POST', `/admin/pharmacies/${pharmacyId}`, { token: admin.token, body: { isVerified: true } });
check(r.status === 200, 'المشرف يوثّق الصيدلية');

r = await api('POST', `/admin/pharmacies/${pharmacyId}`, { token: patient.token, body: { isVerified: true } });
check(r.status === 403, 'المريض لا يصل إلى لوحة الإدارة');

// --- اتصال لحظي للصيدلية والمريض ---
const events = [];
const listen = (token, tag) => new Promise((resolve) => {
  const s = io(BASE, { auth: { token }, transports: ['websocket'] });
  s.onAny((ev, payload) => events.push({ tag, ev, payload }));
  s.on('connect', () => resolve(s));
});
const sPh = await listen(pharmacist.token, 'pharmacy');
const sPa = await listen(patient.token, 'patient');

// --- الأدوية الممنوعة ---
r = await api('POST', '/requests', { token: patient.token, body: { queryText: 'أريد tramadol 50', lat: 18.086, lng: -15.978 } });
check(r.status === 422 && r.data.code === 'RESTRICTED', 'منع طلب دواء حساس (Tramadol)');

// --- رفع وصفة ---
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const fd = () => { const f = new FormData(); f.append('image', new Blob([png], { type: 'image/png' }), 'rx.png'); f.append('patientName', 'مريض تجريبي'); return f; };
r = await api('POST', '/prescriptions', { token: patient.token, form: fd() });
check(r.status === 201, 'رفع صورة وصفة');
const rxId = r.data.id;

// --- طلب دواء ---
r = await api('POST', '/requests', {
  token: patient.token,
  body: { queryText: 'Augmentin 1g', prescriptionId: rxId, lat: 18.086, lng: -15.978, radiusKm: 5 },
});
check(r.status === 201 && r.data.notifiedPharmacies >= 1, `إنشاء طلب وإشعار ${r.data.notifiedPharmacies} صيدليات`);
const requestId = r.data.id;

await new Promise((res) => setTimeout(res, 300));
check(events.some((e) => e.tag === 'pharmacy' && e.ev === 'request:new' && e.payload.requestId === requestId), 'الصيدلية استلمت إشعاراً لحظياً بالطلب');

r = await api('GET', '/portal/requests', { token: pharmacist.token });
check(r.data.some((x) => x.id === requestId), 'الطلب يظهر في لوحة الصيدلية');

r = await api('GET', `/prescriptions/${rxId}/image`, { token: pharmacist.token });
check(r.status === 200 && r.data.byteLength === png.length, 'الصيدلية القريبة ترى صورة الوصفة');

const stranger = await login('4' + rnd(), 'غريب');
r = await api('GET', `/prescriptions/${rxId}/image`, { token: stranger.token });
check(r.status === 403, 'مستخدم آخر لا يرى صورة الوصفة');

// --- رد الصيدلية ---
r = await api('POST', `/portal/requests/${requestId}/respond`, { token: pharmacist.token, body: { availability: 'available' } });
check(r.status === 400, 'السعر مطلوب عند التوفر');
r = await api('POST', `/portal/requests/${requestId}/respond`, {
  token: pharmacist.token, body: { availability: 'available', priceMru: 350, note: 'متوفر علبتان' },
});
check(r.status === 200, 'الصيدلية ترد: متوفر بسعر 350');

await new Promise((res) => setTimeout(res, 300));
check(events.some((e) => e.tag === 'patient' && e.ev === 'request:response'), 'المريض استلم الرد لحظياً');

r = await api('GET', `/requests/${requestId}`, { token: patient.token });
const resp = r.data.responses.find((x) => x.pharmacyId === pharmacyId);
check(resp && resp.priceMru === 350, 'المريض يرى الرد مع السعر والمسافة');

// --- الحجز ---
r = await api('POST', '/orders', { token: patient.token, body: { responseId: resp.id, fulfillment: 'delivery' } });
check(r.status === 400, 'التوصيل يتطلب عنواناً');
r = await api('POST', '/orders', {
  token: patient.token, body: { responseId: resp.id, fulfillment: 'pickup', paymentMethod: 'cash' },
});
check(r.status === 201 && /^\d{4}$/.test(r.data.handoverCode), 'حجز الدواء والحصول على رمز التسليم');
const orderId = r.data.id;
const code = r.data.handoverCode;

r = await api('POST', '/orders', { token: patient.token, body: { responseId: resp.id } });
check(r.status === 400, 'منع حجز مكرر لنفس الطلب');

r = await api('GET', `/portal/orders/${orderId}`, { token: pharmacist.token });
check(r.status === 200 && !('handoverCode' in r.data) && !('handover_code' in r.data), 'رمز التسليم لا يظهر للصيدلية');

r = await api('POST', `/portal/orders/${orderId}/status`, { token: pharmacist.token, body: { status: 'ready' } });
check(r.status === 400, 'لا يمكن القفز من pending إلى ready');
await api('POST', `/portal/orders/${orderId}/status`, { token: pharmacist.token, body: { status: 'confirmed' } });
r = await api('POST', `/portal/orders/${orderId}/status`, { token: pharmacist.token, body: { status: 'ready' } });
check(r.status === 200, 'الصيدلية: تأكيد ← جاهز');

const wrongCode = code === '1234' ? '4321' : '1234';
r = await api('POST', `/portal/orders/${orderId}/complete`, { token: pharmacist.token, body: { code: wrongCode, originalRxChecked: true } });
check(r.status === 400, 'رفض رمز تسليم خاطئ');
r = await api('POST', `/portal/orders/${orderId}/complete`, { token: pharmacist.token, body: { code, originalRxChecked: false } });
check(r.status === 400, 'التسليم يتطلب التحقق من الوصفة الأصلية');
r = await api('POST', `/portal/orders/${orderId}/complete`, { token: pharmacist.token, body: { code, originalRxChecked: true } });
check(r.status === 200, 'تسليم الدواء بالرمز الصحيح');

r = await api('GET', `/orders/${orderId}`, { token: patient.token });
check(r.data.status === 'completed' && r.data.paymentStatus === 'paid', 'الطلب مكتمل ومدفوع');

// --- منع إعادة استعمال الوصفة ---
r = await api('POST', '/requests', { token: patient.token, body: { prescriptionId: rxId } });
check(r.status === 400, 'لا يمكن استعمال وصفة صُرفت');
r = await api('POST', '/prescriptions', { token: stranger.token, form: fd() });
check(r.status === 201 && r.data.status === 'flagged', 'رفع نفس صورة الوصفة من حساب آخر ← مشبوهة');

r = await api('GET', '/admin/prescriptions/flagged', { token: admin.token });
check(r.data.some((x) => x.id === r.data[0].id), 'الوصفات المشبوهة تظهر للمشرف');

// --- المناوبة ---
const now = Date.now();
r = await api('POST', '/portal/shifts', {
  token: pharmacist.token, body: { startsAt: new Date(now - 3600e3).toISOString(), endsAt: new Date(now + 3600e3).toISOString() },
});
check(r.status === 201, 'إضافة مناوبة');
r = await api('GET', '/pharmacies?onDuty=1');
check(r.data.some((p) => p.id === pharmacyId && p.isOnDuty), 'الصيدلية تظهر في المناوبة الآن');

r = await api('GET', '/portal/stats', { token: pharmacist.token });
check(r.data.completedToday >= 1, 'إحصائيات الصيدلية');

sPh.close(); sPa.close();
console.log(`\n🎉 نجحت كل الاختبارات (${passed})`);
process.exit(0);
