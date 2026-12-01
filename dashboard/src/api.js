export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';

const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* ignore */ } },
};

export const getToken = () => store.get('token');
export const setToken = (t) => store.set('token', t);

export class ApiError extends Error {
  constructor(status, data) {
    super(data?.error || 'خطأ في الاتصال');
    this.status = status;
    this.data = data;
  }
}

export async function api(path, { method = 'GET', body } = {}) {
  const token = getToken();
  let res;
  try {
    res = await fetch(`${API_URL}/api${path}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, { error: 'تعذّر الاتصال بالخادم' });
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) {
    setToken(null);
    window.location.reload();
  }
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

/** يجلب صورة محمية (الوصفة) ويعيد رابطاً محلياً لعرضها */
export async function fetchImageUrl(path) {
  const res = await fetch(`${API_URL}/api${path}`, { headers: { Authorization: `Bearer ${getToken()}` } });
  if (!res.ok) throw new ApiError(res.status, { error: 'لا يمكن عرض الصورة' });
  return URL.createObjectURL(await res.blob());
}

// ---------- تنسيقات ----------
export const fmtMru = (n) => (n == null ? '—' : `${Number(n).toLocaleString('ar')} أوقية`);
export const fmtDate = (d) =>
  d ? new Date(d).toLocaleString('ar', { dateStyle: 'short', timeStyle: 'short' }) : '—';
export const timeAgo = (d) => {
  const m = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  if (m < 1) return 'الآن';
  if (m < 60) return `منذ ${m} د`;
  const h = Math.round(m / 60);
  return h < 24 ? `منذ ${h} س` : fmtDate(d);
};

export const ORDER_STATUS = {
  pending: { label: 'جديد', tone: 'warn' },
  confirmed: { label: 'مؤكد', tone: 'info' },
  ready: { label: 'جاهز للاستلام', tone: 'ok' },
  out_for_delivery: { label: 'في الطريق', tone: 'info' },
  completed: { label: 'مكتمل', tone: 'muted' },
  cancelled: { label: 'ألغاه المريض', tone: 'bad' },
  rejected: { label: 'مرفوض', tone: 'bad' },
};

export const PAYMENT = { cash: 'نقداً', bankily: 'بنكيلي', masrvi: 'مصرفي', sedad: 'سداد' };
