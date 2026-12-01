import { useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { Btn, C, ErrorBox, Input, Muted, s, T } from '../../lib/ui';

export default function Profile() {
  const { user, setUser, logout } = useAuth();
  const [fullName, setFullName] = useState(user.fullName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const save = async () => {
    setBusy(true); setError(null);
    try {
      await api('/auth/me', { method: 'PATCH', body: { fullName: fullName.trim() } });
      setUser({ ...user, fullName: fullName.trim() });
      Alert.alert('تم', 'حُفظ الاسم');
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.pad}>
      <View style={s.card}>
        <Muted>رقم الهاتف</Muted>
        <T style={{ fontSize: 18, fontWeight: '700', writingDirection: 'ltr' }}>{user.phone}</T>
        <Muted>الاسم</Muted>
        <Input value={fullName} onChangeText={setFullName} />
        <ErrorBox error={error} />
        <Btn title="حفظ" onPress={save} loading={busy} disabled={fullName.trim().length < 2 || fullName.trim() === user.fullName} />
      </View>

      <View style={s.card}>
        <T style={{ fontWeight: '700' }}>🔒 خصوصيتك</T>
        <Muted>صورة وصفتك لا تراها إلا الصيدليات القريبة التي أرسلت إليها الطلب، وتلك التي حجزت منها. رقم هاتفك لا يظهر للصيدلية إلا بعد أن تحجز.</Muted>
      </View>

      <View style={[s.card, { backgroundColor: C.warnSoft, borderColor: C.warnSoft }]}>
        <T style={{ fontWeight: '700', color: C.warn }}>⚠️ تنبيه</T>
        <Muted style={{ color: C.warn }}>التطبيق لا يغني عن استشارة الطبيب أو الصيدلي. في حالة الطوارئ توجّه فوراً إلى أقرب مستشفى أو اتصل بالإسعاف.</Muted>
      </View>

      <Btn title="تسجيل الخروج" variant="outline" onPress={() => Alert.alert('خروج', 'تسجيل الخروج؟', [{ text: 'لا' }, { text: 'نعم', onPress: logout }])} />
    </ScrollView>
  );
}
