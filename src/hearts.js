// Сердечки: баланс, бонусы, покупки. Сердечки нельзя выиграть, поставить или вывести.
import { HEARTS, HEART_PACKS, REFUND_DAYS, moscowDay } from "./config.js";
import { GAMES, gameItem, packItem } from "./games/index.js";
import { one, all, stmt, fail } from "./db.js";

const now = () => Date.now();

// Находит игрока или создаёт его со стартовым балансом (один раз на Telegram ID).
// startParam вида inv_<код> запоминает, чьё приглашение привело нового игрока.
export async function ensureUser(db, tg, startParam = "") {
  const name = String(tg.first_name || "").slice(0, 64);
  const username = tg.username ? String(tg.username).slice(0, 64) : null;
  const tgLang = tg.language_code ? String(tg.language_code).slice(0, 16) : null;
  const existing = await one(db, "SELECT * FROM users WHERE id = ?", tg.id);
  if (existing) {
    const lang = tgLang || existing.tg_lang;
    if (existing.first_name !== name || existing.username !== username || existing.tg_lang !== lang)
      await stmt(db, "UPDATE users SET first_name = ?, username = ?, tg_lang = ? WHERE id = ?", name, username, lang, tg.id).run();
    return { ...existing, first_name: name, username, tg_lang: lang };
  }
  let referredBy = null;
  const m = /^inv_([A-Za-z0-9]+)$/.exec(startParam || "");
  if (m) {
    const g = await one(db, "SELECT creator_id FROM games WHERE invite_code = ?", m[1]);
    if (g && g.creator_id !== tg.id) referredBy = g.creator_id;
  }
  const t = now();
  await db.batch([
    stmt(db, "INSERT OR IGNORE INTO users (id, first_name, username, hearts, referred_by, tg_lang, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      tg.id, name, username, HEARTS.start, referredBy, tgLang, t),
    stmt(db, "INSERT INTO ledger (user_id, delta, reason, created_at) SELECT ?, ?, 'start', ? WHERE changes() = 1", tg.id, HEARTS.start, t),
  ]);
  return one(db, "SELECT * FROM users WHERE id = ?", tg.id);
}

// Сохранить выбранный язык (ru / en / tr / ka).
export const setLang = (db, uid, lang) => stmt(db, "UPDATE users SET lang = ? WHERE id = ?", lang, uid).run();

export const owned = async (db, uid) => (await all(db, "SELECT item FROM purchases WHERE user_id = ?", uid)).map(r => r.item);

// Начислить сердечки (бонус, Stars, приглашение). Возвращает операторы для db.batch.
export const creditStmts = (db, uid, amount, reason, ref = null) => [
  stmt(db, "UPDATE users SET hearts = hearts + ? WHERE id = ?", amount, uid),
  stmt(db, "INSERT INTO ledger (user_id, delta, reason, ref, created_at) VALUES (?, ?, ?, ?, ?)", uid, amount, reason, ref, now()),
];

export async function dailyBonus(db, uid) {
  const day = moscowDay();
  const r = await db.batch([
    stmt(db, "UPDATE users SET hearts = hearts + ?, last_bonus_day = ? WHERE id = ? AND (last_bonus_day IS NULL OR last_bonus_day <> ?)",
      HEARTS.daily, day, uid, day),
    stmt(db, "INSERT INTO ledger (user_id, delta, reason, ref, created_at) SELECT ?, ?, 'daily', ?, ? WHERE changes() = 1", uid, HEARTS.daily, day, now()),
  ]);
  if (!r[0].meta.changes) fail("bonus_taken", "e_bonus_taken");
  return HEARTS.daily;
}

// Цена вещи из каталога: 'game:know_me' или 'pack:know_me:pack2'.
export function itemPrice(item) {
  const [kind, id, pack] = String(item).split(":");
  const game = GAMES[id];
  if (!game) return null;
  if (kind === "game" && !pack) return game.price;
  if (kind === "pack" && game.packs[pack] && game.packs[pack].price > 0) return game.packs[pack].price;
  return null;
}

export async function buy(db, uid, item) {
  const price = itemPrice(item);
  if (price == null) fail("bad_item", "e_bad_item");
  const [kind, id] = item.split(":");
  if (kind === "pack" && !(await owned(db, uid)).includes(gameItem(id)))
    fail("need_game", "e_buy_game_first");
  const t = now();
  // Покупка записывается, только если хватает сердечек и её ещё нет; списание — только вслед за записью.
  const r = await db.batch([
    stmt(db, "INSERT OR IGNORE INTO purchases (user_id, item, created_at) SELECT ?, ?, ? WHERE (SELECT hearts FROM users WHERE id = ?) >= ?",
      uid, item, t, uid, price),
    stmt(db, "UPDATE users SET hearts = hearts - ? WHERE id = ? AND changes() = 1", price, uid),
    stmt(db, "INSERT INTO ledger (user_id, delta, reason, ref, created_at) SELECT ?, ?, 'buy', ?, ? WHERE changes() = 1", uid, -price, item, t),
  ]);
  if (!r[0].meta.changes) {
    if ((await owned(db, uid)).includes(item)) fail("owned", "e_owned");
    fail("no_hearts", "e_no_hearts");
  }
  return item;
}

export const heartPack = id => HEART_PACKS.find(p => p.id === id) || null;

// Разбор payload счёта: hearts:<набор>:<id игрока>.
export function parsePayload(payload) {
  const [kind, packId, uid] = String(payload || "").split(":");
  const pack = kind === "hearts" ? heartPack(packId) : null;
  return pack ? { pack, uid: Number(uid) } : null;
}

// Оплата Stars прошла: начисляем сердечки ровно один раз на платёж (charge_id — ключ).
// Если payload или сумма не сходятся (не должно случаться: Telegram их уже проверил в pre_checkout),
// платёж всё равно записываем с 0 ♥, чтобы его можно было вернуть через /paysupport.
// Возвращает { hearts, dup, bad }.
export async function creditStars(db, uid, chargeId, payload, stars, currency = "XTR") {
  const p = parsePayload(payload);
  const good = p && currency === "XTR" && stars === p.pack.stars && p.uid === uid;
  const hearts = good ? p.pack.hearts : 0;
  const t = now();
  const r = await db.batch([
    stmt(db, "INSERT OR IGNORE INTO payments (charge_id, user_id, stars, hearts, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      chargeId, uid, stars, hearts, String(payload || ""), t),
    stmt(db, "UPDATE users SET hearts = hearts + ? WHERE id = ? AND changes() = 1", hearts, uid),
    stmt(db, "INSERT INTO ledger (user_id, delta, reason, ref, created_at) SELECT ?, ?, 'stars', ?, ? WHERE changes() = 1", uid, hearts, chargeId, t),
  ]);
  if (!r[0].meta.changes) return { hearts: 0, dup: true };
  return { hearts, bad: !good };
}

// Платежи игрока для /paysupport: последние 5, с отметкой, можно ли вернуть сразу.
// Сразу (без владельца) возвращаем, если купленные сердечки ещё не потрачены и прошло не больше REFUND_DAYS.
export async function userPayments(db, uid, ms = now()) {
  const u = await one(db, "SELECT hearts FROM users WHERE id = ?", uid);
  const rows = await all(db, "SELECT rowid AS n, * FROM payments WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 5", uid);
  return rows.map(p => ({ ...p, auto: !p.refunded && ms - p.created_at <= REFUND_DAYS * 86400e3 && (u ? u.hearts : 0) >= p.hearts }));
}

// Отметить возврат в базе: списываем купленные сердечки, но не ниже нуля (в журнал — сколько реально списали).
// Повторный вызов ничего не делает. Возвращает списанное или null, если уже возвращено.
export async function markRefunded(db, chargeId) {
  const p = await one(db, "SELECT * FROM payments WHERE charge_id = ?", chargeId);
  if (!p || p.refunded) return null;
  const u = await one(db, "SELECT hearts FROM users WHERE id = ?", p.user_id);
  const take = Math.min(p.hearts, Math.max(0, u ? u.hearts : 0));
  const t = now();
  const r = await db.batch([
    stmt(db, "UPDATE payments SET refunded = 1 WHERE charge_id = ? AND refunded = 0", chargeId),
    stmt(db, "UPDATE users SET hearts = hearts - ? WHERE id = ? AND changes() = 1", take, p.user_id),
    stmt(db, "INSERT INTO ledger (user_id, delta, reason, ref, created_at) SELECT ?, ?, 'refund', ?, ? WHERE changes() = 1", p.user_id, -take, chargeId, t),
  ]);
  return r[0].meta.changes ? take : null;
}

// Каталог для экрана: мини-игры, их наборы и что из этого куплено.
export function catalog(ownedItems, lang) {
  return Object.values(GAMES).map(g => ({
    id: g.id, ...g.info(lang), price: g.price,
    owned: ownedItems.includes(gameItem(g.id)),
    packs: Object.values(g.packs).map(p => ({
      id: p.id, title: g.packTitle(p.id, lang), price: p.price,
      owned: p.price === 0 || ownedItems.includes(packItem(g.id, p.id)),
    })),
  }));
}
