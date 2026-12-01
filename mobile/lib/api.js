import * as SecureStore from 'expo-secure-store';

export const API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:4000';

let token = null;

export async function loadToken() {
  try { token = await SecureStore.getItemAsync('token'); } catch { token = null; }
  return token;
}
export async function saveToken(t) {
  token = t;
  try {
    if (t) await SecureStore.setItemAsync('token', t);
    else await SecureStore.deleteItemAsync('token');
  } catch { /* ignore */ }
}
export const getToken = () => token;

export class ApiError extends Error {
  constructor(status, data) {
    super(data?.error || 'تعذّر الاتصال بالخادم');
    this.status = status;
    this.data = data || {};
  }
}

let onUnauthorized = () => {};
export const setOnUnauthorized = (fn) => { onUnauthorized = fn; };

export async function api(path, { method = 'GET', body, form } = {}) {
  let res;
  try {
    res = await fetch(`${API_URL}/api${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: form ?? (body ? JSON.stringify(body) : undefined),
    });
  } catch {
    throw new ApiError(0, { error: 'لا يوجد اتصال بالإنترنت أو الخادم متوقف' });
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) onUnauthorized();
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

/** رفع صورة الوصفة */
export function uploadPrescription(asset, { patientName } = {}) {
  const form = new FormData();
  form.append('image', {
    uri: asset.uri,
    name: asset.fileName || 'prescription.jpg',
    type: asset.mimeType || 'image/jpeg',
  });
  if (patientName) form.append('patientName', patientName);
  return api('/prescriptions', { method: 'POST', form });
}

/** ترويسة الصورة المحمية لعرضها في <Image source={{uri, headers}} /> */
export const imageSource = (path) => ({ uri: `${API_URL}/api${path}`, headers: { Authorization: `Bearer ${token}` } });
