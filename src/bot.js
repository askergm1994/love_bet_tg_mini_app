// Бот: /start, оплата Stars, /paysupport, уведомления «твоя очередь», команды владельца.
import { HEART_PACKS } from "./config.js";
import { heartPack, creditStars, creditStmts } from "./hearts.js";
import { one, stmt } from "./db.js";

export async function tgApi(env, method, body) {
  if (!env.BOT_TOKEN) return { ok: false, description: "no BOT_TOKEN" };
  const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body || {}),
  });
  return r.json();
}

// Кнопка, открывающая мини-приложение (сразу на нужной игре).
function appButton(env, text, params = {}) {
  if (!env.APP_URL) return undefined;
  const u = new URL(env.APP_URL);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return { reply_markup: { inline_keyboard: [[{ text, web_app: { url: u.toString() } }]] } };
}

export async function sendNotifications(env, list) {
  for (const n of list || []) {
    if (!n.to) continue;
    await tgApi(env, "sendMessage", { chat_id: n.to, text: n.text, ...(appButton(env, "Открыть игру", n.game ? { game: n.game } : {}) || {}) })
      .catch(e => console.log("notify failed", e && e.message));
  }
}

export async function createStarsInvoice(env, uid, packId) {
  const pack = heartPack(packId);
  if (!pack) return { error: "bad_pack" };
  const r = await tgApi(env, "createInvoiceLink", {
    title: `${pack.hearts} ♥`,
    description: `${pack.hearts} сердечек для «Ставки на любовь»: покупка викторин, наборов вопросов и приглашений.`,
    payload: `hearts:${pack.id}:${uid}`, currency: "XTR",
    prices: [{ label: `${pack.hearts} ♥`, amount: pack.stars }],
  });
  return r.ok ? { link: r.result } : { error: "invoice", detail: r.description };
}

const isOwner = (env, id) => String(id) === String(env.OWNER_ID || "");

export async function onUpdate(env, db, u) {
  // Telegram спрашивает, можно ли принять оплату: проверяем цену и покупателя.
  if (u.pre_checkout_query) {
    const q = u.pre_checkout_query;
    const [kind, packId, uid] = String(q.invoice_payload).split(":");
    const pack = heartPack(packId);
    const ok = kind === "hearts" && pack && q.currency === "XTR" && q.total_amount === pack.stars && uid === String(q.from.id);
    return tgApi(env, "answerPreCheckoutQuery", ok
      ? { pre_checkout_query_id: q.id, ok: true }
      : { pre_checkout_query_id: q.id, ok: false, error_message: "Цена изменилась. Откройте игру и попробуйте ещё раз." });
  }
  const m = u.message;
  if (!m || !m.from) return;
  const chat = m.chat.id, from = m.from.id;
  const say = (text, extra) => tgApi(env, "sendMessage", { chat_id: chat, text, ...(extra || {}) });

  if (m.successful_payment) {
    const sp = m.successful_payment;
    const got = await creditStars(db, from, sp.telegram_payment_charge_id, sp.invoice_payload, sp.total_amount);
    return say(got ? `Спасибо! +${got} ♥ уже на балансе. Вернитесь в игру 💘` : "Оплата уже учтена.");
  }

  const text = (m.text || "").trim();
  const [cmdRaw, arg, arg2] = text.split(/\s+/, 3);
  const cmd = (cmdRaw || "").replace(/@.*$/, "").toLowerCase();

  if (cmd === "/start") {
    // /start inv_XXXX — пришли по приглашению через бота: открываем игру с этим приглашением
    const params = arg && /^inv_[A-Za-z0-9]+$/.test(arg) ? { start: arg } : {};
    return say("«Ставка на любовь» — игра для двоих: кто лучше знает партнёра, тот и выиграл ставку 💘", appButton(env, "▶ Играть", params));
  }
  if (cmd === "/paysupport")
    return say("Вопросы по оплате: напишите сюда, что случилось, и мы ответим. Если сердечки не пришли после оплаты, мы вернём звёзды.");
  if (cmd === "/terms")
    return say("Сердечки — внутриигровая валюта: на них покупаются викторины, наборы вопросов и приглашения. Сердечки нельзя выиграть, поставить или вывести. "
      + "Ставки игроков приложение только записывает: деньги через приложение не идут. "
      + "Наборы: " + HEART_PACKS.map(p => `${p.hearts} ♥ за ${p.stars} ⭐`).join(", ") + ".");

  if (!isOwner(env, from)) return;
  // Команды владельца
  if (cmd === "/refund") {
    if (!arg) return say("Напишите так: /refund <charge_id> — вернуть звёзды за платёж (id есть в /payments).");
    const p = await one(db, "SELECT * FROM payments WHERE charge_id = ?", arg);
    if (!p) return say("Такого платежа нет.");
    if (p.refunded) return say("Уже возвращено.");
    const r = await tgApi(env, "refundStarPayment", { user_id: p.user_id, telegram_payment_charge_id: p.charge_id });
    if (!r.ok) return say(`Не получилось: ${r.description || "ошибка"}`);
    await db.batch([
      stmt(db, "UPDATE payments SET refunded = 1 WHERE charge_id = ?", p.charge_id),
      stmt(db, "UPDATE users SET hearts = MAX(0, hearts - ?) WHERE id = ?", p.hearts, p.user_id),
      stmt(db, "INSERT INTO ledger (user_id, delta, reason, ref, created_at) VALUES (?, ?, 'refund', ?, ?)", p.user_id, -p.hearts, p.charge_id, Date.now()),
    ]);
    return say(`Звёзды возвращены, ${p.hearts} ♥ списаны у ${p.user_id}.`);
  }
  if (cmd === "/payments") {
    const rows = (await db.prepare("SELECT charge_id, user_id, stars, refunded FROM payments ORDER BY created_at DESC LIMIT 10").all()).results;
    return say(rows.length ? rows.map(r => `${r.user_id}: ${r.stars} ⭐${r.refunded ? " (возврат)" : ""}\n${r.charge_id}`).join("\n\n") : "Платежей пока нет.");
  }
  if (cmd === "/give") {
    const id = Number(arg), n = Number(arg2);
    if (!id || !Number.isInteger(n)) return say("Напишите так: /give ID 50 — начислить сердечки (для проверки).");
    await db.batch(creditStmts(db, id, n, "owner_gift"));
    return say(`Готово: ${id} получил ${n} ♥.`);
  }
  if (cmd === "/stats") {
    const s = await one(db, `SELECT (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM games WHERE status = 'finished') AS finished,
                                    (SELECT COUNT(*) FROM games WHERE accepted_at IS NOT NULL) AS accepted, (SELECT COUNT(*) FROM games) AS games,
                                    (SELECT COALESCE(SUM(stars), 0) FROM payments WHERE refunded = 0) AS stars`);
    return say(`Игроков: ${s.users}\nИгр создано: ${s.games}, принято: ${s.accepted}, доиграно: ${s.finished}\nStars: ${s.stars}`);
  }
  if (cmd === "/help") return say("Команды владельца:\n/stats — цифры\n/payments — последние платежи\n/refund charge_id — вернуть звёзды\n/give ID N — начислить сердечки");
}

export async function setup(env, origin) {
  const hook = await tgApi(env, "setWebhook", { url: `${origin}/tg`, secret_token: env.WEBHOOK_SECRET, allowed_updates: ["message", "pre_checkout_query"], drop_pending_updates: true });
  const cmds = await tgApi(env, "setMyCommands", { commands: [
    { command: "start", description: "Играть" }, { command: "terms", description: "Условия" }, { command: "paysupport", description: "Помощь с оплатой" },
  ] });
  const me = await tgApi(env, "getMe");
  return { ok: hook.ok && cmds.ok && me.ok, hook, cmds, me };
}
