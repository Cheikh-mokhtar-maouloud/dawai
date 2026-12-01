import { useCallback, useEffect, useState } from 'react';
import { Alert, Modal, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '../../lib/api';
import { useSocketEvent } from '../../lib/auth';
import { getMyLocation } from '../../lib/location';
import {
  AVAIL, Badge, Btn, C, Chip, Empty, ErrorBox, Input, Loading, Muted, PAYMENT, ROW, s, T,
  call, directions, fmtKm, fmtMru, whatsapp,
} from '../../lib/ui';

export default function RequestScreen() {
  const { id } = useLocalSearchParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [booking, setBooking] = useState(null);

  const load = useCallback(async () => {
    try { setData(await api(`/requests/${id}`)); setError(null); } catch (e) { setError(e.message); }
  }, [id]);

  useEffect(() => { load(); }, [load]);
  // تحديث لحظي عند وصول رد جديد + تحديث احتياطي كل 20 ثانية
  useSocketEvent('request:response', useCallback((p) => { if (String(p.requestId) === String(id)) load(); }, [id, load]));
  useEffect(() => {
    if (data?.status !== 'open') return;
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, [data?.status, load]);

  const close = () => Alert.alert('إغلاق الطلب', 'لن تصلك ردود جديدة. متأكد؟', [
    { text: 'لا' },
    { text: 'نعم، أغلق', style: 'destructive', onPress: async () => { await api(`/requests/${id}/close`, { method: 'POST' }).catch(() => {}); load(); } },
  ]);

  if (!data) return <View style={s.screen}>{error ? <View style={s.pad}><ErrorBox error={error} /></View> : <Loading />}</View>;

  const minutesLeft = Math.max(0, Math.round((new Date(data.expiresAt) - Date.now()) / 60000));
  const available = data.responses.filter((r) => r.availability !== 'unavailable');
  const unavailable = data.responses.filter((r) => r.availability === 'unavailable');

  return (
    <ScrollView
      style={s.screen}
      contentContainerStyle={s.pad}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
    >
      <View style={s.card}>
        <T style={{ fontSize: 20, fontWeight: '700' }}>{data.queryText || '📄 وصفة طبية'}</T>
        {data.queryText && data.prescriptionId && <Muted>📄 مع صورة الوصفة</Muted>}
        <View style={s.row}>
          <Badge tone={data.status === 'open' ? 'info' : 'muted'}>
            {data.status === 'open' ? `مفتوح · ينتهي بعد ${minutesLeft} د` : data.status === 'closed' ? 'مغلق' : 'انتهت المدة'}
          </Badge>
        </View>
        {data.activeOrder && (
          <Btn title="عرض حجزك ←" onPress={() => router.push(`/order/${data.activeOrder.id}`)} />
        )}
      </View>

      {data.status === 'open' && data.responses.length === 0 && (
        <Empty icon="⏳" text="أرسلنا طلبك إلى الصيدليات القريبة. ستظهر الردود هنا فور وصولها." />
      )}

      {available.length > 0 && <T style={{ fontWeight: '700' }}>✅ متوفر في {available.length} صيدلية</T>}
      {available.map((r) => (
        <ResponseCard key={r.id} r={r} canBook={data.status === 'open' && !data.activeOrder} onBook={() => setBooking(r)} />
      ))}

      {unavailable.length > 0 && <Muted style={{ marginTop: 6 }}>غير متوفر في: {unavailable.map((r) => r.pharmacyName).join('، ')}</Muted>}

      {data.status === 'open' && !data.activeOrder && <Btn title="إغلاق الطلب" variant="outline" onPress={close} />}

      {booking && (
        <BookingModal
          r={booking}
          onClose={() => setBooking(null)}
          onDone={(orderId) => { setBooking(null); router.replace(`/order/${orderId}`); }}
        />
      )}
    </ScrollView>
  );
}

function ResponseCard({ r, canBook, onBook }) {
  const a = AVAIL[r.availability];
  return (
    <View style={s.card}>
      <View style={s.between}>
        <T style={{ fontWeight: '700', flex: 1 }}>{r.pharmacyName}</T>
        <Badge tone={a.tone}>{a.label}</Badge>
      </View>
      <View style={s.between}>
        <Muted>📍 {r.district}{r.addressHint ? ` · ${r.addressHint}` : ''} · {fmtKm(r.distanceKm)}</Muted>
      </View>
      <Text style={{ fontSize: 20, fontWeight: '800', color: C.brandDark, textAlign: 'right' }}>{fmtMru(r.priceMru)}</Text>
      {r.note && <Muted>💬 {r.note}</Muted>}
      {r.offersDelivery && <Muted>🛵 يوفر التوصيل</Muted>}
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        <Btn small variant="outline" title="📞 اتصال" onPress={() => call(r.phone)} />
        {r.whatsapp && <Btn small variant="outline" title="واتساب" onPress={() => whatsapp(r.whatsapp)} />}
        <Btn small variant="outline" title="🧭 الطريق" onPress={() => directions(r.latitude, r.longitude)} />
        {canBook && <Btn small title="احجز" onPress={onBook} style={{ flexGrow: 1 }} />}
      </View>
    </View>
  );
}

function BookingModal({ r, onClose, onDone }) {
  const [fulfillment, setFulfillment] = useState('pickup');
  const [address, setAddress] = useState('');
  const [payment, setPayment] = useState('cash');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const book = async () => {
    setBusy(true); setError(null);
    try {
      let loc = {};
      if (fulfillment === 'delivery') {
        const l = await getMyLocation();
        if (!l.approximate) loc = { deliveryLat: l.lat, deliveryLng: l.lng };
      }
      const o = await api('/orders', {
        method: 'POST',
        body: { responseId: r.id, fulfillment, paymentMethod: payment, ...(fulfillment === 'delivery' ? { deliveryAddress: address.trim(), ...loc } : {}) },
      });
      onDone(o.id);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={s.screen}>
        <ScrollView contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
          <View style={s.between}>
            <T style={{ fontSize: 20, fontWeight: '700' }}>حجز الدواء</T>
            <Pressable onPress={onClose}><Text style={{ fontSize: 22, color: C.muted }}>✕</Text></Pressable>
          </View>
          <View style={s.card}>
            <T style={{ fontWeight: '700' }}>{r.pharmacyName}</T>
            <T>{fmtMru(r.priceMru)}</T>
            {r.note && <Muted>💬 {r.note}</Muted>}
          </View>

          <T style={{ fontWeight: '700' }}>طريقة الاستلام</T>
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            <Chip label="🏪 أستلم من الصيدلية" on={fulfillment === 'pickup'} onPress={() => setFulfillment('pickup')} />
            {r.offersDelivery && <Chip label="🛵 توصيل" on={fulfillment === 'delivery'} onPress={() => setFulfillment('delivery')} />}
          </View>
          {fulfillment === 'delivery' && (
            <>
              <Input value={address} onChangeText={setAddress} placeholder="العنوان: الحي، أقرب معلم (مسجد، صيدلية…)" multiline />
              <Muted>سنرسل موقعك الحالي أيضاً لعامل التوصيل. رسوم التوصيل تحددها الصيدلية.</Muted>
            </>
          )}

          <T style={{ fontWeight: '700' }}>الدفع</T>
          <View style={[s.row, { flexWrap: 'wrap', flexDirection: ROW }]}>
            {Object.entries(PAYMENT).map(([k, l]) => <Chip key={k} label={l} on={payment === k} onPress={() => setPayment(k)} />)}
          </View>
          {payment !== 'cash' && <Muted>ادفع للصيدلية عبر التطبيق المختار عند التأكيد، وستؤكد الصيدلية استلام المبلغ.</Muted>}

          <View style={[s.card, { backgroundColor: C.warnSoft, borderColor: C.warnSoft }]}>
            <T style={{ color: C.warn, fontWeight: '700' }}>عند الاستلام</T>
            <Muted style={{ color: C.warn }}>ستحصل على رمز تسليم من 4 أرقام. أعطه للصيدلي مع الوصفة الأصلية الورقية (إن وُجدت). يمكن لأحد أفراد عائلتك الاستلام عنك بالرمز والوصفة.</Muted>
          </View>

          <ErrorBox error={error} />
          <Btn title="تأكيد الحجز" onPress={book} loading={busy} disabled={fulfillment === 'delivery' && address.trim().length < 5} />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
