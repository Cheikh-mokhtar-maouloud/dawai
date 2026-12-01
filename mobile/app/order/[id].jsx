import { useCallback, useEffect, useState } from 'react';
import { Alert, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { api } from '../../lib/api';
import { useSocketEvent } from '../../lib/auth';
import {
  Badge, Btn, C, ErrorBox, Loading, Muted, ORDER_STATUS, PAYMENT, s, T,
  call, directions, fmtDate, fmtMru, whatsapp,
} from '../../lib/ui';

const STEPS_PICKUP = ['pending', 'confirmed', 'ready', 'completed'];
const STEPS_DELIVERY = ['pending', 'confirmed', 'out_for_delivery', 'completed'];

export default function OrderScreen() {
  const { id } = useLocalSearchParams();
  const [o, setO] = useState(null);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try { setO(await api(`/orders/${id}`)); setError(null); } catch (e) { setError(e.message); }
  }, [id]);
  useEffect(() => { load(); }, [load]);
  useSocketEvent('order:updated', useCallback((p) => { if (String(p.orderId) === String(id)) load(); }, [id, load]));

  const cancel = () => Alert.alert('إلغاء الحجز', 'متأكد من الإلغاء؟', [
    { text: 'لا' },
    {
      text: 'نعم، ألغِ', style: 'destructive',
      onPress: async () => { try { await api(`/orders/${id}/cancel`, { method: 'POST' }); load(); } catch (e) { Alert.alert('خطأ', e.message); } },
    },
  ]);

  if (!o) return <View style={s.screen}>{error ? <View style={s.pad}><ErrorBox error={error} /></View> : <Loading />}</View>;

  const st = ORDER_STATUS[o.status];
  const active = !['completed', 'cancelled', 'rejected'].includes(o.status);
  const steps = o.fulfillment === 'delivery' ? STEPS_DELIVERY : STEPS_PICKUP;
  const stepIdx = steps.indexOf(o.status);
  const lastNote = [...o.events].reverse().find((e) => e.note)?.note;

  return (
    <ScrollView
      style={s.screen}
      contentContainerStyle={s.pad}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
    >
      <View style={[s.card, { alignItems: 'center' }]}>
        <Badge tone={st.tone}>{st.label}</Badge>
        {active ? (
          <>
            <Muted style={{ textAlign: 'center', marginTop: 6 }}>رمز التسليم — أعطه للصيدلي عند الاستلام</Muted>
            <Text style={{ fontSize: 54, fontWeight: '800', letterSpacing: 16, color: C.brandDark, writingDirection: 'ltr' }}>{o.handoverCode}</Text>
            {o.prescriptionId && <Muted style={{ textAlign: 'center' }}>📄 لا تنسَ الوصفة الأصلية الورقية</Muted>}
          </>
        ) : o.status === 'completed' ? (
          <T style={{ textAlign: 'center', marginTop: 6 }}>تم التسليم {fmtDate(o.completedAt)} — شفاك الله 🤲</T>
        ) : null}
        {lastNote && <Muted style={{ textAlign: 'center' }}>💬 {lastNote}</Muted>}
      </View>

      {active && stepIdx >= 0 && (
        <View style={[s.card, { gap: 10 }]}>
          {steps.map((k, i) => (
            <View key={k} style={s.row}>
              <View style={{ width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: i <= stepIdx ? C.brand : C.border }}>
                <Text style={{ color: '#fff', fontSize: 12 }}>{i < stepIdx ? '✓' : i + 1}</Text>
              </View>
              <T style={{ color: i <= stepIdx ? C.text : C.muted, fontWeight: i === stepIdx ? '700' : '400' }}>{ORDER_STATUS[k].label}</T>
            </View>
          ))}
        </View>
      )}

      <View style={s.card}>
        <T style={{ fontWeight: '700' }}>{o.pharmacyName}</T>
        <Muted>📍 {o.district}{o.addressHint ? ` · ${o.addressHint}` : ''}</Muted>
        <View style={s.between}><Muted>الدواء</Muted><T>{o.queryText || 'حسب الوصفة'}</T></View>
        <View style={s.between}><Muted>المبلغ</Muted><T style={{ fontWeight: '700' }}>{fmtMru(o.totalMru)}</T></View>
        {o.deliveryFeeMru != null && <View style={s.between}><Muted>التوصيل</Muted><T>{fmtMru(o.deliveryFeeMru)}</T></View>}
        <View style={s.between}><Muted>الاستلام</Muted><T>{o.fulfillment === 'delivery' ? `🛵 توصيل إلى: ${o.deliveryAddress}` : '🏪 من الصيدلية'}</T></View>
        <View style={s.between}><Muted>الدفع</Muted><T>{PAYMENT[o.paymentMethod]} · {o.paymentStatus === 'paid' ? 'مدفوع' : 'غير مدفوع'}</T></View>
        <View style={[s.row, { flexWrap: 'wrap', marginTop: 6 }]}>
          <Btn small variant="outline" title="📞 اتصال" onPress={() => call(o.pharmacyPhone)} />
          {o.pharmacyWhatsapp && <Btn small variant="outline" title="واتساب" onPress={() => whatsapp(o.pharmacyWhatsapp, `بخصوص الحجز رقم ${o.id}`)} />}
          {o.fulfillment === 'pickup' && <Btn small variant="outline" title="🧭 الطريق" onPress={() => directions(o.latitude, o.longitude)} />}
        </View>
      </View>

      {['pending', 'confirmed'].includes(o.status) && <Btn title="إلغاء الحجز" variant="danger" onPress={cancel} />}
      <Muted style={{ textAlign: 'center' }}>حجز رقم {o.id} · {fmtDate(o.createdAt)}</Muted>
    </ScrollView>
  );
}
