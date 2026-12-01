import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { api, getToken, setToken, API_URL } from './api';

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [pharmacy, setPharmacy] = useState(null);
  const [loading, setLoading] = useState(!!getToken());
  const [socket, setSocket] = useState(null);

  const refresh = useCallback(async () => {
    if (!getToken()) { setLoading(false); return; }
    try {
      const me = await api('/auth/me');
      setUser(me);
      const { pharmacy } = await api('/portal/pharmacy');
      setPharmacy(pharmacy);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  // الاتصال اللحظي بعد التحقق من الصيدلية
  useEffect(() => {
    if (!user || !pharmacy?.isVerified) return;
    const s = io(API_URL, { auth: { token: getToken() } });
    setSocket(s);
    return () => { s.close(); setSocket(null); };
  }, [user, pharmacy?.isVerified]);

  const login = async (token) => {
    setToken(token);
    setLoading(true);
    await refresh();
  };
  const logout = () => {
    setToken(null);
    setUser(null);
    setPharmacy(null);
  };

  return (
    <AuthCtx.Provider value={{ user, pharmacy, setPharmacy, loading, login, logout, refresh, socket }}>
      {children}
    </AuthCtx.Provider>
  );
}

/** صوت تنبيه قصير عند وصول طلب جديد */
export function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.connect(g); g.connect(ctx.destination);
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.2, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
    o.start(); o.stop(ctx.currentTime + 0.5);
  } catch { /* المتصفح قد يمنع الصوت قبل أول نقرة */ }
}
