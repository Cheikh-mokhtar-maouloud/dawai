export class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

export const bad = (msg, extra) => new HttpError(400, msg, extra);
export const notFound = (msg = 'غير موجود') => new HttpError(404, msg);
export const forbidden = (msg = 'غير مسموح') => new HttpError(403, msg);

/** يغلف الدوال غير المتزامنة حتى تصل أخطاؤها إلى معالج الأخطاء */
export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** يتحقق من المدخلات بمخطط zod ويرمي خطأ 400 مفهوماً */
export function parse(schema, data) {
  const r = schema.safeParse(data);
  if (!r.success) {
    const first = r.error.issues[0];
    throw bad(`مدخلات غير صحيحة: ${first.path.join('.') || ''} ${first.message}`.trim());
  }
  return r.data;
}

export function errorHandler(err, req, res, _next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, ...err.extra });
  }
  if (err?.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'حجم الصورة كبير جداً (الحد 8 ميغابايت)' });
  }
  console.error(err);
  res.status(500).json({ error: 'خطأ في الخادم' });
}
