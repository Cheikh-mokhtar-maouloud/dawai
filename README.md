# 💊 دوائي — تطبيق البحث عن الأدوية في صيدليات موريتانيا

يكتب المريض اسم الدواء أو يصوّر الوصفة، فيصل الطلب إلى الصيدليات القريبة المفتوحة، وترد كل صيدلية: متوفر أم لا، وبكم. بعدها يحجز المريض ويستلم برمز تسليم والوصفة الأصلية.

## مكونات المشروع

| المجلد | ما هو | التقنية |
|---|---|---|
| `backend/` | الخادم (API) + التحديث اللحظي | Node.js · Express · MySQL · Socket.io |
| `dashboard/` | لوحة الصيدليات والإدارة (ويب، تعمل على الهاتف أيضاً) | React · Vite |
| `mobile/` | تطبيق المرضى (أندرويد و iOS) | React Native · Expo SDK 58 · Expo Router |

```
المريض (mobile) ─┐
                 ├──► backend (API + Socket.io) ──► MySQL
الصيدلي (dashboard) ┘                          └──► uploads/ (صور الوصفات، خاصة)
```

---

## لقطات الشاشة

> كل البيانات الظاهرة في اللقطات تجريبية (من `db/seed.sql`).

### تطبيق المريض (mobile)

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/mobile-login.png" width="230" alt="تسجيل الدخول"><br><sub>الدخول برقم الهاتف</sub></td>
    <td align="center"><img src="docs/screenshots/mobile-home.png" width="230" alt="البحث عن دواء"><br><sub>البحث عن دواء أو تصوير الوصفة</sub></td>
    <td align="center"><img src="docs/screenshots/mobile-request.png" width="230" alt="ردود الصيدليات"><br><sub>ردود الصيدليات لحظياً مع السعر والمسافة</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/mobile-order.png" width="230" alt="الحجز ورمز التسليم"><br><sub>الحجز ورمز التسليم</sub></td>
    <td align="center"><img src="docs/screenshots/mobile-pharmacies.png" width="230" alt="الصيدليات المناوبة"><br><sub>الصيدليات المناوِبة والمفتوحة</sub></td>
    <td align="center"><img src="docs/screenshots/mobile-doctors.png" width="230" alt="دليل الأطباء"><br><sub>دليل الأطباء</sub></td>
  </tr>
</table>

### لوحة الصيدليات والإدارة (dashboard)

**طلبات المرضى القريبين** — يرد الصيدلي: متوفر / جزئياً / غير متوفر + السعر
![طلبات المرضى](docs/screenshots/dashboard-requests.png)

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/dashboard-orders.png" alt="الحجوزات"><br><sub>الحجوزات وحالاتها</sub></td>
    <td align="center"><img src="docs/screenshots/dashboard-shifts.png" alt="المناوبة"><br><sub>جدول المناوبة</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/dashboard-admin.png" alt="لوحة الإدارة"><br><sub>لوحة الإدارة: توثيق الصيدليات والإحصائيات</sub></td>
    <td align="center"><img src="docs/screenshots/dashboard-login.png" alt="دخول الصيدلي"><br><sub>دخول الصيدلي</sub></td>
  </tr>
</table>

---

## التشغيل محلياً

### المتطلبات
- Node.js 20 أو أحدث
- MySQL 8 (أو MariaDB 10.6+)
- تطبيق **Expo Go** على هاتفك (من المتجر)

### 1) الخادم
```bash
cd backend
npm install
cp .env.example .env        # عدّل بيانات MySQL، وضع رقمك في ADMIN_PHONES
npm run db:init             # ينشئ القاعدة والجداول + بيانات تجريبية
npm run dev                 # يعمل على http://localhost:4000
```
- `npm run db:init -- --reset` يحذف القاعدة ويعيد إنشاءها.
- `npm run db:init -- --no-seed` بدون بيانات تجريبية.
- `npm run test:e2e` يختبر المسار الكامل (36 اختباراً) والخادم يعمل.

في وضع التطوير لا تُرسل رسائل SMS: يظهر رمز التحقق في الطرفية وفي شاشة الدخول.

### 2) لوحة الصيدليات
```bash
cd dashboard
npm install
cp .env.example .env        # VITE_API_URL=http://localhost:4000
npm run dev                 # افتح http://localhost:5173
```
- ادخل برقمك، ثم سجّل صيدلية. تبقى "بانتظار التحقق" حتى يوثّقها المشرف.
- **المشرف**: أي رقم موضوع في `ADMIN_PHONES` يحصل على تبويب "الإدارة" (توثيق الصيدليات، الأدوية الممنوعة، الأطباء، الوصفات المشبوهة، المستخدمون).

### 3) تطبيق الهاتف
```bash
cd mobile
npm install
cp .env.example .env
```
عدّل `.env`: ضع **عنوان IP لحاسوبك** في الشبكة المحلية (وليس localhost، لأن الهاتف جهاز آخر):
```
EXPO_PUBLIC_API_URL=http://192.168.1.10:4000
```
(اعرفه بالأمر `ipconfig` على ويندوز أو `ifconfig` على ماك/لينكس. يجب أن يكون الهاتف والحاسوب على نفس شبكة الواي فاي.)

```bash
npx expo start
```
امسح رمز QR بتطبيق Expo Go.

> عند أول تشغيل يفعّل التطبيق اتجاه RTL للعربية، والتفعيل الكامل يأخذ مفعوله بعد إعادة فتح التطبيق مرة واحدة.

---

## المسار الكامل

1. **المريض** يكتب اسم الدواء أو يصوّر الوصفة ← "ابحث".
2. الخادم يرفض الأدوية الحساسة (Tramadol، Rivotril، Lyrica…) فوراً، ويرسل الطلب لحظياً إلى الصيدليات الموثّقة **المفتوحة أو المناوِبة** داخل النطاق المحدد.
3. **الصيدلي** يسمع تنبيهاً، يرى الطلب وصورة الوصفة، ويرد: متوفر / جزئياً / غير متوفر + السعر.
4. المريض يرى الردود لحظياً مرتبة حسب التوفر والمسافة، فيتصل أو يفتح الطريق أو **يحجز** (استلام أو توصيل).
5. يحصل المريض على **رمز تسليم من 4 أرقام** لا تراه الصيدلية.
6. الصيدلي: تأكيد ← جاهز (أو خرج للتوصيل) ← **تسليم**، وهو يتطلب الرمز الصحيح والتأشير على رؤية الوصفة الأصلية.
7. عند التسليم تُعلَّم الوصفة "مصروفة"، فلا يمكن استعمالها مرة أخرى.

## الحماية من التزوير وسوء الاستعمال

| الخطر | الحل في الكود |
|---|---|
| شخص يطلب دواءً حساساً | قائمة `is_restricted` في جدول الأدوية: يُرفض الطلب ويُطلب الحضور الشخصي |
| استعمال الوصفة نفسها مرتين | الوصفة تصبح `dispensed` بعد التسليم |
| رفع صورة الوصفة نفسها من حساب آخر | بصمة SHA-256 للصورة: تُعلَّم "مشبوهة" وتظهر للصيدلي والمشرف |
| وصفة قديمة | تنتهي صلاحيتها بعد 90 يوماً |
| تسليم الدواء لشخص آخر | رمز تسليم + الوصفة الأصلية الورقية، وتُقفل العملية بعد 5 محاولات خاطئة |
| صيدلية وهمية | لا تستقبل طلبات قبل أن يتحقق المشرف من الترخيص |
| تسريب صور الوصفات | الصور خارج المجلد العام، ولا يراها إلا صاحبها والصيدليات المعنية والمشرف |
| تخمين رمز الدخول | الرمز مشفّر، صالح 10 دقائق، 5 محاولات، 5 رموز في الساعة كحد أقصى |

---

## ما يجب إكماله قبل الإطلاق الفعلي

هذه الأجزاء تحتاج حسابات أو اتفاقيات خارجية، والكود جاهز لاستقبالها:

1. **الرسائل القصيرة (SMS)**: اتفق مع مزوّد (Mauritel أو Mattel أو Chinguitel أو مزوّد دولي)، ثم ضع `SMS_PROVIDER=http` ورابطه في `.env`. إن كانت صيغة المزوّد مختلفة، عدّل دالة `sendSms` في `backend/src/utils/notify.js`.
2. **الدفع الإلكتروني (بنكيلي، مصرفي، سداد)**: حالياً يُسجَّل اختيار طريقة الدفع، وتؤكد الصيدلية استلام المبلغ يدوياً. للدفع الآلي تحتاج حساب تاجر و API من كل بنك.
3. **إشعارات Push**: تتطلب مشروع EAS. نفّذ `npx eas-cli init` داخل `mobile/` (يضيف `projectId` تلقائياً)، وستعمل الإشعارات على الأجهزة الحقيقية.
4. **خرائط Google على أندرويد**: في Expo Go تعمل مباشرة. في النسخة النهائية تحتاج مفتاح Google Maps API تضيفه في `app.json`.
5. **النشر على المتجر**: `npx eas-cli build -p android` ثم `npx eas-cli submit`.
6. **الجانب القانوني**: راجع وزارة الصحة ونقابة الصيادلة بشأن الحجز والتوصيل، وأضف شروط الاستخدام وسياسة الخصوصية.

## أفكار للمرحلة القادمة
- الوصفة الإلكترونية: الطبيب يكتب الوصفة في التطبيق برمز QR (الجدول جاهز: `prescriptions.public_code` و `source='electronic'`).
- اللغة الفرنسية والرسائل الصوتية بالحسانية.
- تذكير بمواعيد الدواء للأمراض المزمنة.
- تطبيق لعمال التوصيل (الدور `delivery` والعمود `orders.delivery_user_id` موجودان).

## النشر على خادم
- شغّل الخادم خلف **HTTPS** (مثلاً Nginx + Let's Encrypt)، وضع `NODE_ENV=production` و `JWT_SECRET` طويلاً وعشوائياً.
- خذ نسخة احتياطية يومية من MySQL ومن مجلد `backend/uploads/`.
- ابنِ اللوحة بالأمر `npm run build` وانشر مجلد `dashboard/dist/` على أي استضافة ملفات ثابتة.
- ضع رابط اللوحة في `CORS_ORIGINS`.

## خريطة الـ API

| المسار | من يستعمله |
|---|---|
| `POST /api/auth/otp/request` · `POST /api/auth/otp/verify` · `GET/PATCH /api/auth/me` | الجميع |
| `GET /api/pharmacies` · `/pharmacies/:id` · `/medicines` · `/doctors` · `/districts` | عام |
| `POST /api/prescriptions` · `GET /prescriptions/:id/image` | المريض (والصيدلية المعنية للصورة) |
| `POST/GET /api/requests` · `GET /requests/:id` · `POST /requests/:id/close` | المريض |
| `POST/GET /api/orders` · `GET /orders/:id` · `POST /orders/:id/cancel` | المريض |
| `/api/portal/*` (pharmacy, staff, requests, orders, shifts, stats) | الصيدلي |
| `/api/admin/*` (stats, pharmacies, medicines, doctors, prescriptions, users) | المشرف |

أحداث Socket.io: `request:new` و `order:new` و `order:updated` للصيدلية، و `request:response` و `order:updated` للمريض.
