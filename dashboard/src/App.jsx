import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth';
import Login from './pages/Login';
import PharmacyForm from './pages/PharmacyForm';
import Requests from './pages/Requests';
import Orders from './pages/Orders';
import Shifts from './pages/Shifts';
import Settings from './pages/Settings';
import Admin from './pages/Admin';

export default function App() {
  const { user, pharmacy, loading, logout, refresh } = useAuth();

  if (loading) return <div className="center-screen"><div className="spinner" /></div>;
  if (!user) return <Login />;

  const isAdmin = user.role === 'admin';
  const ready = pharmacy?.isVerified && pharmacy?.isActive;

  let body;
  if (isAdmin && !pharmacy) {
    body = (
      <Routes>
        <Route path="/admin/*" element={<Admin />} />
        <Route path="/pharmacy/new" element={<PharmacyForm />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    );
  } else if (!pharmacy) {
    body = <PharmacyForm />;
  } else if (!ready) {
    const pending = (
      <div className="card narrow center">
        <div className="big-icon">⏳</div>
        <h2>{pharmacy.isActive ? 'صيدليتك في انتظار التحقق' : 'الصيدلية موقوفة'}</h2>
        <p className="muted">
          {pharmacy.isActive
            ? 'سنراجع رقم الترخيص ونتصل بك على الرقم المسجل. بعد التحقق ستبدأ باستقبال طلبات المرضى هنا.'
            : 'تواصل مع إدارة التطبيق لمعرفة السبب.'}
        </p>
        <p><b>{pharmacy.name}</b> — ترخيص رقم {pharmacy.licenseNumber}</p>
        <button className="btn btn-outline" onClick={refresh}>تحقق من الحالة</button>
      </div>
    );
    body = isAdmin ? (
      <Routes>
        <Route path="/admin/*" element={<Admin />} />
        <Route path="*" element={pending} />
      </Routes>
    ) : pending;
  } else {
    body = (
      <Routes>
        <Route path="/" element={<Requests />} />
        <Route path="/orders" element={<Orders />} />
        <Route path="/shifts" element={<Shifts />} />
        <Route path="/settings" element={<Settings />} />
        {isAdmin && <Route path="/admin/*" element={<Admin />} />}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    );
  }

  return (
    <div className="layout">
      <header className="topbar">
        <div className="brand">💊 دوائي <span className="muted small">| {pharmacy?.name || 'لوحة التحكم'}</span></div>
        <nav className="nav">
          {ready && (
            <>
              <NavLink to="/" end>الطلبات</NavLink>
              <NavLink to="/orders">الحجوزات</NavLink>
              <NavLink to="/shifts">المناوبة</NavLink>
              <NavLink to="/settings">الإعدادات</NavLink>
            </>
          )}
          {isAdmin && <NavLink to="/admin">الإدارة</NavLink>}
        </nav>
        <div className="user">
          <span className="small">{user.fullName}</span>
          <button className="btn-link" onClick={logout}>خروج</button>
        </div>
      </header>
      <main className="content">{body}</main>
    </div>
  );
}
