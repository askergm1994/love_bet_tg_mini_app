import { t, DEFAULT_LANG } from "./i18n.js";
// Короткие обёртки над D1.
export const one = (db, sql, ...args) => db.prepare(sql).bind(...args).first();
export const all = async (db, sql, ...args) => (await db.prepare(sql).bind(...args).all()).results || [];
export const run = (db, sql, ...args) => db.prepare(sql).bind(...args).run();
export const stmt = (db, sql, ...args) => db.prepare(sql).bind(...args);

// Ошибка для игрока: code — для экрана, key/vars — текст из src/i18n.js (переводится на язык игрока).
export class AppError extends Error {
  constructor(code, key, status = 400, vars = {}) { super(t(DEFAULT_LANG, key, vars)); this.code = code; this.key = key; this.vars = vars; this.status = status; }
}
export const fail = (code, key, status, vars) => { throw new AppError(code, key, status || 400, vars); };
