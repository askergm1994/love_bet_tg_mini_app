// Бот: /start с выбором языка, /language, оплата Stars, /paysupport, уведомления «твоя очередь», команды владельца.
import { HEART_PACKS } from "./config.js";
import { heartPack, parsePayload, creditStars, creditStmts, ensureUser, setLang, userPayments, markRefunded } from "./hearts.js";
import { one, stmt } from "./db.js";
import { REFUND_DAYS } from "./config.js";
import { LANGS, LANG_NAMES, t, normLang, userLang, isLang } from "./i18n.js";

export async function tgApi(env, method, body) {
  if (!env.BOT_TOKEN) return { ok: false, description: "no BOT_TOKEN" };
  const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body || {}),
  });
  return r.json();
}

// Сообщение-приглашение для shareMessage в мини-приложении: текст + кнопка «Играть» со ссылкой.
export function prepareInviteMessage(env, userId, link, lang) {
  return tgApi(env, "savePreparedInlineMessage", {
    user_id: userId, allow_user_chats: true, allow_group_chats: true,
    result: { type: "article", id: `inv${Date.now()}`, title: t(lang, "share_title"),
      input_message_content: { message_text: t(lang, "share_msg") },
      reply_markup: { inline_keyboard: [[{ text: t(lang, "share_btn"), url: link }]] } },
  });
}

// Кнопка, открывающая мини-приложение (сразу на нужной игре).
function appKey(env, text, params = {}) {
  if (!env.APP_URL) return null;
  const u = new URL(env.APP_URL);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return { text, web_app: { url: u.toString() } };
}
function appButton(env, text, params = {}) {
  const b = appKey(env, text, params);
  return b ? { reply_markup: { inline_keyboard: [[b]] } } : undefined;
}

// Выбор языка: 4 кнопки с флагами. В данные кнопки кладём приглашение, если пришли по нему.
function langKeyboard(inv) {
  const k = LANGS.map(l => ({ text: LANG_NAMES[l], callback_data: `lang:${l}${inv ? ":" + inv : ""}` }));
  return { reply_markup: { inline_keyboard: [k.slice(0, 2), k.slice(2, 4)] } };
}
// Приветствие на языке игрока: «Играть» и «Язык».
function welcome(env, lang, inv) {
  const rows = [];
  const play = appKey(env, t(lang, "play"), inv ? { start: inv } : {});
  if (play) rows.push([play]);
  rows.push([{ text: t(lang, "change_lang"), callback_data: `langmenu${inv ? ":" + inv : ""}` }]);
  return { text: t(lang, "welcome"), reply_markup: { inline_keyboard: rows } };
}
const INV = /^inv_[A-Za-z0-9]+$/;

async function langOf(env, uid) {
  if (!env.DB) return normLang(null);
  const u = await one(env.DB, "SELECT lang, tg_lang FROM users WHERE id = ?", uid).catch(() => null);
  return userLang(u);
}

// Уведомления: { to, game, key, vars } — текст на языке получателя.
export async function sendNotifications(env, list) {
  for (const n of list || []) {
    if (!n.to) continue;
    const lang = await langOf(env, n.to);
    const text = n.key ? t(lang, n.key, n.vars) : n.text;
    await tgApi(env, "sendMessage", { chat_id: n.to, text, ...(appButton(env, t(lang, "open_game"), n.game ? { game: n.game } : {}) || {}) })
      .catch(e => console.log("notify failed", e && e.message));
  }
}

export async function createStarsInvoice(env, uid, packId, lang) {
  const pack = heartPack(packId);
  if (!pack) return { error: "bad_pack" };
  const r = await tgApi(env, "createInvoiceLink", {
    title: `${pack.hearts} ♥`,
    description: t(lang, "invoice_desc", { n: pack.hearts }),
    payload: `hearts:${pack.id}:${uid}`, currency: "XTR",
    prices: [{ label: `${pack.hearts} ♥`, amount: pack.stars }],
  });
  return r.ok ? { link: r.result } : { error: "invoice", detail: r.description };
}

const isOwner = (env, id) => String(id) === String(env.OWNER_ID || "");
const notifyOwner = (env, text, extra) => env.OWNER_ID
  ? tgApi(env, "sendMessage", { chat_id: env.OWNER_ID, text, ...(extra || {}) }).catch(() => null) : null;
const fmtDate = ms => new Date(ms + 3 * 3600e3).toISOString().slice(0, 10).split("-").reverse().join(".");

// Вернуть звёзды в Telegram и списать купленные сердечки. Повтор безопасен: второй раз Telegram ответит ошибкой,
// а если Telegram уже вернул, но база не успела, — CHARGE_ALREADY_REFUNDED тоже считаем успехом.
async function refundPayment(env, db, p) {
  if (p.refunded) return { ok: false, error: "уже возвращено", already: true };
  const r = await tgApi(env, "refundStarPayment", { user_id: p.user_id, telegram_payment_charge_id: p.charge_id });
  if (!r.ok && !/ALREADY_REFUNDED/i.test(r.description || "")) return { ok: false, error: r.description || "ошибка Telegram" };
  const took = await markRefunded(db, p.charge_id);
  return took == null ? { ok: false, error: "уже возвращено", already: true } : { ok: true, took };
}

// /paysupport: условия возврата и последние платежи игрока с кнопками «↩️ Вернуть».
async function paySupport(env, db, uid, lang, say) {
  const pays = await userPayments(db, uid);
  if (!pays.length) return say(t(lang, "paysupport", { days: REFUND_DAYS }) + "\n\n" + t(lang, "ps_none"));
  const lines = pays.map(p => `${fmtDate(p.created_at)} — ${p.stars} ⭐ → ${p.hearts} ♥${p.refunded ? " · " + t(lang, "ps_refunded") : ""}`);
  const kb = pays.filter(p => !p.refunded).map(p => [{ text: t(lang, "ps_refund_btn", { stars: p.stars, date: fmtDate(p.created_at) }), callback_data: `refund:${p.n}` }]);
  return say(`${t(lang, "paysupport", { days: REFUND_DAYS })}\n\n${t(lang, "ps_list")}\n${lines.join("\n")}`,
    kb.length ? { reply_markup: { inline_keyboard: kb } } : undefined);
}

// Нажата кнопка возврата. Игрок: сразу, если сердечки не потрачены и не прошло REFUND_DAYS; иначе — заявка владельцу.
// Владелец (oref): возврат в любом случае. Возвращает текст ответа на языке нажавшего.
async function refundButton(env, db, who, byOwner, n) {
  const p = await one(db, "SELECT rowid AS n, * FROM payments WHERE rowid = ?", n);
  if (byOwner) {
    if (!isOwner(env, who)) return "—";
    if (!p) return "Такого платежа нет.";
    const r = await refundPayment(env, db, p);
    if (r.ok) {
      const pl = await langOf(env, p.user_id);
      await tgApi(env, "sendMessage", { chat_id: p.user_id, text: t(pl, "ps_done", { stars: p.stars, n: r.took }) }).catch(() => null);
      return `Звёзды возвращены (${p.stars} ⭐), списано ${r.took} ♥ у ${p.user_id}.`;
    }
    return `Не получилось: ${r.error}`;
  }
  const lang = await langOf(env, who);
  if (!p || p.user_id !== who) return t(lang, "ps_not_found");
  if (p.refunded) return t(lang, "ps_already");
  const me = (await userPayments(db, who)).find(x => x.n === n);
  if (me && me.auto) {
    const r = await refundPayment(env, db, p);
    if (r.ok) {
      await notifyOwner(env, `↩️ Автовозврат: ${p.user_id} — ${p.stars} ⭐, списано ${r.took} ♥.`);
      return t(lang, "ps_done", { stars: p.stars, n: r.took });
    }
    if (r.already) return t(lang, "ps_already");
    return t(lang, "ps_error");
  }
  // Сердечки уже потрачены или прошло много времени — решает владелец.
  const sent = await notifyOwner(env, `🙋 Просьба вернуть звёзды: ${p.user_id} — ${p.stars} ⭐ (${p.hearts} ♥) от ${fmtDate(p.created_at)}. Сердечки уже потрачены или прошло больше ${REFUND_DAYS} дн.`,
    { reply_markup: { inline_keyboard: [[{ text: `↩️ Вернуть ${p.stars} ⭐`, callback_data: `oref:${p.n}` }]] } });
  return sent ? t(lang, "ps_requested") : t(lang, "ps_error");
}

export async function onUpdate(env, db, u) {
  // Telegram спрашивает, можно ли принять оплату: проверяем цену и покупателя.
  if (u.pre_checkout_query) {
    const q = u.pre_checkout_query;
    const p = parsePayload(q.invoice_payload);
    const ok = p && q.currency === "XTR" && q.total_amount === p.pack.stars && p.uid === q.from.id;
    return tgApi(env, "answerPreCheckoutQuery", ok
      ? { pre_checkout_query_id: q.id, ok: true }
      : { pre_checkout_query_id: q.id, ok: false, error_message: t(await langOf(env, q.from.id), "price_changed") });
  }

  // Нажата кнопка: выбор языка (lang:<код>[:inv_…]) или «🌐 Язык» (langmenu[:inv_…]).
  if (u.callback_query) {
    const c = u.callback_query, data = String(c.data || "");
    const msg = c.message;
    const [kind, a, b] = data.split(":");
    if (kind === "langmenu") {
      await tgApi(env, "answerCallbackQuery", { callback_query_id: c.id });
      return msg && tgApi(env, "editMessageText", { chat_id: msg.chat.id, message_id: msg.message_id, text: t("ru", "choose_lang"), ...langKeyboard(INV.test(a || "") ? a : "") });
    }
    if (kind === "lang" && isLang(a)) {
      await ensureUser(db, c.from);
      await setLang(db, c.from.id, a);
      await tgApi(env, "answerCallbackQuery", { callback_query_id: c.id, text: t(a, "lang_saved") });
      const w = welcome(env, a, INV.test(b || "") ? b : "");
      return msg && tgApi(env, "editMessageText", { chat_id: msg.chat.id, message_id: msg.message_id, ...w });
    }
    // «↩️ Вернуть» в /paysupport (refund:<номер платежа>) и «Вернуть» у владельца (oref:<номер>).
    if ((kind === "refund" || kind === "oref") && /^\d+$/.test(a || "")) {
      const done = await refundButton(env, db, c.from.id, kind === "oref", Number(a));
      await tgApi(env, "answerCallbackQuery", { callback_query_id: c.id });
      return msg && tgApi(env, "sendMessage", { chat_id: msg.chat.id, text: done });
    }
    return tgApi(env, "answerCallbackQuery", { callback_query_id: c.id });
  }

  const m = u.message;
  if (!m || !m.from) return;
  const chat = m.chat.id, from = m.from.id;
  const say = (text, extra) => tgApi(env, "sendMessage", { chat_id: chat, text, ...(extra || {}) });
  const lang = () => langOf(env, from);

  if (m.successful_payment) {
    const sp = m.successful_payment;
    const r = await creditStars(db, from, sp.telegram_payment_charge_id, sp.invoice_payload, sp.total_amount, sp.currency);
    const l = await lang();
    if (r.bad || r.hearts) await notifyOwner(env, `${r.bad ? "⚠️ Платёж не совпал со счётом, сердечки не начислены (вернуть: /paysupport у игрока или /refund)." : "💰 Покупка"}: ${m.from.first_name || ""} (${from}) — ${sp.total_amount} ⭐ → ${r.hearts} ♥`);
    return say(r.dup ? t(l, "paid_dup") : r.bad ? t(l, "paid_bad") : t(l, "paid", { n: r.hearts }));
  }

  const text = (m.text || "").trim();
  const [cmdRaw, arg, arg2] = text.split(/\s+/, 3);
  const cmd = (cmdRaw || "").replace(/@.*$/, "").toLowerCase();

  if (cmd === "/start") {
    // /start inv_XXXX — пришли по приглашению через бота: после выбора языка откроем игру с этим приглашением.
    const inv = arg && INV.test(arg) ? arg : "";
    const user = await ensureUser(db, m.from, inv);
    // Язык ещё не выбран — сначала предлагаем выбрать (флаги), иначе сразу приветствие на выбранном языке.
    if (!isLang(user.lang)) return say(t("ru", "choose_lang"), langKeyboard(inv));
    const w = welcome(env, user.lang, inv);
    return say(w.text, { reply_markup: w.reply_markup });
  }
  if (cmd === "/language" || cmd === "/lang") return say(t("ru", "choose_lang"), langKeyboard(""));
  if (cmd === "/paysupport") return paySupport(env, db, from, await lang(), say);
  if (cmd === "/terms") {
    const l = await lang();
    return say(t(l, "terms", { packs: HEART_PACKS.map(p => `${p.hearts} ♥ = ${p.stars} ⭐`).join(", ") }));
  }

  if (!isOwner(env, from)) return;
  // Команды владельца
  if (cmd === "/refund") {
    if (!arg) return say("Напишите так: /refund <charge_id> — вернуть звёзды за платёж (id есть в /payments).");
    const p = await one(db, "SELECT * FROM payments WHERE charge_id = ?", arg);
    if (!p) return say("Такого платежа нет.");
    if (p.refunded) return say("Уже возвращено.");
    const r = await refundPayment(env, db, p);
    return say(r.ok ? `Звёзды возвращены, списано ${r.took} ♥ у ${p.user_id}.` : `Не получилось: ${r.error}`);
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
  const hook = await tgApi(env, "setWebhook", { url: `${origin}/tg`, secret_token: env.WEBHOOK_SECRET,
    allowed_updates: ["message", "pre_checkout_query", "callback_query"], drop_pending_updates: true });
  // Меню команд и описание бота на языке Telegram пользователя. Без кода языка — английский.
  const codes = { "": "en", ru: "ru", uk: "ru", be: "ru", kk: "ru", uz: "ru", en: "en", tr: "tr", az: "tr", ka: "ka" };
  let cmdsOk = true;
  for (const [code, l] of Object.entries(codes)) {
    const lc = code ? { language_code: code } : {};
    const r = await tgApi(env, "setMyCommands", { ...lc, commands: [
      { command: "start", description: t(l, "cmd_start") }, { command: "language", description: t(l, "cmd_language") },
      { command: "terms", description: t(l, "cmd_terms") }, { command: "paysupport", description: t(l, "cmd_paysupport") },
    ] });
    await tgApi(env, "setMyDescription", { ...lc, description: t(l, "bot_desc") });
    await tgApi(env, "setMyShortDescription", { ...lc, short_description: t(l, "bot_short") });
    cmdsOk = cmdsOk && r.ok;
  }
  const me = await tgApi(env, "getMe");
  return { ok: hook.ok && cmdsOk && me.ok, hook, me };
}
