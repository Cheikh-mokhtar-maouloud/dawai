import { useCallback, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { api } from '../../lib/api';
import { useSocketEvent } from '../../lib/auth';
import { Badge, Empty, ErrorBox, Loading, Muted, ORDER_STATUS, s, T, fmtDate, fmtMru } from '../../lib/ui';

export default function Orders() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try { setData(await api('/orders')); setError(null); } catch (e) { setError(e.message); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useSocketEvent('order:updated', load);

  if (!data && !error) return <Loading />;

  return (
    <FlatList
      style={s.screen}
      contentContainerStyle={s.pad}
      data={data || []}
      keyExtractor={(o) => String(o.id)}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      ListHeaderComponent={<ErrorBox error={error} />}
      ListEmptyComponent={<Empty icon="🧾" text="لا توجد حجوزات بعد. ابحث عن دواء واحجزه من الصيدلية الأقرب." />}
      renderItem={({ item: o }) => {
        const st = ORDER_STATUS[o.status];
        return (
          <Pressable style={s.card} onPress={() => router.push(`/order/${o.id}`)}>
            <View style={s.between}>
              <T style={{ fontWeight: '700', flex: 1 }} numberOfLines={1}>{o.queryText || '📄 وصفة طبية'}</T>
              <Badge tone={st.tone}>{st.label}</Badge>
            </View>
            <Muted>{o.pharmacyName} · {fmtMru(o.totalMru)}</Muted>
            <Muted>{o.fulfillment === 'delivery' ? '🛵 توصيل' : '🏪 استلام'} · {fmtDate(o.createdAt)}</Muted>
          </Pressable>
        );
      }}
    />
  );
}
