// إنشاء قاعدة البيانات والجداول وإضافة بيانات تجريبية
// الاستعمال: npm run db:init            (الجداول + البيانات التجريبية)
//            npm run db:init -- --no-seed (الجداول فقط)
//            npm run db:init -- --reset   (حذف القاعدة وإعادة إنشائها)
import fs from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { config } from '../src/config.js';

const args = process.argv.slice(2);
const { database, ...conn } = config.db;

const c = await mysql.createConnection({ ...conn, multipleStatements: true, timezone: 'Z' });
await c.query("SET time_zone = '+00:00'");
if (args.includes('--reset')) {
  await c.query(`DROP DATABASE IF EXISTS \`${database}\``);
  console.log(`🗑  حُذفت ${database}`);
}
await c.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
await c.query(`USE \`${database}\``);

const [tables] = await c.query('SHOW TABLES');
if (tables.length) {
  console.log('ℹ️  الجداول موجودة بالفعل، لم يتغير شيء (استعمل --reset لإعادة الإنشاء)');
} else {
  await c.query(await fs.readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  console.log('✅ أُنشئت الجداول');
  if (!args.includes('--no-seed')) {
    await c.query(await fs.readFile(new URL('../db/seed.sql', import.meta.url), 'utf8'));
    console.log('✅ أضيفت البيانات التجريبية');
  }
}
await c.end();
