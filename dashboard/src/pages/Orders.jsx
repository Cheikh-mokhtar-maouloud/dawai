import { useEffect, useState } from 'react';
import { api, fmtDate, fmtMru, ORDER_STATUS, PAYMENT, timeAgo } from '../api';
import { useAuth, beep } from '../auth';
import { Badge, Empty, ErrorText, Modal, useAction, useLoad } from '../ui';
import { PrescriptionModal } from './Requests';

export default function Orders() {
  const { socket } = useAuth();
  const [tab, setTab] = useState('active');
  const { data, error, loading, reload } = useLoad(() => api(`/portal/orders?status=${tab}`), [tab]);
  const [open, setOpen] = useState(null);

  useEffect(() => {
    if (!socket) return;
    const onNew = () => { beep(); reload(); };
    socket.on('order:new', onNew);
    socket.on('order:updated', reload);
    return () => { socket.off('order:new', onNew); socket.off('order:updated', reload); };
  }, [socket, reload]);

  return (
    <div>
      <div className="row-between">
        <h2>الحجوزات</h2>
        <div className="seg">
          <button className={tab === 'active' ? 'on' : ''} onClick={() => setTab('active')}>النشطة</button>
          <button className={tab === 'done' ? 'on' : ''} onClick={() => setTab('done')}>المنتهية</button>
        </div>
      </div>
      <ErrorText error={error} />
      {loading && <div className="spinner" />}
      {!loading && !data?.length && <Empty icon="🧾">لا توجد حجوزات {tab === 'active' ? 'نشطة' : 'منتهية'}.</Empty>}

      <table className="table">
        <thead>
          <tr><th>#</th><th>الدواء</th><th>المريض</th><th>النوع</th><th>المبلغ</th><th>الحالة</th><th>الوقت</th><th></th></tr>
        </thead>
        <tbody>
          {data?.map((o) => (
            <tr key={o.id} onClick={() => setOpen(o.id)} className="clickable">
              <td>{o.id}</td>
              <td>{o.queryText || 'وصفة'} {o.prescriptionFlag && '⚠️'}</td>
              <td>{o.patientName}</td>
              <td>{o.fulfillment === 'delivery' ? '🛵 توصيل' : '🏪 استلام'}</td>
              <td>{fmtMru(o.totalMru)}</td>
              <td><Badge tone={ORDER_STATUS[o.status].tone}>{ORDER_STATUS[o.status].label}</Badge></td>
              <td className="small">{timeAgo(o.createdAt)}</td>
              <td><button className="btn btn-sm">فتح</button></td>
            </tr>
          ))}
        </tbody>
      </table>

      {open && <OrderModal id={open} onClose={() => setOpen(null)} onChanged={reload} />}
    </div>
  );
}

function OrderModal({ id, onClose, onChanged }) {
  const { data: o, error, reload } = useLoad(() => api(`/portal/orders/${id}`), [id]);
  const [code, setCode] = useState('');
  const [rxChecked, setRxChecked] = useState(false);
  const [note, setNote] = useState('');
  const [fee, setFee] = useState('');
  const [showRx, setShowRx] = useState(false);
  const act = useAction();

  const setStatus = (status) =>
    act.run(async () => {
      await api(`/portal/orders/${id}/status`, {
        method: 'POST',
        body: { status, note: note || undefined, ...(fee !== '' ? { deliveryFeeMru: Number(fee) } : {}) },
      });
      setNote('');
      await reload();
      onChanged();
    }).catch(() => {});

  const complete = (e) => {
    e.preventDefault();
    act.run(async () => {
      await api(`/portal/orders/${id}/complete`, { method: 'POST', body: { code, originalRxChecked: rxChecked } });
      await reload();
      onChanged();
    }).catch(() => {});
  };

  const markPaid = () =>
    act.run(async () => { await api(`/portal/orders/${id}/paid`, { method: 'POST' }); await reload(); onChanged(); }).catch(() => {});

  if (!o) return <Modal title={`الحجز #${id}`} onClose={onClose}><ErrorText error={error} /><div className="spinner" /></Modal>;

  const st = ORDER_STATUS[o.status];
  const isDelivery = o.fulfillment === 'delivery';

  return (
    <Modal title={`الحجز #${o.id}`} onClose={onClose} wide>
      <div className="row-between">
        <Badge tone={st.tone}>{st.label}</Badge>
        <span className="small muted">{fmtDate(o.createdAt)}</span>
      </div>

      <dl className="dl">
        <dt>الدواء</dt><dd>{o.queryText || 'حسب الوصفة'} {o.responseNote && <span className="muted">({o.responseNote})</span>}</dd>
        <dt>المريض</dt><dd>{o.patientName} — <a dir="ltr" href={`tel:${o.patientPhone}`}>{o.patientPhone}</a></dd>
        <dt>النوع</dt><dd>{isDelivery ? '🛵 توصيل' : '🏪 استلام من الصيدلية'}</dd>
        {isDelivery && (
          <>
            <dt>العنوان</dt>
            <dd>
              {o.deliveryAddress}{' '}
              {o.deliveryLat && (
                <a target="_blank" rel="noreferrer" href={`https://maps.google.com/?q=${o.deliveryLat},${o.deliveryLng}`}>خريطة ↗</a>
              )}
            </dd>
          </>
        )}
        <dt>المبلغ</dt><dd>{fmtMru(o.totalMru)}{o.deliveryFeeMru != null && ` + توصيل ${fmtMru(o.deliveryFeeMru)}`}</dd>
        <dt>الدفع</dt>
        <dd>
          {PAYMENT[o.paymentMethod]} — {o.paymentStatus === 'paid' ? <Badge tone="ok">مدفوع</Badge> : <Badge tone="warn">غير مدفوع</Badge>}
          {o.paymentStatus !== 'paid' && o.paymentMethod !== 'cash' && !['cancelled', 'rejected'].includes(o.status) && (
            <button className="btn-link" onClick={markPaid}>تأكيد استلام الدفع</button>
          )}
        </dd>
        {o.prescriptionId && (
          <>
            <dt>الوصفة</dt>
            <dd>
              <button className="btn btn-outline btn-sm" onClick={() => setShowRx(true)}>📄 عرض الصورة</button>
              {o.prescriptionPatientName && <span className="small"> — باسم: {o.prescriptionPatientName}</span>}
            </dd>
          </>
        )}
      </dl>
      {o.prescriptionFlag && <div className="warn-box">⚠️ {o.prescriptionFlag}. تحقق جيداً من الوصفة الأصلية.</div>}

      {['pending', 'confirmed'].includes(o.status) && (
        <div className="actions">
          <input placeholder="ملاحظة للمريض (اختياري)" value={note} onChange={(e) => setNote(e.target.value)} />
          {o.status === 'confirmed' && isDelivery && (
            <input type="number" min="0" placeholder="رسوم التوصيل (أوقية)" value={fee} onChange={(e) => setFee(e.target.value)} />
          )}
          <div className="btn-row">
            {o.status === 'pending' && <button className="btn" disabled={act.busy} onClick={() => setStatus('confirmed')}>تأكيد الحجز</button>}
            {o.status === 'confirmed' && !isDelivery && <button className="btn" disabled={act.busy} onClick={() => setStatus('ready')}>الدواء جاهز</button>}
            {o.status === 'confirmed' && isDelivery && <button className="btn" disabled={act.busy} onClick={() => setStatus('out_for_delivery')}>خرج للتوصيل</button>}
            <button className="btn btn-danger" disabled={act.busy} onClick={() => setStatus('rejected')}>رفض</button>
          </div>
        </div>
      )}

      {['ready', 'out_for_delivery'].includes(o.status) && (
        <form className="handover" onSubmit={complete}>
          <h4>تسليم الدواء</h4>
          <p className="small muted">اطلب من المريض (أو من ينوب عنه) رمز التسليم الظاهر في تطبيقه.</p>
          <input dir="ltr" className="code-input" inputMode="numeric" maxLength={4} placeholder="••••"
                 value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} required />
          {o.prescriptionId && (
            <label className="check">
              <input type="checkbox" checked={rxChecked} onChange={(e) => setRxChecked(e.target.checked)} />
              رأيت الوصفة الأصلية الورقية وهي مطابقة للصورة
            </label>
          )}
          <button className="btn" disabled={act.busy || code.length !== 4 || (o.prescriptionId && !rxChecked)}>تأكيد التسليم</button>
        </form>
      )}

      <ErrorText error={act.error} />

      <h4>السجل</h4>
      <ul className="timeline">
        {o.events.filter((e) => e.status !== 'code_failed').map((e, i) => (
          <li key={i}><b>{ORDER_STATUS[e.status]?.label || e.status}</b> <span className="small muted">{fmtDate(e.createdAt)}</span>{e.note && ` — ${e.note}`}</li>
        ))}
      </ul>

      {showRx && <PrescriptionModal id={o.prescriptionId} onClose={() => setShowRx(false)} />}
    </Modal>
  );
}
