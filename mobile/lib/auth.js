import { createContext, createElement, useCallback, useContext, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { api, API_URL, getToken, loadToken, saveToken, setOnUnauthorized } from './api';
import { registerForPush } from './push';

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const [socket, setSocket] = useState(null);

  const logout = useCallback(async () => {
    await api('/auth/me', { method: 'PATCH', body: { pushToken: null } }).catch(() => {});
    await saveToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    setOnUnauthorized(() => { saveToken(null); setUser(null); });
    (async () => {
      if (await loadToken()) {
        try { setUser(await api('/auth/me')); } catch (e) { if (e.status === 401) await saveToken(null); }
      }
      setReady(true);
    })();
  }, []);

  // بعد الدخول: الاتصال اللحظي + تسجيل الإشعارات
  useEffect(() => {
    if (!user) return;
    const s = io(API_URL, { auth: { token: getToken() }, transports: ['websocket'] });
    setSocket(s);
    registerForPush().then((pushToken) => {
      if (pushToken) api('/auth/me', { method: 'PATCH', body: { pushToken } }).catch(() => {});
    });
    return () => { s.close(); setSocket(null); };
  }, [user]);

  const login = async (token, u) => {
    await saveToken(token);
    setUser(u);
  };

  const value = { user, setUser, ready, login, logout, socket };
  return createElement(AuthCtx.Provider, { value }, children);
}

/** يستمع لحدث لحظي طالما الشاشة مفتوحة */
export function useSocketEvent(event, handler) {
  const { socket } = useAuth();
  useEffect(() => {
    if (!socket) return;
    socket.on(event, handler);
    return () => socket.off(event, handler);
  }, [socket, event, handler]);
}
