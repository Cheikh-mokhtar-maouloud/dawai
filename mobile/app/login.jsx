import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Btn, C, ErrorBox, Input, Muted, s, T } from '../lib/ui';

export default function Login() {
  const { login } = useAuth();
  const [step, setStep] = useState('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [isNew, setIsNew] = useState(false);
  const [devCode, setDevCode] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const run = async (fn) => {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const requestCode = () => run(async () => {
    const r = await api('/auth/otp/request', { method: 'POST', body: { phone } });
    setPhone(r.phone);
    setIsNew(r.isNewUser);
    setDevCode(r.devCode || null);
    setStep('code');
  });

  const verify = () => run(async () => {
    const r = await api('/auth/otp/verify', {
      method: 'POST',
      body: { phone, code, appRole: 'patient', ...(isNew ? { fullName } : {}) },
    });
    await login(r.token, r.user);
  });

  return (
    <SafeAreaView style={[s.screen, { backgroundColor: C.brandSoft }]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 20 }} keyboardShouldPersistTaps="handled">
          <View style={{ alignItems: 'center', marginBottom: 24 }}>
            <Text style={{ fontSize: 64 }}>💊</Text>
            <Text style={{ fontSize: 34, fontWeight: '800', color: C.brandDark }}>دوائي</Text>
            <Muted style={{ textAlign: 'center' }}>اعرف أين يوجد دواؤك… قبل أن تخرج من البيت</Muted>
          </View>

          <View style={s.card}>
            {step === 'phone' ? (
              <>
                <T style={{ fontWeight: '700' }}>رقم هاتفك</T>
                <Input
                  value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="22 33 44 55"
                  style={{ textAlign: 'center', writingDirection: 'ltr', fontSize: 20, letterSpacing: 2 }} autoFocus
                />
                <ErrorBox error={error} />
                <Btn title="أرسل رمز التحقق" onPress={requestCode} loading={busy} disabled={phone.replace(/\D/g, '').length < 8} />
              </>
            ) : (
              <>
                <T>أرسلنا رمزاً من 4 أرقام إلى <Text style={{ fontWeight: '700' }}>{phone}</Text></T>
                {devCode && <Muted style={{ backgroundColor: C.warnSoft, padding: 8, borderRadius: 8 }}>وضع التطوير — الرمز: {devCode}</Muted>}
                <Input
                  value={code} onChangeText={(t) => setCode(t.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={4}
                  placeholder="••••" style={{ textAlign: 'center', fontSize: 30, letterSpacing: 14, writingDirection: 'ltr' }} autoFocus
                />
                {isNew && (
                  <>
                    <T style={{ fontWeight: '700' }}>اسمك الكامل</T>
                    <Input value={fullName} onChangeText={setFullName} placeholder="الاسم" />
                  </>
                )}
                <ErrorBox error={error} />
                <Btn title="دخول" onPress={verify} loading={busy} disabled={code.length !== 4 || (isNew && fullName.trim().length < 2)} />
                <Btn title="تغيير الرقم" variant="outline" onPress={() => { setStep('phone'); setCode(''); setError(null); }} />
              </>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
