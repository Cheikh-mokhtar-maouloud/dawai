import { useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { ErrorText, useAction } from '../ui';

const DISTRICTS = ['تفرغ زينة', 'لكصر', 'السبخة', 'الميناء', 'عرفات', 'دار النعيم', 'تيارت', 'توجنين', 'الرياض'];

/** تسجيل صيدلية جديدة، أو تعديل بياناتها إذا مُرّرت existing */
export default function PharmacyForm({ existing, onSaved }) {
  const { setPharmacy } = useAuth();
  const [f, setF] = useState(() => ({
    name: existing?.name || '',
    licenseNumber: existing?.licenseNumber || '',
    phone: existing?.phone || '',
    whatsapp: existing?.whatsapp || '',
    district: existing?.district || DISTRICTS[0],
    addressHint: existing?.addressHint || '',
    latitude: existing?.latitude ?? '',
    longitude: existing?.longitude ?? '',
    opensAt: existing?.opensAt || '08:00',
    closesAt: existing?.closesAt || '23:00',
    offersDelivery: existing?.offersDelivery || false,
  }));
  const { busy, error, setError, run } = useAction();
  const [saved, setSaved] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  const useMyLocation = () => {
    if (!navigator.geolocation) return setError('المتصفح لا يدعم تحديد الموقع');
    navigator.geolocation.getCurrentPosition(
      (p) => setF((x) => ({ ...x, latitude: +p.coords.latitude.toFixed(6), longitude: +p.coords.longitude.toFixed(6) })),
      () => setError('تعذّر تحديد الموقع. اسمح للمتصفح بالوصول إلى الموقع، أو أدخل الإحداثيات يدوياً'),
      { enableHighAccuracy: true, timeout: 15000 }
    );
  };

  const submit = (e) => {
    e.preventDefault();
    setSaved(false);
    run(async () => {
      const body = {
        ...f,
        latitude: Number(f.latitude),
        longitude: Number(f.longitude),
        whatsapp: f.whatsapp || null,
        addressHint: f.addressHint || null,
      };
      if (existing) delete body.licenseNumber;
      const r = await api('/portal/pharmacy', { method: existing ? 'PUT' : 'POST', body });
      setPharmacy(r.pharmacy);
      setSaved(true);
      onSaved?.(r.pharmacy);
    }).catch(() => {});
  };

  const hasLoc = f.latitude !== '' && f.longitude !== '';

  return (
    <form className={existing ? '' : 'card narrow'} onSubmit={submit}>
      {!existing && (
        <>
          <h2>تسجيل صيدليتك</h2>
          <p className="muted">بعد التسجيل تراجع الإدارة رقم الترخيص، ثم تبدأ باستقبال الطلبات.</p>
        </>
      )}
      <div className="grid2">
        <label>اسم الصيدلية<input value={f.name} onChange={set('name')} required minLength={3} /></label>
        <label>رقم الترخيص
          <input value={f.licenseNumber} onChange={set('licenseNumber')} required disabled={!!existing} />
        </label>
        <label>الهاتف<input dir="ltr" value={f.phone} onChange={set('phone')} required /></label>
        <label>واتساب (اختياري)<input dir="ltr" value={f.whatsapp} onChange={set('whatsapp')} /></label>
        <label>المقاطعة
          <select value={f.district} onChange={set('district')}>
            {DISTRICTS.map((d) => <option key={d}>{d}</option>)}
          </select>
        </label>
        <label>وصف المكان<input placeholder="قرب مسجد ..." value={f.addressHint} onChange={set('addressHint')} /></label>
        <label>يفتح الساعة<input type="time" value={f.opensAt} onChange={set('opensAt')} /></label>
        <label>يغلق الساعة<input type="time" value={f.closesAt} onChange={set('closesAt')} /></label>
      </div>

      <fieldset>
        <legend>موقع الصيدلية على الخريطة</legend>
        <p className="small muted">افتح هذه الصفحة من داخل الصيدلية واضغط الزر، أو انسخ الإحداثيات من خرائط Google.</p>
        <button type="button" className="btn btn-outline" onClick={useMyLocation}>📍 استعمل موقعي الحالي</button>
        <div className="grid2">
          <label>خط العرض (Latitude)<input dir="ltr" type="number" step="any" value={f.latitude} onChange={set('latitude')} required /></label>
          <label>خط الطول (Longitude)<input dir="ltr" type="number" step="any" value={f.longitude} onChange={set('longitude')} required /></label>
        </div>
        {hasLoc && (
          <a className="small" target="_blank" rel="noreferrer"
             href={`https://www.openstreetmap.org/?mlat=${f.latitude}&mlon=${f.longitude}#map=17/${f.latitude}/${f.longitude}`}>
            تحقق من الموقع على الخريطة ↗
          </a>
        )}
      </fieldset>

      <label className="check">
        <input type="checkbox" checked={f.offersDelivery} onChange={set('offersDelivery')} /> نوفر خدمة التوصيل
      </label>

      <ErrorText error={error} />
      {saved && existing && <p className="success">✓ حُفظت التعديلات</p>}
      <button className="btn" disabled={busy}>{busy ? '...' : existing ? 'حفظ التعديلات' : 'تسجيل الصيدلية'}</button>
    </form>
  );
}
