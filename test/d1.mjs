// Мини-копия Cloudflare D1 поверх node:sqlite — только для тестов.
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";

class Stmt {
  constructor(db, sql) { this.db = db; this.sql = sql; this.args = []; }
  bind(...args) { const s = new Stmt(this.db, this.sql); s.args = args.map(a => (a === undefined ? null : typeof a === "boolean" ? Number(a) : a)); return s; }
  _p() { return this.db.prepare(this.sql); }
  async first() { return this._p().get(...this.args) ?? null; }
  async all() { return { results: this._p().all(...this.args), success: true }; }
  async run() { const r = this._p().run(...this.args); return { success: true, meta: { changes: Number(r.changes) } }; }
  _runSync() {
    const p = this._p();
    if (/^\s*select/i.test(this.sql)) return { results: p.all(...this.args), meta: { changes: 0 } };
    const r = p.run(...this.args); return { results: [], meta: { changes: Number(r.changes) } };
  }
}

export function makeD1(migrationsDir = new URL("../migrations/", import.meta.url)) {
  const db = new DatabaseSync(":memory:");
  for (const f of readdirSync(migrationsDir).filter(f => f.endsWith(".sql")).sort())
    db.exec(readFileSync(new URL(f, migrationsDir), "utf8"));
  return {
    raw: db,
    prepare: sql => new Stmt(db, sql),
    async batch(list) {
      db.exec("BEGIN");
      try { const out = list.map(s => s._runSync()); db.exec("COMMIT"); return out; }
      catch (e) { db.exec("ROLLBACK"); throw e; }
    },
  };
}
