import { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { api } from '../../lib/api';
import { getMyLocation, NOUAKCHOTT } from '../../lib/location';
import { Badge, Btn, C, Chip, Empty, ErrorBox, Loading, Muted, s, T, call, directions, fmtKm, whatsapp } from '../../lib/ui';

const FILTERS = [
  ['onDuty', '🌙 المناوِبة الآن'],
  ['openNow', '🟢 المفتوحة الآن'],
  ['all', 'الكل'],
];

export default function Pharmacies() {
  const [filter, setFilter] = useState('onDuty');
  const [view, setView] = useState('list');
  const [loc, setLoc] = useState(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => { getMyLocation().then(setLoc); }, []);

  const load = useCallback(async () => {
    if (!loc) return;
    const qs = new URLSearchParams({ lat: String(loc.lat), lng: String(loc.lng), radiusKm: '30' });
    if (filter === 'onDuty') qs.set('onDuty', '1');
    if (filter === 'openNow') qs.set('openNow', '1');
    try { setData(await api(`/pharmacies?${qs}`)); setError(null); } catch (e) { setError(e.message); }
  }, [loc, filter]);
  useEffect(() => { load(); }, [load]);

  const header = (
    <View style={{ gap: 10, marginBottom: 4 }}>
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        {FILTERS.map(([k, l]) => <Chip key={k} label={l} on={filter === k} onPress={() => setFilter(k)} />)}
      </View>
      <View style={s.row}>
        <Chip label="📋 قائمة" on={view === 'list'} onPress={() => setView('list')} />
        <Chip label="🗺️ خريطة" on={view === 'map'} onPress={() => setView('map')} />
      </View>
      {loc?.approximate && <Muted>لم نتمكن من تحديد موقعك، المسافات محسوبة من وسط نواكشوط.</Muted>}
      <ErrorBox error={error} />
    </View>
  );

  if (!data && !error) return <Loading />;

  if (view === 'map') {
    const center = loc || NOUAKCHOTT;
    return (
      <View style={s.screen}>
        <View style={{ padding: 16, paddingBottom: 0 }}>{header}</View>
        <MapView
          style={{ flex: 1, marginTop: 8 }}
          initialRegion={{ latitude: center.lat, longitude: center.lng, latitudeDelta: 0.12, longitudeDelta: 0.12 }}
          showsUserLocation
        >
          {data?.map((p) => (
            <Marker
              key={p.id}
              coordinate={{ latitude: Number(p.latitude), longitude: Number(p.longitude) }}
              title={p.name}
              description={`${p.isOnDuty ? 'مناوِبة · ' : ''}${p.phone}`}
              pinColor={p.isOnDuty ? C.brand : p.isOpenNow ? 'green' : 'gray'}
              onCalloutPress={() => directions(p.latitude, p.longitude)}
            />
          ))}
        </MapView>
      </View>
    );
  }

  return (
    <FlatList
      style={s.screen}
      contentContainerStyle={s.pad}
      data={data || []}
      keyExtractor={(p) => String(p.id)}
      ListHeaderComponent={header}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      ListEmptyComponent={<Empty icon="🏥" text={filter === 'onDuty' ? 'لا توجد صيدلية مناوِبة مسجلة الآن.' : 'لا توجد صيدليات.'} />}
      renderItem={({ item: p }) => (
        <View style={s.card}>
          <View style={s.between}>
            <T style={{ fontWeight: '700', flex: 1 }}>{p.name}</T>
            {p.isOnDuty ? <Badge tone="info">مناوِبة</Badge> : p.isOpenNow ? <Badge tone="ok">مفتوحة</Badge> : <Badge>مغلقة</Badge>}
          </View>
          <Muted>📍 {p.district}{p.addressHint ? ` · ${p.addressHint}` : ''} · {fmtKm(p.distanceKm)}</Muted>
          {p.opensAt && <Muted>🕘 {p.opensAt} – {p.closesAt}{p.offersDelivery ? ' · 🛵 توصيل' : ''}</Muted>}
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            <Btn small variant="outline" title="📞 اتصال" onPress={() => call(p.phone)} />
            {p.whatsapp && <Btn small variant="outline" title="واتساب" onPress={() => whatsapp(p.whatsapp)} />}
            <Btn small variant="outline" title="🧭 الطريق" onPress={() => directions(p.latitude, p.longitude)} />
          </View>
        </View>
      )}
    />
  );
}
