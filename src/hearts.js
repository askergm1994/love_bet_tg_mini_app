// Сердечки: баланс, бонусы, покупки. Сердечки нельзя выиграть, поставить или вывести.
import { HEARTS, HEART_PACKS, moscowDay } from "./config.js";
import { GAMES, gameItem, packItem } from "./games/index.js";
import { one, all, stmt, fail } from "./db.js";

const now = () => Date.now();

// Находит игрока или создаёт его со стартовым балансом (один раз на Telegram ID).
// startParam вида inv_<код> запоминает, чьё приглашение привело нового игрока.
export async function ensureUser(db, tg, startParam = "") {
  const name = String(tg.first_name || "").slice(0, 64);
  const username = tg.username ? String(tg.username).slice(0, 64) : null;
  const existing = await one(db, "SELECT * FROM users WHERE id = ?", tg.id);
  if (existing) {
    if (existing.first_name !== name || existing.username !== username)
      await stmt(db, "UPDATE users SET first_name = ?, username = ? WHERE id = ?", name, username, tg.id).run();
    return { ...existing, first_name: name, username };
  }
  let referredBy = null;
  const m = /^inv_([A-Za-z0-9]+)$/.exec(startParam || "");
  if (m) {
    const g = await one(db, "SELECT creator_id FROM games WHERE invite_code = ?", m[1]);
    if (g && g.creator_id !== tg.id) referredBy = g.creator_id;
  }
  const t = now();
  await db.batch([
    stmt(db, "INSERT OR IGNORE INTO users (id, first_name, username, hearts, referred_by, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      tg.id, name, username, HEARTS.start, referredBy, t),
    stmt(db, "INSERT INTO ledger (user_id, delta, reason, created_at) SELECT ?, ?, 'start', ? WHERE changes() = 1", tg.id, HEARTS.start, t),
  ]);
  return one(db, "SELECT * FROM users WHERE id = ?", tg.id);
}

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
  if (!r[0].meta.changes) fail("bonus_taken", "Сегодняшний бонус уже получен. Загляни завтра!");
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
  if (price == null) fail("bad_item", "Такого товара нет.");
  const [kind, id] = item.split(":");
  if (kind === "pack" && !(await owned(db, uid)).includes(gameItem(id)))
    fail("need_game", "Сначала купи саму викторину.");
  const t = now();
  // Покупка записывается, только если хватает сердечек и её ещё нет; списание — только вслед за записью.
  const r = await db.batch([
    stmt(db, "INSERT OR IGNORE INTO purchases (user_id, item, created_at) SELECT ?, ?, ? WHERE (SELECT hearts FROM users WHERE id = ?) >= ?",
      uid, item, t, uid, price),
    stmt(db, "UPDATE users SET hearts = hearts - ? WHERE id = ? AND changes() = 1", price, uid),
    stmt(db, "INSERT INTO ledger (user_id, delta, reason, ref, created_at) SELECT ?, ?, 'buy', ?, ? WHERE changes() = 1", uid, -price, item, t),
  ]);
  if (!r[0].meta.changes) {
    if ((await owned(db, uid)).includes(item)) fail("owned", "Это уже куплено.");
    fail("no_hearts", "Не хватает сердечек.");
  }
  return item;
}

export const heartPack = id => HEART_PACKS.find(p => p.id === id) || null;

// Оплата Stars прошла: начисляем сердечки один раз на платёж.
export async function creditStars(db, uid, chargeId, payload, stars) {
  const [, packId] = String(payload).split(":");
  const pack = heartPack(packId);
  if (!pack) return 0;
  const r = await db.batch([
    stmt(db, "INSERT OR IGNORE INTO payments (charge_id, user_id, stars, hearts, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      chargeId, uid, stars, pack.hearts, payload, now()),
    stmt(db, "UPDATE users SET hearts = hearts + ? WHERE id = ? AND changes() = 1", pack.hearts, uid),
    stmt(db, "INSERT INTO ledger (user_id, delta, reason, ref, created_at) SELECT ?, ?, 'stars', ?, ? WHERE changes() = 1", uid, pack.hearts, chargeId, now()),
  ]);
  return r[0].meta.changes ? pack.hearts : 0;
}

// Каталог для экрана: мини-игры, их наборы и что из этого куплено.
export function catalog(ownedItems) {
  return Object.values(GAMES).map(g => ({
    id: g.id, title: g.title, description: g.description, price: g.price,
    owned: ownedItems.includes(gameItem(g.id)),
    packs: Object.values(g.packs).map(p => ({
      id: p.id, title: p.title, price: p.price,
      owned: p.price === 0 || ownedItems.includes(packItem(g.id, p.id)),
    })),
  }));
}
