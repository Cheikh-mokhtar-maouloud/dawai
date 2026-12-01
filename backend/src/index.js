import http from 'node:http';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { Server } from 'socket.io';
import { config } from './config.js';
import { query, one } from './db.js';
import { errorHandler } from './utils/http.js';
import { setIo } from './utils/notify.js';
import { userFromToken } from './middleware/auth.js';
import authRoutes from './routes/auth.js';
import publicRoutes from './routes/public.js';
import patientRoutes from './routes/patient.js';
import portalRoutes from './routes/portal.js';
import adminRoutes from './routes/admin.js';

const app = express();
const corsOrigin = config.corsOrigins.includes('*') ? true : config.corsOrigins;

app.set('trust proxy', 1);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: corsOrigin }));
app.use(express.json({ limit: '200kb' }));

app.get('/api/health', async (_req, res) => {
  await query('SELECT 1');
  res.json({ ok: true, time: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api', publicRoutes);
app.use('/api/portal', portalRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api', patientRoutes);   // آخراً لأن كل مساراته تتطلب تسجيل الدخول

app.use((_req, res) => res.status(404).json({ error: 'المسار غير موجود' }));
app.use(errorHandler);

// ---------- التحديث اللحظي ----------
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: corsOrigin } });
setIo(io);

io.use(async (socket, next) => {
  try {
    socket.user = await userFromToken(socket.handshake.auth?.token);
    next();
  } catch {
    next(new Error('unauthorized'));
  }
});

io.on('connection', async (socket) => {
  socket.join(`user:${socket.user.id}`);
  if (socket.user.role === 'pharmacist' || socket.user.role === 'admin') {
    const s = await one(
      `SELECT p.id FROM pharmacy_staff s JOIN pharmacies p ON p.id = s.pharmacy_id
       WHERE s.user_id = ? AND p.is_verified = 1 AND p.is_active = 1 LIMIT 1`,
      [socket.user.id]
    );
    if (s) socket.join(`pharmacy:${s.id}`);
  }
});

// ---------- مهام دورية: انتهاء صلاحية الطلبات والوصفات ----------
async function housekeeping() {
  try {
    await query(`UPDATE medicine_requests SET status = 'expired' WHERE status = 'open' AND expires_at < NOW()`);
    await query(`UPDATE prescriptions SET status = 'expired' WHERE status IN ('active','flagged') AND expires_at < CURDATE()`);
  } catch (e) {
    console.error('housekeeping:', e.message);
  }
}
setInterval(housekeeping, 60_000).unref();

server.listen(config.port, () => {
  console.log(`✅ API يعمل على http://localhost:${config.port}`);
  housekeeping();
});
