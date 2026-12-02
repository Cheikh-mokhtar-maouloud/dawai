# 💊 Dawai — Find your medicine in Mauritanian pharmacies

A patient types the name of a medicine or takes a photo of their prescription. The request goes to nearby open pharmacies, and each pharmacy replies: available or not, and at what price. The patient then books it and picks it up with a handover code and the original prescription.

> The app's user interface is in Arabic (RTL).

## Project structure

| Folder | What it is | Stack |
|---|---|---|
| `backend/` | API server + real-time updates | Node.js · Express · MySQL · Socket.io |
| `dashboard/` | Pharmacy & admin dashboard (web, also works on phones) | React · Vite |
| `mobile/` | Patient app (Android & iOS) | React Native · Expo SDK 58 · Expo Router |

```
Patient (mobile) ─────┐
                      ├──► backend (API + Socket.io) ──► MySQL
Pharmacist (dashboard)┘                          └──► uploads/ (prescription images, private)
```

---

## Screenshots

> All data shown in the screenshots is demo data (from `db/seed.sql`).

### Patient app (mobile)

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/mobile-login.png" width="230" alt="Login"><br><sub>Sign in with a phone number</sub></td>
    <td align="center"><img src="docs/screenshots/mobile-home.png" width="230" alt="Search for a medicine"><br><sub>Search for a medicine or photograph a prescription</sub></td>
    <td align="center"><img src="docs/screenshots/mobile-request.png" width="230" alt="Pharmacy responses"><br><sub>Live pharmacy responses with price and distance</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/mobile-order.png" width="230" alt="Booking and handover code"><br><sub>Booking and handover code</sub></td>
    <td align="center"><img src="docs/screenshots/mobile-pharmacies.png" width="230" alt="On-duty pharmacies"><br><sub>On-duty and open pharmacies</sub></td>
    <td align="center"><img src="docs/screenshots/mobile-doctors.png" width="230" alt="Doctors directory"><br><sub>Doctors directory</sub></td>
  </tr>
</table>

### Pharmacy & admin dashboard

**Nearby patient requests**: the pharmacist replies available / partial / unavailable, with a price.
![Patient requests](docs/screenshots/dashboard-requests.png)

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/dashboard-orders.png" alt="Orders"><br><sub>Orders and their status</sub></td>
    <td align="center"><img src="docs/screenshots/dashboard-shifts.png" alt="Duty shifts"><br><sub>Duty shift schedule</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/dashboard-admin.png" alt="Admin panel"><br><sub>Admin panel: pharmacy verification and stats</sub></td>
    <td align="center"><img src="docs/screenshots/dashboard-login.png" alt="Pharmacist login"><br><sub>Pharmacist login</sub></td>
  </tr>
</table>

---

## Running locally

### Requirements
- Node.js 20 or later (the mobile app, on Expo SDK 58, needs Node.js 22.13 or later)
- MySQL 8 (or MariaDB 10.6+)
- The **Expo Go** app on your phone (from the app store)

### 1) Backend
```bash
cd backend
npm install
cp .env.example .env        # set your MySQL credentials and put your number in ADMIN_PHONES
npm run db:init             # creates the database, tables and demo data
npm run dev                 # runs on http://localhost:4000
```
- `npm run db:init -- --reset` drops the database and recreates it.
- `npm run db:init -- --no-seed` creates it without demo data.
- `npm run test:e2e` tests the full flow (36 checks) while the server is running.

In development mode no SMS is sent: the verification code is printed in the terminal and shown on the login screen.

### 2) Pharmacy dashboard
```bash
cd dashboard
npm install
cp .env.example .env        # VITE_API_URL=http://localhost:4000
npm run dev                 # open http://localhost:5173
```
- Sign in with your phone number, then register a pharmacy. It stays "pending verification" until an admin verifies it.
- **Admin**: any number listed in `ADMIN_PHONES` gets the "Admin" tab (pharmacy verification, restricted medicines, doctors, suspicious prescriptions, users).

### 3) Mobile app
```bash
cd mobile
npm install                 # if npm reports a peer dependency conflict: npm install --legacy-peer-deps
cp .env.example .env
```
Edit `.env` and set **your computer's IP address** on the local network (not localhost, because the phone is a different device):
```
EXPO_PUBLIC_API_URL=http://192.168.1.10:4000
```
(Find it with `ipconfig` on Windows or `ifconfig` on macOS/Linux. The phone and the computer must be on the same Wi-Fi network.)

```bash
npx expo start
```
Scan the QR code with Expo Go.

> On first launch the app enables right-to-left layout for Arabic. It takes full effect after the app is reopened once.

---

## End-to-end flow

1. The **patient** types a medicine name or photographs the prescription, then taps "Search".
2. The server immediately rejects restricted medicines (Tramadol, Rivotril, Lyrica…) and sends the request in real time to verified pharmacies that are **open or on duty** within the chosen radius.
3. The **pharmacist** hears an alert, sees the request and the prescription image, and replies: available / partial / unavailable, with a price.
4. The patient sees the responses live, sorted by availability and distance, and can call, get directions, or **book** (pickup or delivery).
5. The patient receives a **4-digit handover code** that the pharmacy cannot see.
6. Pharmacist: confirm → ready (or out for delivery) → **hand over**. Handover requires the correct code and confirming that the original prescription was checked.
7. On handover the prescription is marked "dispensed", so it cannot be used again.

## Protection against fraud and misuse

| Risk | How the code handles it |
|---|---|
| Someone requests a restricted medicine | `is_restricted` flag in the medicines table: the request is rejected and the patient must come in person |
| Using the same prescription twice | The prescription becomes `dispensed` after handover |
| Uploading the same prescription image from another account | SHA-256 fingerprint of the image: it is flagged "suspicious" and shown to the pharmacist and the admin |
| Old prescription | Expires after 90 days |
| Handing the medicine to the wrong person | Handover code + the original paper prescription; locked after 5 wrong attempts |
| Fake pharmacy | Receives no requests until an admin has verified its license |
| Leaking prescription images | Images are stored outside the public folder and only visible to their owner, the pharmacies concerned, and the admin |
| Guessing the login code | The code is hashed, valid for 10 minutes, 5 attempts, at most 5 codes per hour |

---

## What to finish before a real launch

These parts need external accounts or agreements; the code is ready for them:

1. **SMS**: sign up with a provider (Mauritel, Mattel, Chinguitel, or an international provider), then set `SMS_PROVIDER=http` and its URL in `.env`. If the provider's format is different, adapt the `sendSms` function in `backend/src/utils/notify.js`.
2. **Online payment (Bankily, Masrvi, Sedad)**: the chosen payment method is recorded today, and the pharmacy confirms payment manually. Automatic payment needs a merchant account and an API from each bank.
3. **Push notifications**: these need an EAS project. Run `npx eas-cli init` inside `mobile/` (it adds the `projectId` automatically) and notifications will work on real devices.
4. **Google Maps on Android**: works out of the box in Expo Go. A production build needs a Google Maps API key added to `app.json`.
5. **Store release**: `npx eas-cli build -p android`, then `npx eas-cli submit`.
6. **Legal**: check with the Ministry of Health and the pharmacists' association about booking and delivery, and add terms of use and a privacy policy.

## Ideas for the next phase
- Electronic prescriptions: the doctor writes the prescription in the app with a QR code (the schema is ready: `prescriptions.public_code` and `source='electronic'`).
- French language support and voice messages in Hassaniya.
- Medication reminders for chronic illnesses.
- An app for delivery workers (the `delivery` role and the `orders.delivery_user_id` column already exist).

## Deploying to a server
- Run the server behind **HTTPS** (for example Nginx + Let's Encrypt), and set `NODE_ENV=production` and a long, random `JWT_SECRET`.
- Take a daily backup of MySQL and of the `backend/uploads/` folder.
- Build the dashboard with `npm run build` and deploy `dashboard/dist/` to any static file host.
- Add the dashboard URL to `CORS_ORIGINS`.

## API map

| Route | Used by |
|---|---|
| `POST /api/auth/otp/request` · `POST /api/auth/otp/verify` · `GET/PATCH /api/auth/me` | Everyone |
| `GET /api/pharmacies` · `/pharmacies/:id` · `/medicines` · `/doctors` · `/districts` | Public |
| `POST /api/prescriptions` · `GET /prescriptions/:id/image` | Patient (and the pharmacies concerned, for the image) |
| `POST/GET /api/requests` · `GET /requests/:id` · `POST /requests/:id/close` | Patient |
| `POST/GET /api/orders` · `GET /orders/:id` · `POST /orders/:id/cancel` | Patient |
| `/api/portal/*` (pharmacy, staff, requests, orders, shifts, stats) | Pharmacist |
| `/api/admin/*` (stats, pharmacies, medicines, doctors, prescriptions, users) | Admin |

Socket.io events: `request:new`, `order:new` and `order:updated` for the pharmacy; `request:response` and `order:updated` for the patient.
