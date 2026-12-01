import { useEffect, useState } from 'react';
import { api, fetchImageUrl, fmtMru, timeAgo } from '../api';
import { useAuth, beep } from '../auth';
import { Badge, Empty, ErrorText, Modal, useAction, useLoad } from '../ui';

export default function Requests() {
  const { socket } = useAuth();
  const { data, error, loading, reload } = useLoad(() => api('/portal/requests'));
  const { data: stats, reload: reloadStats } = useLoad(() => api('/portal/stats'));
  const [rxView, setRxView] = useState(null);

  useEffect(() => {
    if (!socket) return;
    const onNew = () => { beep(); reload(); };
    const onOrder = () => { beep(); reloadStats(); };
    socket.on('request:new', onNew);
    socket.on('order:new', onOrder);
    return () => { socket.off('request:new', onNew); socket.off('order:new', onOrder); };
  }, [socket, reload, reloadStats]);

  // تحديث احتياطي كل 30 ثانية
  useEffect(() => {
    const t = setInterval(reload, 30000);
    return () => clearInterval(t);
  }, [reload]);

  const pending = data?.filter((r) => !r.myAvailability) || [];
  const answered = data?.filter((r) => r.myAvailability) || [];

  useEffect(() => {
    document.title = pending.length ? `(${pending.length}) دوائي` : 'دوائي — لوحة الصيدليات';
  }, [pending.length]);

  return (
    <div>
      {stats && (
        <div className="stats">
          <div className="stat"><b>{pending.length}</b><span>طلبات بانتظار ردك</span></div>
          <div className="stat"><b>{stats.activeOrders}</b><span>حجوزات نشطة</span></div>
          <div className="stat"><b>{stats.completedToday}</b><span>سُلّمت اليوم</span></div>
          <div className="stat"><b>{fmtMru(stats.revenue30d)}</b><span>مبيعات 30 يوماً</span></div>
        </div>
      )}

      <div className="row-between">
        <h2>طلبات المرضى القريبين</h2>
        <span className="live-dot" title="متصل لحظياً">{socket?.connected !== false ? '● مباشر' : '○'}</span>
      </div>
      <ErrorText error={error} />
      {loading && <div className="spinner" />}
      {!loading && !data?.length && <Empty icon="🔔">لا توجد طلبات الآن. ستصلك الطلبات الجديدة هنا مع تنبيه صوتي.</Empty>}

      <div className="cards">
        {pending.map((r) => <RequestCard key={r.id} r={r} onDone={reload} onViewRx={setRxView} />)}
      </div>

      {answered.length > 0 && (
        <>
          <h3 className="muted">رددت عليها ({answered.length})</h3>
          <div className="cards">
            {answered.map((r) => <RequestCard key={r.id} r={r} onDone={reload} onViewRx={setRxView} />)}
          </div>
        </>
      )}

      {rxView && <PrescriptionModal id={rxView} onClose={() => setRxView(null)} />}
    </div>
  );
}

function RequestCard({ r, onDone, onViewRx }) {
  const [editing, setEditing] = useState(!r.myAvailability);
  const [availability, setAvailability] = useState(r.myAvailability || 'available');
  const [price, setPrice] = useState(r.myPrice ?? '');
  const [note, setNote] = useState(r.myNote || '');
  const { busy, error, run } = useAction();

  const send = (e) => {
    e.preventDefault();
    run(async () => {
      await api(`/portal/requests/${r.id}/respond`, {
        method: 'POST',
        body: {
          availability,
          priceMru: availability === 'unavailable' ? null : Number(price),
          note: note || null,
        },
      });
      setEditing(false);
      onDone();
    }).catch(() => {});
  };

  const minutesLeft = Math.max(0, Math.round((new Date(r.expiresAt) - Date.now()) / 60000));

  return (
    <div className={`card req ${r.myAvailability ? 'req-done' : ''}`}>
      <div className="row-between">
        <div>
          <div className="req-title">{r.queryText || 'وصفة طبية (صورة)'}</div>
          <div className="small muted">
            {timeAgo(r.createdAt)} · على بعد {r.distanceKm} كم · ينتهي بعد {minutesLeft} د
          </div>
        </div>
        {r.prescriptionId && (
          <button className="btn btn-outline btn-sm" onClick={() => onViewRx(r.prescriptionId)}>📄 الوصفة</button>
        )}
      </div>

      {r.prescriptionFlag && <div className="warn-box">⚠️ وصفة مشبوهة: {r.prescriptionFlag}</div>}
      {r.patientName && <div className="small">اسم المريض في الوصفة: <b>{r.patientName}</b></div>}

      {!editing ? (
        <div className="row-between">
          <div>
            ردك:{' '}
            <Badge tone={r.myAvailability === 'unavailable' ? 'bad' : 'ok'}>
              {{ available: 'متوفر', partial: 'متوفر جزئياً', unavailable: 'غير متوفر' }[r.myAvailability]}
            </Badge>{' '}
            {r.myPrice != null && fmtMru(r.myPrice)} {r.myNote && <span className="muted small">— {r.myNote}</span>}
          </div>
          <button className="btn-link" onClick={() => setEditing(true)}>تعديل</button>
        </div>
      ) : (
        <form onSubmit={send} className="respond">
          <div className="seg">
            {[['available', 'متوفر ✓'], ['partial', 'جزئياً'], ['unavailable', 'غير متوفر ✕']].map(([v, l]) => (
              <button type="button" key={v} className={availability === v ? `on on-${v}` : ''} onClick={() => setAvailability(v)}>{l}</button>
            ))}
          </div>
          {availability !== 'unavailable' && (
            <input type="number" min="0" step="1" placeholder="السعر بالأوقية" value={price}
                   onChange={(e) => setPrice(e.target.value)} required />
          )}
          <input placeholder="ملاحظة (مثلاً: يوجد بديل ...)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={255} />
          <ErrorText error={error} />
          <button className="btn" disabled={busy}>{busy ? '...' : 'إرسال الرد'}</button>
        </form>
      )}
    </div>
  );
}

export function PrescriptionModal({ id, onClose }) {
  const [url, setUrl] = useState(null);
  const [err, setErr] = useState(null);
  useEffect(() => {
    let u;
    fetchImageUrl(`/prescriptions/${id}/image`).then((x) => { u = x; setUrl(x); }).catch((e) => setErr(e.message));
    return () => u && URL.revokeObjectURL(u);
  }, [id]);
  return (
    <Modal title={`الوصفة #${id}`} onClose={onClose} wide>
      <ErrorText error={err} />
      {!url && !err && <div className="spinner" />}
      {url && <img className="rx-img" src={url} alt="صورة الوصفة" />}
      <p className="small muted">تحقق من: الختم، توقيع الطبيب، التاريخ، اسم المريض. الوصفة الأصلية مطلوبة عند التسليم.</p>
    </Modal>
  );
}
