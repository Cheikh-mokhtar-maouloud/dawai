import { useCallback, useEffect, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect } from 'expo-router';
import { api, uploadPrescription } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { getMyLocation } from '../../lib/location';
import { Badge, Btn, C, Chip, ErrorBox, Input, Muted, ROW, s, T, fmtDate } from '../../lib/ui';

const RADII = [2, 5, 10, 20];

export default function Home() {
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [photo, setPhoto] = useState(null);
  const [patientName, setPatientName] = useState('');
  const [radius, setRadius] = useState(5);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [recent, setRecent] = useState([]);

  useFocusEffect(useCallback(() => { api('/requests').then(setRecent).catch(() => {}); }, []));

  // اقتراحات الأدوية أثناء الكتابة
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) { setSuggestions([]); return; }
    const t = setTimeout(() => api(`/medicines?q=${encodeURIComponent(q)}`).then(setSuggestions).catch(() => {}), 300);
    return () => clearTimeout(t);
  }, [query]);

  const pick = async (fromCamera) => {
    const perm = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return Alert.alert('الإذن مطلوب', 'اسمح للتطبيق بالوصول من إعدادات الهاتف.');
    const opts = { mediaTypes: ['images'], quality: 0.6, allowsEditing: false };
    const r = fromCamera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (!r.canceled && r.assets?.[0]) setPhoto(r.assets[0]);
  };

  const restricted = suggestions.find((m) => m.isRestricted && query.toLowerCase().includes(m.brandName.toLowerCase()));

  const search = async () => {
    setBusy(true); setError(null);
    try {
      const loc = await getMyLocation();
      let prescriptionId;
      if (photo) {
        const rx = await uploadPrescription(photo, { patientName: patientName.trim() || undefined });
        prescriptionId = rx.id;
      }
      const r = await api('/requests', {
        method: 'POST',
        body: { queryText: query.trim() || undefined, prescriptionId, lat: loc.lat, lng: loc.lng, radiusKm: radius },
      });
      setQuery(''); setPhoto(null); setPatientName(''); setSuggestions([]);
      if (r.notifiedPharmacies === 0) {
        Alert.alert('لا توجد صيدليات مفتوحة قريبة', 'أرسلنا طلبك، لكن لا توجد صيدلية مفتوحة الآن في هذا النطاق. جرّب نطاقاً أوسع.');
      }
      router.push(`/request/${r.id}`);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
      <T style={{ fontSize: 18 }}>مرحباً {user?.fullName?.split(' ')[0]} 👋</T>
      <Muted>اكتب اسم الدواء أو صوّر الوصفة، وسنسأل الصيدليات القريبة منك.</Muted>

      <View style={s.card}>
        <Input value={query} onChangeText={setQuery} placeholder="اسم الدواء… مثلاً: Doliprane" returnKeyType="search" />
        {suggestions.length > 0 && !restricted && (
          <View style={{ gap: 4 }}>
            {suggestions.slice(0, 5).map((m) => (
              <Pressable key={m.id} onPress={() => { setQuery(`${m.brandName} ${m.strength || ''}`.trim()); setSuggestions([]); }}
                         style={[s.between, { paddingVertical: 6, borderBottomWidth: 1, borderColor: C.border }]}>
                <T>{m.brandName} <Text style={{ color: C.muted }}>{m.strength} · {m.genericName}</Text></T>
                {m.isRestricted ? <Badge tone="bad">ممنوع</Badge> : m.requiresPrescription ? <Badge tone="info">بوصفة</Badge> : null}
              </Pressable>
            ))}
          </View>
        )}
        {restricted && (
          <Text style={[s.error, { backgroundColor: C.warnSoft, color: C.warn }]}>
            ⚠️ {restricted.brandName} دواء حساس لا يُطلب عبر التطبيق. يُصرف فقط بالحضور إلى الصيدلية مع الوصفة الأصلية وبطاقة التعريف.
          </Text>
        )}

        <View style={s.row}>
          <Btn title="📷 صوّر الوصفة" variant="soft" onPress={() => pick(true)} style={{ flex: 1 }} small />
          <Btn title="🖼️ من المعرض" variant="soft" onPress={() => pick(false)} style={{ flex: 1 }} small />
        </View>

        {photo && (
          <View style={[s.row, { alignItems: 'flex-start' }]}>
            <Image source={{ uri: photo.uri }} style={{ width: 80, height: 100, borderRadius: 8 }} />
            <View style={{ flex: 1, gap: 6 }}>
              <Input value={patientName} onChangeText={setPatientName} placeholder="اسم المريض كما في الوصفة (اختياري)" />
              <Pressable onPress={() => setPhoto(null)}><Text style={{ color: C.bad }}>حذف الصورة</Text></Pressable>
            </View>
          </View>
        )}

        <Muted>نطاق البحث</Muted>
        <View style={[s.row, { flexWrap: 'wrap' }]}>
          {RADII.map((r) => <Chip key={r} label={`${r} كم`} on={radius === r} onPress={() => setRadius(r)} />)}
        </View>

        <ErrorBox error={error} />
        <Btn title="ابحث في الصيدليات" onPress={search} loading={busy} disabled={(!query.trim() && !photo) || !!restricted} />
      </View>

      <View style={[s.card, { backgroundColor: C.infoSoft, borderColor: C.infoSoft }]}>
        <T style={{ fontWeight: '700', color: C.info }}>كيف يعمل؟</T>
        <Muted style={{ color: C.info }}>١. تصل طلبك إلى الصيدليات القريبة المفتوحة.{'\n'}٢. ترد كل صيدلية: متوفر أم لا، وبكم.{'\n'}٣. تحجز وتستلم برمز التسليم والوصفة الأصلية.</Muted>
      </View>

      {recent.length > 0 && (
        <>
          <T style={{ fontWeight: '700', marginTop: 8 }}>طلباتك الأخيرة</T>
          {recent.slice(0, 8).map((r) => (
            <Pressable key={r.id} style={s.card} onPress={() => router.push(`/request/${r.id}`)}>
              <View style={s.between}>
                <T style={{ fontWeight: '600', flex: 1 }} numberOfLines={1}>{r.queryText || '📄 وصفة طبية'}</T>
                <Badge tone={r.status === 'open' ? 'info' : 'muted'}>{{ open: 'مفتوح', closed: 'مغلق', expired: 'انتهى' }[r.status]}</Badge>
              </View>
              <View style={[s.row, { flexDirection: ROW }]}>
                <Muted>{fmtDate(r.createdAt)} · </Muted>
                <Muted style={{ color: r.available ? C.ok : C.muted }}>{r.available} متوفر من {r.responses} رد</Muted>
              </View>
            </Pressable>
          ))}
        </>
      )}
    </ScrollView>
  );
}
