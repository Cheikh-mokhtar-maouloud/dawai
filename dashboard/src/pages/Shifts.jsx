import { useState } from 'react';
import { api, fmtDate } from '../api';
import { Badge, Empty, ErrorText, useAction, useLoad } from '../ui';

const toLocalInput = (d) => {
  const x = new Date(d);
  x.setMinutes(x.getMinutes() - x.getTimezoneOffset());
  return x.toISOString().slice(0, 16);
};

export default function Shifts() {
  const { data, error, reload } = useLoad(() => api('/portal/shifts'));
  const tonight = new Date(); tonight.setHours(20, 0, 0, 0);
  const tomorrow = new Date(tonight); tomorrow.setDate(tomorrow.getDate() + 1); tomorrow.setHours(8);
  const [startsAt, setStartsAt] = useState(toLocalInput(tonight));
  const [endsAt, setEndsAt] = useState(toLocalInput(tomorrow));
  const act = useAction();

  const add = (e) => {
    e.preventDefault();
    act.run(async () => {
      await api('/portal/shifts', {
        method: 'POST',
        body: { startsAt: new Date(startsAt).toISOString(), endsAt: new Date(endsAt).toISOString() },
      });
      reload();
    }).catch(() => {});
  };
  const remove = (id) => act.run(async () => { await api(`/portal/shifts/${id}`, { method: 'DELETE' }); reload(); }).catch(() => {});
  const now = Date.now();

  return (
    <div className="narrow">
      <h2>المناوبة</h2>
      <p className="muted">أثناء المناوبة تظهر صيدليتك في قائمة "الصيدليات المناوبة" في التطبيق، وتصلك الطلبات حتى خارج أوقات الدوام.</p>

      <form className="card" onSubmit={add}>
        <div className="grid2">
          <label>من<input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} required /></label>
          <label>إلى<input type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} required /></label>
        </div>
        <ErrorText error={act.error} />
        <button className="btn" disabled={act.busy}>إضافة مناوبة</button>
      </form>

      <ErrorText error={error} />
      {data && !data.length && <Empty icon="🌙">لا توجد مناوبات قادمة.</Empty>}
      <ul className="list">
        {data?.map((s) => {
          const active = new Date(s.startsAt) <= now && new Date(s.endsAt) >= now;
          const past = new Date(s.endsAt) < now;
          return (
            <li key={s.id} className="row-between">
              <span>
                {active && <Badge tone="ok">جارية الآن</Badge>} {past && <Badge>انتهت</Badge>}{' '}
                {fmtDate(s.startsAt)} ← {fmtDate(s.endsAt)}
              </span>
              {!past && <button className="btn-link danger" onClick={() => remove(s.id)}>حذف</button>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
