import { useState } from 'react';
import { api, fmtDate } from '../api';
import { Badge, Empty, ErrorText, Modal, useAction, useLoad } from '../ui';
import { PrescriptionModal } from './Requests';

const TABS = [
  ['pharmacies', 'الصيدليات'],
  ['medicines', 'الأدوية'],
  ['doctors', 'الأطباء'],
  ['flagged', 'وصفات مشبوهة'],
  ['users', 'المستخدمون'],
];

export default function Admin() {
  const [tab, setTab] = useState('pharmacies');
  const { data: s } = useLoad(() => api('/admin/stats'), [tab]);
  return (
    <div>
      <h2>لوحة الإدارة</h2>
      {s && (
        <div className="stats">
          <div className="stat"><b>{s.patients}</b><span>مريض مسجّل</span></div>
          <div className="stat"><b>{s.pharmacies}</b><span>صيدلية موثّقة</span></div>
          <div className="stat"><b>{s.pendingPharmacies}</b><span>بانتظار التحقق</span></div>
          <div className="stat"><b>{s.requestsToday}</b><span>طلبات اليوم</span></div>
          <div className="stat"><b>{s.completedOrders}</b><span>حجوزات مكتملة</span></div>
          <div className="stat"><b>{s.flaggedPrescriptions}</b><span>وصفات مشبوهة</span></div>
        </div>
      )}
      <div className="tabs">
        {TABS.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab === 'pharmacies' && <Pharmacies />}
      {tab === 'medicines' && <Medicines />}
      {tab === 'doctors' && <Doctors />}
      {tab === 'flagged' && <Flagged />}
      {tab === 'users' && <Users />}
    </div>
  );
}

function Pharmacies() {
  const [filter, setFilter] = useState('0');
  const { data, error, reload } = useLoad(() => api(`/admin/pharmacies?verified=${filter}`), [filter]);
  const act = useAction();
  const update = (id, body) => act.run(async () => { await api(`/admin/pharmacies/${id}`, { method: 'POST', body }); reload(); }).catch(() => {});

  return (
    <div>
      <div className="seg">
        <button className={filter === '0' ? 'on' : ''} onClick={() => setFilter('0')}>بانتظار التحقق</button>
        <button className={filter === '1' ? 'on' : ''} onClick={() => setFilter('1')}>الموثّقة</button>
        <button className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>الكل</button>
      </div>
      <ErrorText error={error || act.error} />
      {data && !data.length && <Empty>لا توجد صيدليات هنا.</Empty>}
      <table className="table">
        <thead><tr><th>الصيدلية</th><th>الترخيص</th><th>المقاطعة</th><th>المالك</th><th>الحالة</th><th></th></tr></thead>
        <tbody>
          {data?.map((p) => (
            <tr key={p.id}>
              <td>
                <b>{p.name}</b><br />
                <a className="small" target="_blank" rel="noreferrer" href={`https://maps.google.com/?q=${p.latitude},${p.longitude}`}>الموقع ↗</a>
              </td>
              <td dir="ltr">{p.licenseNumber}</td>
              <td>{p.district}</td>
              <td>{p.ownerName || '—'}<br /><span dir="ltr" className="small muted">{p.ownerPhone}</span></td>
              <td>
                {p.isVerified ? <Badge tone="ok">موثّقة</Badge> : <Badge tone="warn">بانتظار</Badge>}{' '}
                {!p.isActive && <Badge tone="bad">موقوفة</Badge>}
              </td>
              <td className="btn-row">
                {!p.isVerified && <button className="btn btn-sm" onClick={() => update(p.id, { isVerified: true })}>توثيق</button>}
                {!!p.isVerified && <button className="btn btn-outline btn-sm" onClick={() => update(p.id, { isVerified: false })}>إلغاء التوثيق</button>}
                <button className="btn-link danger" onClick={() => update(p.id, { isActive: !p.isActive })}>{p.isActive ? 'إيقاف' : 'تفعيل'}</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Medicines() {
  const [q, setQ] = useState('');
  const { data, reload } = useLoad(() => api(`/admin/medicines${q ? `?q=${encodeURIComponent(q)}` : ''}`), [q]);
  const [edit, setEdit] = useState(null);

  return (
    <div>
      <div className="row-between">
        <input placeholder="بحث..." value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn" onClick={() => setEdit({})}>+ دواء جديد</button>
      </div>
      <p className="small muted">الأدوية "الممنوعة" لا يمكن طلبها عبر التطبيق، وتُصرف فقط بالحضور مع الوصفة وبطاقة التعريف.</p>
      <table className="table">
        <thead><tr><th>الاسم التجاري</th><th>المادة الفعالة</th><th>الشكل</th><th>بوصفة</th><th>ممنوع</th><th></th></tr></thead>
        <tbody>
          {data?.map((m) => (
            <tr key={m.id}>
              <td><b>{m.brandName}</b> {m.strength}</td>
              <td>{m.genericName}</td>
              <td>{m.form}</td>
              <td>{m.requiresPrescription ? '✓' : ''}</td>
              <td>{m.isRestricted ? <Badge tone="bad">ممنوع</Badge> : ''}</td>
              <td><button className="btn-link" onClick={() => setEdit(m)}>تعديل</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {edit && <MedicineModal m={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
    </div>
  );
}

function MedicineModal({ m, onClose, onSaved }) {
  const [f, setF] = useState({
    brandName: m.brandName || '', genericName: m.genericName || '', form: m.form || '', strength: m.strength || '',
    requiresPrescription: !!m.requiresPrescription, isRestricted: !!m.isRestricted,
  });
  const act = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const save = (e) => {
    e.preventDefault();
    act.run(async () => {
      await api(m.id ? `/admin/medicines/${m.id}` : '/admin/medicines', { method: m.id ? 'PUT' : 'POST', body: f });
      onSaved();
    }).catch(() => {});
  };
  return (
    <Modal title={m.id ? 'تعديل دواء' : 'دواء جديد'} onClose={onClose}>
      <form onSubmit={save}>
        <div className="grid2">
          <label>الاسم التجاري<input dir="ltr" value={f.brandName} onChange={set('brandName')} required /></label>
          <label>المادة الفعالة<input dir="ltr" value={f.genericName} onChange={set('genericName')} /></label>
          <label>الشكل<input value={f.form} onChange={set('form')} /></label>
          <label>التركيز<input dir="ltr" value={f.strength} onChange={set('strength')} /></label>
        </div>
        <label className="check"><input type="checkbox" checked={f.requiresPrescription} onChange={set('requiresPrescription')} /> يتطلب وصفة</label>
        <label className="check"><input type="checkbox" checked={f.isRestricted} onChange={set('isRestricted')} /> ممنوع طلبه عبر التطبيق</label>
        <ErrorText error={act.error} />
        <button className="btn" disabled={act.busy}>حفظ</button>
      </form>
    </Modal>
  );
}

function Doctors() {
  const { data, reload } = useLoad(() => api('/admin/doctors'));
  const [edit, setEdit] = useState(null);
  return (
    <div>
      <div className="row-between">
        <span className="muted small">دليل الأطباء يساعد الصيادلة على التحقق من الوصفات.</span>
        <button className="btn" onClick={() => setEdit({})}>+ طبيب جديد</button>
      </div>
      <table className="table">
        <thead><tr><th>الاسم</th><th>التخصص</th><th>رقم الهيئة</th><th>العيادة</th><th>الهاتف</th><th></th><th></th></tr></thead>
        <tbody>
          {data?.map((d) => (
            <tr key={d.id}>
              <td><b>{d.fullName}</b></td>
              <td>{d.specialty}</td>
              <td dir="ltr">{d.orderNumber}</td>
              <td>{d.clinicName} <span className="small muted">{d.district}</span></td>
              <td dir="ltr">{d.clinicPhone}</td>
              <td>{d.isVerified ? <Badge tone="ok">موثّق</Badge> : <Badge tone="warn">غير موثّق</Badge>}</td>
              <td><button className="btn-link" onClick={() => setEdit(d)}>تعديل</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {edit && <DoctorModal d={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
    </div>
  );
}

function DoctorModal({ d, onClose, onSaved }) {
  const [f, setF] = useState({
    fullName: d.fullName || '', specialty: d.specialty || '', orderNumber: d.orderNumber || '',
    clinicName: d.clinicName || '', clinicPhone: d.clinicPhone || '', district: d.district || '',
    isVerified: d.id ? !!d.isVerified : true,
  });
  const act = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const save = (e) => {
    e.preventDefault();
    act.run(async () => {
      await api(d.id ? `/admin/doctors/${d.id}` : '/admin/doctors', { method: d.id ? 'PUT' : 'POST', body: f });
      onSaved();
    }).catch(() => {});
  };
  return (
    <Modal title={d.id ? 'تعديل طبيب' : 'طبيب جديد'} onClose={onClose}>
      <form onSubmit={save}>
        <div className="grid2">
          <label>الاسم<input value={f.fullName} onChange={set('fullName')} required /></label>
          <label>التخصص<input value={f.specialty} onChange={set('specialty')} required /></label>
          <label>رقم الهيئة<input dir="ltr" value={f.orderNumber} onChange={set('orderNumber')} /></label>
          <label>العيادة<input value={f.clinicName} onChange={set('clinicName')} /></label>
          <label>هاتف العيادة<input dir="ltr" value={f.clinicPhone} onChange={set('clinicPhone')} /></label>
          <label>المقاطعة<input value={f.district} onChange={set('district')} /></label>
        </div>
        <label className="check"><input type="checkbox" checked={f.isVerified} onChange={set('isVerified')} /> موثّق (يظهر في التطبيق)</label>
        <ErrorText error={act.error} />
        <button className="btn" disabled={act.busy}>حفظ</button>
      </form>
    </Modal>
  );
}

function Flagged() {
  const { data, reload } = useLoad(() => api('/admin/prescriptions/flagged'));
  const [view, setView] = useState(null);
  const act = useAction();
  const decide = (id, status) => act.run(async () => { await api(`/admin/prescriptions/${id}`, { method: 'POST', body: { status } }); reload(); }).catch(() => {});
  return (
    <div>
      <p className="small muted">وصفات رُفعت صورتها نفسها من أكثر من حساب، أو صورة وصفة سبق صرفها.</p>
      {data && !data.length && <Empty icon="✅">لا توجد وصفات مشبوهة.</Empty>}
      <table className="table">
        <tbody>
          {data?.map((p) => (
            <tr key={p.id}>
              <td>#{p.id}</td>
              <td>{p.flagReason}</td>
              <td>{p.uploaderName} <span dir="ltr" className="small muted">{p.uploaderPhone}</span></td>
              <td className="small">{fmtDate(p.createdAt)}</td>
              <td className="btn-row">
                <button className="btn btn-outline btn-sm" onClick={() => setView(p.id)}>عرض</button>
                <button className="btn btn-sm" onClick={() => decide(p.id, 'active')}>سليمة</button>
                <button className="btn btn-danger btn-sm" onClick={() => decide(p.id, 'cancelled')}>إلغاء الوصفة</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {view && <PrescriptionModal id={view} onClose={() => setView(null)} />}
    </div>
  );
}

function Users() {
  const [q, setQ] = useState('');
  const { data, reload } = useLoad(() => api(`/admin/users${q ? `?q=${encodeURIComponent(q)}` : ''}`), [q]);
  const act = useAction();
  const toggle = (u) => act.run(async () => { await api(`/admin/users/${u.id}`, { method: 'POST', body: { isActive: !u.isActive } }); reload(); }).catch(() => {});
  const ROLE = { patient: 'مريض', pharmacist: 'صيدلي', doctor: 'طبيب', delivery: 'موصّل', admin: 'مشرف' };
  return (
    <div>
      <input placeholder="بحث بالاسم أو الرقم..." value={q} onChange={(e) => setQ(e.target.value)} />
      <table className="table">
        <thead><tr><th>الاسم</th><th>الهاتف</th><th>الدور</th><th>التسجيل</th><th></th></tr></thead>
        <tbody>
          {data?.map((u) => (
            <tr key={u.id}>
              <td>{u.fullName} {!u.isActive && <Badge tone="bad">موقوف</Badge>}</td>
              <td dir="ltr">{u.phone}</td>
              <td>{ROLE[u.role]}</td>
              <td className="small">{fmtDate(u.createdAt)}</td>
              <td>{u.role !== 'admin' && <button className="btn-link danger" onClick={() => toggle(u)}>{u.isActive ? 'إيقاف' : 'تفعيل'}</button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
