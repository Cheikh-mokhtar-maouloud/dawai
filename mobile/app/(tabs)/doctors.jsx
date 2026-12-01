import { useCallback, useEffect, useState } from 'react';
import { FlatList, ScrollView, View } from 'react-native';
import { api } from '../../lib/api';
import { Badge, Btn, Chip, Empty, ErrorBox, Input, Loading, Muted, s, T, call } from '../../lib/ui';

export default function Doctors() {
  const [specialties, setSpecialties] = useState([]);
  const [specialty, setSpecialty] = useState(null);
  const [q, setQ] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => { api('/doctors/specialties').then(setSpecialties).catch(() => {}); }, []);

  const load = useCallback(async () => {
    const qs = new URLSearchParams();
    if (specialty) qs.set('specialty', specialty);
    if (q.trim()) qs.set('q', q.trim());
    try { setData(await api(`/doctors?${qs}`)); setError(null); } catch (e) { setError(e.message); }
  }, [specialty, q]);
  useEffect(() => { const t = setTimeout(load, 300); return () => clearTimeout(t); }, [load]);

  return (
    <FlatList
      style={s.screen}
      contentContainerStyle={s.pad}
      data={data || []}
      keyExtractor={(d) => String(d.id)}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View style={{ gap: 10 }}>
          <Input value={q} onChangeText={setQ} placeholder="ابحث باسم الطبيب أو العيادة" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            <Chip label="الكل" on={!specialty} onPress={() => setSpecialty(null)} />
            {specialties.map((sp) => <Chip key={sp} label={sp} on={specialty === sp} onPress={() => setSpecialty(sp)} />)}
          </ScrollView>
          <ErrorBox error={error} />
          {!data && !error && <Loading />}
        </View>
      }
      ListEmptyComponent={data ? <Empty icon="🩺" text="لا يوجد أطباء بهذا البحث." /> : null}
      renderItem={({ item: d }) => (
        <View style={s.card}>
          <View style={s.between}>
            <T style={{ fontWeight: '700', flex: 1 }}>{d.fullName}</T>
            <Badge tone="info">{d.specialty}</Badge>
          </View>
          {d.clinicName && <Muted>🏥 {d.clinicName}{d.district ? ` · ${d.district}` : ''}</Muted>}
          {d.orderNumber && <Muted>رقم هيئة الأطباء: {d.orderNumber}</Muted>}
          {d.clinicPhone && <Btn small variant="outline" title="📞 اتصل بالعيادة" onPress={() => call(d.clinicPhone)} />}
        </View>
      )}
    />
  );
}
