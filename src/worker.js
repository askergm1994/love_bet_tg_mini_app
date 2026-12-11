// Cloudflare Worker «Ставка на любовь»: API мини-приложения, вебхук бота. Экраны отдаёт Workers Static Assets (папка public/).
import { verifyInitData } from "./auth.js";
import { AppError, one } from "./db.js";
import { HEARTS, HEART_PACKS, STAKES, moscowDay } from "./config.js";
import { ensureUser, owned, dailyBonus, buy, catalog, setLang } from "./hearts.js";
import { t, normLang, userLang, isLang } from "./i18n.js";
import * as shell from "./shell.js";
import { onUpdate, sendNotifications, createStarsInvoice, setup, prepareInviteMessage } from "./bot.js";

// Готовое сообщение-приглашение для окна Telegram «Поделиться» (shareMessage сообщает, отправлено ли оно).
// Если бот не смог его подготовить, приложение откроет обычное окно отправки ссылки.
async function prepareShare(env, db, user, gameId) {
  const v = await shell.view(db, env, gameId, user.id, user.lang);
  if (!v.invite) return { msgId: null };
  const r = await prepareInviteMessage(env, user.id, v.invite.link, user.lang).catch(() => null);
  return { msgId: r && r.ok ? r.result.id : null };
}

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
});

// Кто делает запрос. Заголовок: Authorization: tma <initData>.
// Для проверки в обычном браузере (DEV_AUTH=1): X-Dev-User: <id>:<имя>.
async function authenticate(req, env) {
  const h = req.headers.get("authorization") || "";
  if (h.startsWith("tma ")) return verifyInitData(h.slice(4), env.BOT_TOKEN);
  if (env.DEV_AUTH === "1") {
    const d = req.headers.get("x-dev-user") || "";
    const m = /^(\d+):(.*)$/.exec(d);
    if (m) return { user: { id: Number(m[1]), first_name: decodeURIComponent(m[2]) || "Игрок" }, startParam: req.headers.get("x-dev-start") || "" };
  }
  return null;
}

async function api(req, env, ctx, url, state) {
  const db = env.DB;
  const auth = await authenticate(req, env);
  if (!auth) return json({ error: "auth", message: t(state.lang, "e_auth") }, 401);
  const user = await ensureUser(db, auth.user, auth.startParam);
  const langChosen = isLang(user.lang);
  user.lang = state.lang = userLang(user); // дальше user.lang — язык, на котором показываем всё этому игроку
  const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
  const path = url.pathname.replace(/^\/api/, "");
  const parts = path.split("/").filter(Boolean);
  const send = out => { if (out.notify && out.notify.length) ctx.waitUntil(sendNotifications(env, out.notify)); return json(out.view || { ok: true }); };

  // Профиль, баланс, каталог, мои игры
  if (path === "/me" && req.method === "GET") {
    const me = await one(db, "SELECT * FROM users WHERE id = ?", user.id);
    return json({
      user: { id: me.id, name: me.first_name, hearts: me.hearts, ageConfirmed: !!me.age_confirmed, gender: me.gender || null, lang: user.lang, langChosen },
      bonusAvailable: me.last_bonus_day !== moscowDay(), bonus: HEARTS.daily, invitePrice: HEARTS.invite,
      catalog: catalog(await owned(db, user.id), user.lang), heartPacks: HEART_PACKS,
      stakes: Object.fromEntries(Object.entries(STAKES).map(([k, s]) => [k, { ...s, title: t(user.lang, `stake_${k}`), sub: t(user.lang, `stake_${k}_sub`) }])),
      games: await shell.listGames(db, user.id, user.lang), startParam: auth.startParam || "",
    });
  }
  // Сменить язык (кнопка с флагом в приложении)
  if (path === "/lang" && req.method === "POST") {
    const lang = String(body.lang || "");
    if (!isLang(lang)) return json({ error: "bad_lang", message: t(user.lang, "e_bad_lang") }, 400);
    await setLang(db, user.id, lang);
    return json({ lang });
  }
  if (path === "/bonus" && req.method === "POST") return json({ added: await dailyBonus(db, user.id) });
  if (path === "/buy" && req.method === "POST") return json({ item: await buy(db, user.id, String(body.item || "")) });
  if (path === "/stars-invoice" && req.method === "POST") {
    const r = await createStarsInvoice(env, user.id, String(body.pack || ""), user.lang);
    return r.error ? json({ error: r.error, message: t(user.lang, "e_invoice") }, 502) : json(r);
  }
  if (path === "/age-confirm" && req.method === "POST") { await shell.ageConfirm(db, user); return json({ ok: true }); }
  if (path === "/gender" && req.method === "POST") { await shell.setGender(db, user, body.gender); return json({ ok: true }); }

  // Приглашения
  if (parts[0] === "invite" && parts[1]) {
    if (parts.length === 2 && req.method === "GET") return json(await shell.inviteInfo(db, env, parts[1], user.id, user.lang));
    if (parts[2] === "accept" && req.method === "POST") return send(await shell.accept(db, env, user, parts[1]));
  }

  // Игры
  if (path === "/games" && req.method === "POST") return send(await shell.createGame(db, env, user, { type: String(body.type || ""), pack: String(body.pack || "base") }));
  if (parts[0] === "games" && parts[1]) {
    const id = parts[1], action = parts[2];
    if (!action && req.method === "GET") return json(await shell.view(db, env, id, user.id, user.lang));
    if (req.method === "POST") {
      switch (action) {
        case "renew": return send(await shell.renewInvite(db, env, user, id));
        case "invite-sent": return send(await shell.inviteSent(db, env, user, id));
        case "share-prepare": return json(await prepareShare(env, db, user, id));
        case "stake": return send(await shell.setStake(db, env, user, id, String(body.type || ""), body.amount));
        case "answer": return send(await shell.answer(db, env, user, id, body.q, body.value));
        case "finish-stage": return send(await shell.finishStage(db, env, user, id));
        case "seen": return send(await shell.markSeen(db, env, user, id));
        case "prize": return send(await shell.prizeDone(db, env, user, id));
        case "cancel": return send(await shell.cancel(db, env, user, id));
      }
    }
  }
  return json({ error: "not_found", message: t(user.lang, "e_no_route") }, 404);
}

export async function handle(req, env, ctx) {
  const url = new URL(req.url);
  if (url.pathname.startsWith("/api/")) {
    // Пока игрок не известен — язык из заголовка X-Lang (его шлёт приложение).
    const state = { lang: normLang(req.headers.get("x-lang")) };
    try { return await api(req, env, ctx, url, state); }
    catch (e) {
      if (e instanceof AppError) return json({ error: e.code, message: t(state.lang, e.key, e.vars) }, e.status);
      console.log("api error", e && e.stack || e);
      return json({ error: "server", message: t(state.lang, "e_server") }, 500);
    }
  }
  if (url.pathname === "/tg" && req.method === "POST") {
    if (!env.WEBHOOK_SECRET || req.headers.get("x-telegram-bot-api-secret-token") !== env.WEBHOOK_SECRET) return new Response("no", { status: 403 });
    const u = await req.json().catch(() => null);
    if (u) { try { await onUpdate(env, env.DB, u); } catch (e) { console.log("update failed", e && e.stack || e); } }
    return new Response("ok");
  }
  if (url.pathname === "/setup") {
    if (!env.WEBHOOK_SECRET || url.searchParams.get("key") !== env.WEBHOOK_SECRET) return new Response("Нужен правильный ключ ?key=", { status: 403 });
    const r = await setup(env, url.origin);
    return new Response(r.ok ? `Готово! Бот @${r.me.result.username} подключён.` : `Что-то не так:\n${JSON.stringify(r, null, 2)}`,
      { headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  // Всё остальное — файлы мини-приложения.
  return env.ASSETS ? env.ASSETS.fetch(req) : new Response("Not found", { status: 404 });
}

export default { fetch: handle };
