import { createElement as h } from 'react';
import { ActivityIndicator, I18nManager, Linking, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

// ---------- اتجاه الكتابة ----------
// نحاول تفعيل RTL للتطبيق (يأخذ مفعوله بعد إعادة التشغيل). حتى ذلك الحين نعكس الاتجاه يدوياً.
I18nManager.allowRTL(true);
if (!I18nManager.isRTL) I18nManager.forceRTL(true);
const isRTL = I18nManager.isRTL;
export const ROW = isRTL ? 'row' : 'row-reverse';
export const START = isRTL ? 'left' : 'right'; // بداية السطر بالعربية (يمين)

export const C = {
  brand: '#0f766e', brandDark: '#115e59', brandSoft: '#ccfbf1',
  bg: '#f4f6f5', card: '#ffffff', text: '#1c2524', muted: '#66736f', border: '#e1e7e5',
  ok: '#15803d', okSoft: '#dcfce7', warn: '#b45309', warnSoft: '#fef3c7',
  bad: '#b91c1c', badSoft: '#fee2e2', info: '#1d4ed8', infoSoft: '#dbeafe',
};

export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  pad: { padding: 16, gap: 12 },
  card: { backgroundColor: C.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: C.border, gap: 8 },
  row: { flexDirection: ROW, alignItems: 'center', gap: 8 },
  between: { flexDirection: ROW, alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  text: { color: C.text, fontSize: 16, textAlign: START, writingDirection: 'rtl' },
  title: { color: C.text, fontSize: 22, fontWeight: '700', textAlign: START, writingDirection: 'rtl' },
  h2: { color: C.text, fontSize: 18, fontWeight: '700', textAlign: START, writingDirection: 'rtl' },
  muted: { color: C.muted, fontSize: 14, textAlign: START, writingDirection: 'rtl' },
  input: {
    backgroundColor: '#fff', borderWidth: 1, borderColor: C.border, borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: Platform.OS === 'ios' ? 12 : 8, fontSize: 16,
    color: C.text, textAlign: START, writingDirection: 'rtl',
  },
  error: { color: C.bad, backgroundColor: C.badSoft, padding: 10, borderRadius: 8, textAlign: START },
});

// ---------- مكونات ----------
export const T = ({ style, ...p }) => h(Text, { style: [s.text, style], ...p });
export const Muted = ({ style, ...p }) => h(Text, { style: [s.muted, style], ...p });

export function Btn({ title, onPress, variant = 'primary', disabled, loading, style, small }) {
  const bg = { primary: C.brand, outline: '#fff', danger: C.bad, soft: C.brandSoft }[variant];
  const fg = { primary: '#fff', outline: C.brand, danger: '#fff', soft: C.brandDark }[variant];
  return h(
    Pressable,
    {
      onPress, disabled: disabled || loading,
      style: ({ pressed }) => [{
        backgroundColor: bg, borderRadius: 10, paddingVertical: small ? 8 : 13, paddingHorizontal: small ? 12 : 16,
        alignItems: 'center', borderWidth: variant === 'outline' ? 1 : 0, borderColor: C.brand,
        opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
      }, style],
    },
    loading ? h(ActivityIndicator, { color: fg }) : h(Text, { style: { color: fg, fontWeight: '700', fontSize: small ? 14 : 16 } }, title)
  );
}

export const Input = ({ style, ...p }) => h(TextInput, { style: [s.input, style], placeholderTextColor: '#9aa5a1', ...p });

export function Badge({ tone = 'muted', children }) {
  const map = {
    ok: [C.okSoft, C.ok], warn: [C.warnSoft, C.warn], bad: [C.badSoft, C.bad],
    info: [C.infoSoft, C.info], muted: [C.bg, C.muted],
  };
  const [bg, fg] = map[tone];
  return h(View, { style: { backgroundColor: bg, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 3, alignSelf: 'flex-start' } },
    h(Text, { style: { color: fg, fontSize: 13, fontWeight: '600' } }, children));
}

export function Chip({ label, on, onPress }) {
  return h(Pressable, {
    onPress,
    style: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 99, backgroundColor: on ? C.brand : '#fff', borderWidth: 1, borderColor: on ? C.brand : C.border },
  }, h(Text, { style: { color: on ? '#fff' : C.text, fontWeight: on ? '700' : '400' } }, label));
}

export const ErrorBox = ({ error }) => (error ? h(Text, { style: s.error }, error) : null);

export const Loading = () => h(View, { style: { padding: 30 } }, h(ActivityIndicator, { color: C.brand, size: 'large' }));

export function Empty({ icon = '📭', text }) {
  return h(View, { style: { alignItems: 'center', padding: 30, gap: 8 } },
    h(Text, { style: { fontSize: 40 } }, icon),
    h(Text, { style: [s.muted, { textAlign: 'center' }] }, text));
}

// ---------- أدوات ----------
export const fmtMru = (n) => (n == null ? '—' : `${Number(n).toLocaleString('ar')} أوقية`);
export const fmtDate = (d) => (d ? new Date(d).toLocaleString('ar', { dateStyle: 'short', timeStyle: 'short' }) : '—');
export const fmtKm = (km) => (km == null ? '' : km < 1 ? `${Math.round(km * 1000)} م` : `${Number(km).toFixed(1)} كم`);

export const call = (phone) => phone && Linking.openURL(`tel:${phone}`);
export const whatsapp = (phone, text = '') =>
  phone && Linking.openURL(`https://wa.me/${phone.replace(/\D/g, '')}${text ? `?text=${encodeURIComponent(text)}` : ''}`);
export const directions = (lat, lng) =>
  Linking.openURL(Platform.OS === 'ios' ? `maps://?daddr=${lat},${lng}` : `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`);

export const ORDER_STATUS = {
  pending: { label: 'بانتظار الصيدلية', tone: 'warn' },
  confirmed: { label: 'مؤكد', tone: 'info' },
  ready: { label: 'جاهز للاستلام', tone: 'ok' },
  out_for_delivery: { label: 'في الطريق إليك', tone: 'info' },
  completed: { label: 'تم التسليم', tone: 'muted' },
  cancelled: { label: 'ملغى', tone: 'bad' },
  rejected: { label: 'اعتذرت الصيدلية', tone: 'bad' },
};
export const AVAIL = {
  available: { label: 'متوفر', tone: 'ok' },
  partial: { label: 'متوفر جزئياً', tone: 'warn' },
  unavailable: { label: 'غير متوفر', tone: 'bad' },
};
export const PAYMENT = { cash: 'نقداً عند الاستلام', bankily: 'بنكيلي', masrvi: 'مصرفي', sedad: 'سداد' };
