import { useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { ErrorText, useAction } from '../ui';

export default function Login() {
  const { login } = useAuth();
  const [step, setStep] = useState('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [isNew, setIsNew] = useState(false);
  const [devCode, setDevCode] = useState(null);
  const { busy, error, run } = useAction();

  const requestCode = (e) => {
    e.preventDefault();
    run(async () => {
      const r = await api('/auth/otp/request', { method: 'POST', body: { phone } });
      setPhone(r.phone);
      setIsNew(r.isNewUser);
      setDevCode(r.devCode || null);
      setStep('code');
    }).catch(() => {});
  };

  const verify = (e) => {
    e.preventDefault();
    run(async () => {
      const r = await api('/auth/otp/verify', {
        method: 'POST',
        body: { phone, code, appRole: 'pharmacist', ...(isNew ? { fullName } : {}) },
      });
      await login(r.token);
    }).catch(() => {});
  };

  return (
    <div className="center-screen login-bg">
      <div className="card login-card">
        <div className="big-icon">💊</div>
        <h1>دوائي</h1>
        <p className="muted">لوحة الصيدليات</p>

        {step === 'phone' ? (
          <form onSubmit={requestCode}>
            <label>رقم الهاتف
              <input dir="ltr" inputMode="tel" placeholder="22 33 44 55" value={phone}
                     onChange={(e) => setPhone(e.target.value)} required autoFocus />
            </label>
            <ErrorText error={error} />
            <button className="btn btn-block" disabled={busy}>{busy ? '...' : 'أرسل رمز التحقق'}</button>
          </form>
        ) : (
          <form onSubmit={verify}>
            <p className="small">أرسلنا رمزاً من 4 أرقام إلى <b dir="ltr">{phone}</b></p>
            {devCode && <p className="dev-note">وضع التطوير — الرمز: <b>{devCode}</b></p>}
            <label>رمز التحقق
              <input dir="ltr" inputMode="numeric" maxLength={4} value={code} className="code-input"
                     onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} required autoFocus />
            </label>
            {isNew && (
              <label>الاسم الكامل
                <input value={fullName} onChange={(e) => setFullName(e.target.value)} required minLength={2} />
              </label>
            )}
            <ErrorText error={error} />
            <button className="btn btn-block" disabled={busy || code.length !== 4}>{busy ? '...' : 'دخول'}</button>
            <button type="button" className="btn-link" onClick={() => { setStep('phone'); setCode(''); }}>تغيير الرقم</button>
          </form>
        )}
      </div>
    </div>
  );
}
