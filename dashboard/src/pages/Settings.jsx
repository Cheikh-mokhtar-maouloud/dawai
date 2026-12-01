import { useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { Badge, ErrorText, useAction, useLoad } from '../ui';
import PharmacyForm from './PharmacyForm';

const ROLE = { owner: 'المالك', pharmacist: 'صيدلي', assistant: 'مساعد' };

export default function Settings() {
  const { pharmacy } = useAuth();
  const isOwner = pharmacy.staffRole === 'owner';
  const { data: staff, reload } = useLoad(() => api('/portal/staff'));
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState('pharmacist');
  const act = useAction();

  const add = (e) => {
    e.preventDefault();
    act.run(async () => {
      const p = phone.replace(/\s/g, '');
      await api('/portal/staff', { method: 'POST', body: { phone: p.startsWith('+') ? p : `+222${p}`, staffRole: role } });
      setPhone('');
      reload();
    }).catch(() => {});
  };
  const remove = (id) => act.run(async () => { await api(`/portal/staff/${id}`, { method: 'DELETE' }); reload(); }).catch(() => {});

  return (
    <div className="narrow">
      <h2>بيانات الصيدلية</h2>
      {isOwner ? (
        <div className="card"><PharmacyForm existing={pharmacy} /></div>
      ) : (
        <p className="muted">فقط مالك الصيدلية يستطيع تعديل البيانات.</p>
      )}

      <h2>الموظفون</h2>
      <div className="card">
        <ul className="list">
          {staff?.map((s) => (
            <li key={s.id} className="row-between">
              <span>{s.fullName} <span dir="ltr" className="muted small">{s.phone}</span> <Badge>{ROLE[s.staffRole]}</Badge></span>
              {isOwner && s.staffRole !== 'owner' && <button className="btn-link danger" onClick={() => remove(s.id)}>إزالة</button>}
            </li>
          ))}
        </ul>
        {isOwner && (
          <form onSubmit={add} className="inline-form">
            <input dir="ltr" placeholder="رقم هاتف الموظف" value={phone} onChange={(e) => setPhone(e.target.value)} required />
            <select value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="pharmacist">صيدلي</option>
              <option value="assistant">مساعد</option>
            </select>
            <button className="btn" disabled={act.busy}>إضافة</button>
          </form>
        )}
        <p className="small muted">يجب أن يسجّل الموظف دخوله إلى اللوحة مرة واحدة برقمه قبل إضافته.</p>
        <ErrorText error={act.error} />
      </div>
    </div>
  );
}
