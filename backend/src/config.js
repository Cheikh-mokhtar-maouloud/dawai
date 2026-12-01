import 'dotenv/config';

const env = process.env;

export const config = {
  port: Number(env.PORT || 4000),
  isProd: env.NODE_ENV === 'production',
  db: {
    host: env.DB_HOST || 'localhost',
    port: Number(env.DB_PORT || 3306),
    user: env.DB_USER || 'root',
    password: env.DB_PASSWORD || '',
    database: env.DB_NAME || 'dawai',
  },
  jwtSecret: env.JWT_SECRET || 'dev-secret-change-me',
  adminPhones: (env.ADMIN_PHONES || '').split(',').map((s) => s.trim()).filter(Boolean),
  corsOrigins: (env.CORS_ORIGINS || '*').split(',').map((s) => s.trim()),
  sms: {
    provider: env.SMS_PROVIDER || 'console',
    httpUrl: env.SMS_HTTP_URL,
    httpToken: env.SMS_HTTP_TOKEN,
  },
  requestTtlMinutes: Number(env.REQUEST_TTL_MINUTES || 120),
  uploadDir: new URL('../uploads/prescriptions/', import.meta.url),
};

if (config.isProd && config.jwtSecret === 'dev-secret-change-me') {
  throw new Error('JWT_SECRET must be set in production');
}
