// «Ставка на любовь» — экраны оболочки. Мини-игры подключаются из games/<id>.js.
import { balanceFx, guessFx, bump } from "./fx.js";
import { t, setLang, getLang, normLang, LANGS, LANG_FLAGS, LANG_NAMES } from "./i18n.js";
const tg = window.Telegram && window.Telegram.WebApp;
const $app = document.getElementById("app");
const qs = new URLSearchParams(location.search);

// Проверка в обычном браузере: ?dev=101:Тимур (только если на сервере DEV_AUTH=1).
const DEV_USER = qs.get("dev");

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const haptic = kind => { try { tg && tg.HapticFeedback && (kind === "ok" ? tg.HapticFeedback.notificationOccurred("success") : kind === "bad" ? tg.HapticFeedback.notificationOccurred("error") : tg.HapticFeedback.impactOccurred("light")); } catch (e) {} };

function toast(text) {
  const t = document.getElementById("toast");
  t.textContent = text; t.hidden = false;
  clearTimeout(toast.timer); toast.timer = setTimeout(() => (t.hidden = true), 3200);
}

export async function api(method, path, body) {
  const headers = { "content-type": "application/json", "x-lang": getLang() };
  if (tg && tg.initData) headers.authorization = "tma " + tg.initData;
  else if (DEV_USER) {
    const [id, ...name] = DEV_USER.split(":");
    headers["x-dev-user"] = `${id}:${encodeURIComponent(name.join(":") || "Игрок")}`;
    if (qs.get("start")) headers["x-dev-start"] = qs.get("start");
  }
  const r = await fetch("/api" + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(data.message || t("net_error")); e.code = data.error; throw e; }
  return data;
}
// Запрос с показом ошибки.
async function act(method, path, body) {
  try { return await api(method, path, body); } catch (e) { toast(e.message); haptic(); throw e; }
}

let ME = null;
let ROUTE = "home"; // текущий экран — чтобы перерисовать его после смены языка
let pollTimer = null;
const stopPoll = () => { clearTimeout(pollTimer); pollTimer = null; };

function top(back) {
  return `<div class="top">${back ? `<button class="back" data-go="${back}">${t("back")}</button>` : "<span></span>"}
    <span class="top-right"><button class="langbtn" data-lang-menu title="${esc(LANG_NAMES[getLang()])}">${LANG_FLAGS[getLang()]}</button>
    <span class="balance">${ME ? ME.user.hearts : "…"} ♥</span></span></div>`;
}
// Баланс, который игрок уже видел. Если он изменился не на глазах (партнёр принял приглашение, пришла оплата,
// бонус), после отрисовки экрана сердечки «утекают» или прилетают к балансу.
let shownHearts = null;
function syncBalance() {
  if (!ME) return;
  const from = shownHearts, to = ME.user.hearts;
  shownHearts = to;
  if (from != null && from !== to) balanceFx(from, to);
}
// Трата на глазах: сердечки летят с баланса к кнопке, потом экран перерисовывается.
async function spend(btn, doIt) {
  const before = ME.user.hearts;
  const r = await act("POST", "/buy", doIt);
  await loadMe();
  shownHearts = ME.user.hearts;
  await balanceFx(before, ME.user.hearts, btn);
  return r;
}
function bind(root = $app) {
  syncBalance();
  root.querySelectorAll("[data-go]").forEach(b => b.onclick = () => go(b.dataset.go));
  root.querySelectorAll("[data-lang-menu]").forEach(b => b.onclick = () => langModal());
}

// Выбор языка: 4 флага. Сохраняется на сервере, бот тоже начнёт писать на этом языке.
function langModal(first = false) {
  return new Promise(resolve => {
    const bg = document.createElement("div");
    bg.className = "modal-bg";
    bg.innerHTML = `<div class="modal"><h2>${first ? LANGS.map(l => LANG_FLAGS[l]).join(" ") : t("lang_title")}</h2>
      <div class="langs">${LANGS.map(l => `<button class="langopt ${l === getLang() ? "on" : ""}" data-l="${l}">
        <span class="flag">${LANG_FLAGS[l]}</span><span>${LANG_NAMES[l]}</span></button>`).join("")}</div>
      <p class="muted center">${t("lang_hint")}</p></div>`;
    document.body.appendChild(bg);
    if (!first) bg.onclick = e => { if (e.target === bg) { bg.remove(); resolve(false); } };
    bg.querySelectorAll("[data-l]").forEach(b => b.onclick = async () => {
      const l = b.dataset.l;
      try { await api("POST", "/lang", { lang: l }); } catch (e) { toast(e.message); return; }
      setLang(l); haptic("ok"); bg.remove();
      if (ME) { ME.user.lang = l; ME.user.langChosen = true; }
      if (!first) go(ROUTE);
      resolve(true);
    });
  });
}
function go(where) {
  stopPoll();
  ROUTE = where;
  const [screen, id] = where.split(":");
  if (screen === "home") return home();
  if (screen === "game") return gameScreen(id);
  if (screen === "shop") return shop();
  if (screen === "invite") return inviteScreen(id);
  if (screen === "new") return newGame(id);
}

async function loadMe() { ME = await api("GET", "/me"); setLang(ME.user.lang); return ME; }

// ── Главная ───────────────────────────────────────────────────────────────

async function home() {
  ROUTE = "home";
  await loadMe();
  const statusText = g => g.myTurn ? [t("st_myturn"), ""] : ({
    invited: [t("st_invited"), "grey"], expired: [t("st_expired"), "grey"],
    playing: [t("st_theirturn"), "grey"], finished: g.newResult ? [t("st_result"), ""] : [t("st_finished"), "grey"],
  }[g.status] || [g.status, "grey"]);
  const games = ME.games.map(g => {
    const [txt, cls] = statusText(g);
    return `<div class="card row list-item" data-go="game:${g.id}"><div><b>${esc(g.title)}</b>
      <div class="muted">${g.partnerName ? t("with_name", { name: esc(g.partnerName) }) : t("invite_sent")}</div></div>
      <span class="badge ${cls}">${txt}</span></div>`;
  }).join("");
  // Главное действие — одна большая кнопка: продолжить, где твой ход, или начать новую игру.
  const turn = ME.games.find(g => g.myTurn);
  const quiz = ME.catalog[0];
  const main = turn ? `<button class="btn big" data-go="game:${turn.id}">${turn.partnerName ? t("continue_with", { name: esc(turn.partnerName) }) : t("continue_solo")}</button>`
    : quiz.owned ? `<button class="btn big" data-go="new:${quiz.id}">${t("play_big")}</button>`
    : `<button class="btn big" data-buy="game:${quiz.id}">${t("buy_for", { n: quiz.price })}</button>`;
  const cat = ME.catalog.map(c => `<div class="card"><b>${esc(c.title)}</b><p class="muted">${esc(c.description)}</p>
      ${c.owned ? (turn || c !== quiz ? `<button class="btn secondary" data-go="new:${c.id}">${t("new_game", { n: ME.invitePrice })}</button>` : "")
      : c !== quiz ? `<button class="btn secondary" data-buy="game:${c.id}">${t("buy_for", { n: c.price })}</button>` : ""}</div>`).join("");
  $app.innerHTML = `${top()}
    <div class="card hero"><div class="big">💘</div><h1>${t("app_title")}</h1><p>${t("tagline")}</p></div>
    ${main}
    ${ME.bonusAvailable ? `<button class="btn secondary" id="bonus">${t("bonus_btn", { n: ME.bonus })}</button>` : ""}
    ${games ? `<h2>${t("my_games")}</h2>${games}` : ""}
    <h2>${t("what_play")}</h2>${cat}
    <button class="btn ghost" data-go="shop">${t("topup")}</button>
    ${ME.user.gender ? `<button class="btn ghost" id="gender">${t("gender_btn", { g: t(`gender_${ME.user.gender}`) })}</button>` : ""}`;
  bind();
  const gb = document.getElementById("gender");
  if (gb) gb.onclick = () => genderView(home);
  const b = document.getElementById("bonus");
  if (b) b.onclick = async () => { const r = await act("POST", "/bonus"); haptic("ok"); toast(`+${r.added} ♥`); home(); };
  $app.querySelectorAll("[data-buy]").forEach(btn => btn.onclick = async () => {
    try { btn.disabled = true; await spend(btn, { item: btn.dataset.buy }); haptic("ok"); toast(t("bought")); home(); }
    catch (e) { btn.disabled = false; if (e.code === "no_hearts") shop(); }
  });
}

// Пол — для мужских и женских вопросов: две большие кнопки, одно нажатие.
function genderView(next) {
  $app.innerHTML = `${top("home")}<h1 class="center">${t("gender_title")}</h1>
    <p class="muted center">${t("gender_hint")}</p>
    <div class="stakes"><button class="stake" data-gender="m"><span class="icon">👨</span><b>${t("gender_m")}</b></button>
      <button class="stake" data-gender="f"><span class="icon">👩</span><b>${t("gender_f")}</b></button></div>`;
  bind();
  $app.querySelectorAll("[data-gender]").forEach(b => b.onclick = async () => {
    b.disabled = true; haptic("ok");
    await act("POST", "/gender", { gender: b.dataset.gender });
    if (ME) ME.user.gender = b.dataset.gender;
    next();
  });
}

// ── Магазин сердечек (Telegram Stars) ────────────────────────────────────

async function shop() {
  ROUTE = "shop";
  await loadMe();
  $app.innerHTML = `${top("home")}<h1>${t("hearts_title")}</h1>
    <p class="muted">${t("hearts_info")}</p>
    ${ME.heartPacks.map(p => `<div class="card row"><div><b>${p.hearts} ♥</b>${p.hearts > p.stars ? `<div class="muted">${t("gift", { n: p.hearts - p.stars })}</div>` : ""}</div>
      <button class="btn small" data-pack="${p.id}">${p.stars} ⭐</button></div>`).join("")}
    <p class="muted center">${t("pay_help")}</p>`;
  bind();
  $app.querySelectorAll("[data-pack]").forEach(btn => btn.onclick = async () => {
    const r = await act("POST", "/stars-invoice", { pack: btn.dataset.pack });
    if (!tg || !tg.openInvoice) return toast(t("pay_tg_only"));
    const before = ME.user.hearts;
    tg.openInvoice(r.link, async status => {
      if (status === "cancelled") return toast(t("pay_cancelled"));
      if (status === "failed") return toast(t("pay_failed"));
      if (status !== "paid") return; // pending — дождёмся сообщения бота
      haptic("ok"); toast(t("paid_thanks"));
      // Сердечки начисляет бот, когда Telegram пришлёт successful_payment: ждём до ~10 с, пока баланс обновится.
      for (let i = 0; i < 8; i++) {
        await new Promise(r => setTimeout(r, 1200));
        if (ROUTE !== "shop") return;
        if ((await loadMe()).user.hearts !== before) break;
      }
      if (ROUTE === "shop") shop();
    });
  });
}

// ── Новая игра: выбор набора вопросов ────────────────────────────────────

async function newGame(type) {
  ROUTE = `new:${type}`;
  await loadMe();
  const c = ME.catalog.find(x => x.id === type);
  // Новая партия регистрируется сразу и сразу открывается отправка приглашения в Telegram; играть можно не дожидаясь.
  const create = async pack => { try { const g = await act("POST", "/games", { type, pack }); AUTO_SHARE = true; gameScreen(g.id, g); } catch (e) { if (e.code === "no_hearts") shop(); else home(); } };
  // один набор — сразу в игру, без лишнего экрана
  const ownedPacks = c.packs.filter(p => p.owned);
  if (ownedPacks.length === 1 && !newGame.choose) return create(ownedPacks[0].id);
  $app.innerHTML = `${top("home")}<h1>${esc(c.title)}</h1><h2>${t("pack_set")}</h2>
    ${c.packs.map(p => p.owned ? `<button class="btn big" data-pack="${p.id}">▶ ${esc(p.title)}</button>`
      : `<button class="btn secondary" data-buypack="${p.id}">${esc(p.title)} · ${p.price} ♥</button>`).join("")}
    <p class="muted">${t("new_game_info", { n: ME.invitePrice })}</p>`;
  bind();
  $app.querySelectorAll("[data-buypack]").forEach(b => b.onclick = async () => {
    try { b.disabled = true; await spend(b, { item: `pack:${type}:${b.dataset.buypack}` }); haptic("ok"); newGame(type); } catch (e) { b.disabled = false; if (e.code === "no_hearts") shop(); }
  });
  $app.querySelectorAll("[data-pack]").forEach(b => b.onclick = () => { b.disabled = true; create(b.dataset.pack); });
}

// ── Приглашение (у партнёра) ─────────────────────────────────────────────

async function inviteScreen(code) {
  ROUTE = `invite:${code}`;
  await loadMe();
  let info;
  try { info = await api("GET", `/invite/${code}`); } catch (e) { $app.innerHTML = `${top("home")}<div class="card center"><p>${esc(e.message)}</p></div>`; return bind(); }
  if (info.mine || info.joined) return gameScreen(info.gameId);
  const dead = info.status === "expired" ? t("invite_expired") : info.status !== "invited" ? t("invite_taken") : null;
  $app.innerHTML = `${top("home")}<div class="card hero"><div class="big">💌</div>
      <h1>${t("invite_calls", { name: esc(info.creatorName) })}</h1><p>${t("invite_sub", { title: esc(info.title) })}</p></div>
    ${dead ? `<div class="card center">${dead}</div>` : `<div class="card"><p>${t("invite_rules")}</p><p class="muted">${t("free_for_you")}</p></div>
      <button class="btn big" id="accept">${t("accept")}</button>`}`;
  bind();
  const b = document.getElementById("accept");
  if (b) b.onclick = async () => { const v = await act("POST", `/invite/${code}/accept`); haptic("ok"); gameScreen(v.id, v); };
}

// ── Экран игры ────────────────────────────────────────────────────────────

async function gameScreen(id, preloaded) {
  stopPoll();
  $app.ontouchstart = $app.ontouchend = null;
  ROUTE = `game:${id}`;
  if (!ME) await loadMe();
  let v;
  try { v = preloaded || await api("GET", `/games/${id}`); }
  catch (e) { $app.innerHTML = `${top("home")}<div class="card center">${esc(e.message)}</div>`; return bind(); }
  if (v.status === "finished") return finishedView(v);
  if (v.status === "cancelled") return deadView(v);
  const screens = { send: sendView, gender: v => genderView(() => gameScreen(v.id)), stake: stakeView, self: playingView, guess: playingView, invite: invitedView, wait: waitView };
  (screens[v.step] || deadView)(v);
}
const poll = (v, ms = 4000) => { stopPoll(); pollTimer = setTimeout(async () => {
  try { const nv = await api("GET", `/games/${v.id}`); if (JSON.stringify(nv) !== JSON.stringify(v)) gameScreen(v.id, nv); else poll(v, Math.min(ms * 1.3, 15000)); }
  catch (e) { poll(v, 15000); }
}, ms); };

function deadView(v) {
  $app.innerHTML = `${top("home")}<div class="card center"><p>${v.status === "expired" ? t("dead_expired") : t("cancelled")}</p>
    <button class="btn" data-go="new:${v.type}">${t("create_new")}</button></div>`;
  bind();
}

// Поделиться ссылкой-приглашением (создатель может отправить её в любой момент).
function shareCard(v, intro) {
  if (!v.invite && !v.canRenew) return "";
  if (!v.invite) return `<div class="card"><p>${t("link_expired_keep")}</p><button class="btn" id="renew">${t("renew_link")}</button></div>`;
  const left = Math.max(0, Math.round((v.expiresAt - Date.now()) / 3600000));
  return `<div class="card">${intro ? `<p>${intro}</p>` : ""}
      <div class="linkbox">${esc(v.invite.link)}</div>
      <button class="btn big" id="share">${t("share_tg")}</button>
      <button class="btn secondary" id="copy">${t("copy")}</button>
      <p class="muted center">${t("link_left", { h: left, n: ME.invitePrice })}</p></div>`;
}
function openShare(v) {
  const url = `https://t.me/share/url?url=${encodeURIComponent(v.invite.link)}&text=${encodeURIComponent(t("share_text"))}`;
  tg && tg.openTelegramLink ? tg.openTelegramLink(url) : window.open(url, "_blank");
}
function bindShare(v) {
  const sh = document.getElementById("share");
  if (sh) sh.onclick = () => openShare(v);
  const cp = document.getElementById("copy");
  if (cp) cp.onclick = async () => { try { await navigator.clipboard.writeText(v.invite.link); toast(t("copied")); } catch (e) { toast(t("copy_fail")); } };
  const rn = document.getElementById("renew");
  if (rn) rn.onclick = async () => gameScreen(v.id, await act("POST", `/games/${v.id}/renew`));
  const cn = document.getElementById("cancel");
  if (cn) cn.onclick = async () => { await act("POST", `/games/${v.id}/cancel`); home(); };
}

// Кто что уже сделал: ставка, о себе, угадывание.
function progressCard(v) {
  const row = (who, p) => `<li><b>${who}</b>: ${[["stake", t("pr_stake")], ["self", t("pr_self")], ["guess", t("pr_guess")]]
    .map(([k, label]) => `${p && p[k] ? "✅" : "⬜"} ${label}`).join(" · ")}</li>`;
  return `<div class="card"><ul class="stages">${row(t("wheel_you"), v.progress.me)}${row(v.partner ? esc(v.partner.name) : t("partner_word"), v.progress.partner)}</ul></div>`;
}

// Свою часть сделал, партнёр ещё не принял приглашение.
// Первый шаг создателя: отправить приглашение. Партия считается начатой только после отправки.
let AUTO_SHARE = false; // после «Играть» окно отправки открывается само
function sendView(v) {
  if (!v.invite) { // ссылка сгорела, не успев уйти — обновить
    $app.innerHTML = `${top("home")}${shareCard(v)}`;
    bind(); bindShare(v);
    return;
  }
  $app.innerHTML = `${top("home")}<div class="card hero level"><div class="big">💌</div><h1>${t("send_title")}</h1>
      <p>${t("send_text")}</p></div>
    <button class="btn big" id="send">${t("share_again")}</button>
    <button class="btn secondary" id="copy">${t("copy")}</button>`;
  bind();
  document.getElementById("send").onclick = () => sendInvite(v);
  document.getElementById("copy").onclick = async () => {
    try { await navigator.clipboard.writeText(v.invite.link); toast(t("copied")); markSent(v); } catch (e) { toast(t("copy_fail")); }
  };
  if (AUTO_SHARE) { AUTO_SHARE = false; sendInvite(v); }
}
// Нажал «Отправить» — партия начата сразу, ещё до окна Telegram: окно «Поделиться» может свернуть
// мини-приложение, и ответ «отправлено» тогда не доходит (так игра «не начиналась», хотя приглашение ушло).
// Потом открываем окно: готовое сообщение (shareMessage), а в старом Telegram — обычную ссылку.
async function sendInvite(v) {
  haptic();
  let msgId = null;
  if (tg && tg.shareMessage && tg.isVersionAtLeast && tg.isVersionAtLeast("8.0")) {
    try { msgId = (await api("POST", `/games/${v.id}/share-prepare`)).msgId; } catch (e) {}
  }
  let next = null;
  try { next = await act("POST", `/games/${v.id}/invite-sent`); } catch (e) { return; }
  if (msgId) {
    try { tg.shareMessage(msgId, sent => { if (!sent) toast(t("not_sent")); }); } catch (e) { openShare(v); }
  } else openShare(v);
  if (ROUTE === `game:${v.id}`) { haptic("ok"); gameScreen(v.id, next); }
}
async function markSent(v) {
  if (ROUTE !== `game:${v.id}`) return;
  haptic("ok");
  gameScreen(v.id, await act("POST", `/games/${v.id}/invite-sent`));
}

function invitedView(v) {
  $app.innerHTML = `${top("home")}<h1>${t("invite_title")}</h1>
    ${shareCard(v, t("invite_text_done"))}
    ${progressCard(v)}
    ${v.invite ? `<button class="btn ghost" id="cancel">${t("cancel_invite")}</button>` : ""}`;
  bind(); bindShare(v);
  poll(v);
}

// Ждём партнёра: он выбирает ставку, отвечает о себе или угадывает.
function waitView(v) {
  const pn = esc(v.partner.name);
  $app.innerHTML = `${top("home")}<h1>${t("partner_turn")}</h1>
    <div class="card center"><div class="big" style="font-size:48px">⏳</div>
      <p>${t(`w_${v.waitFor}`, { name: pn })}</p><p class="muted">${t("we_will_write")}</p></div>
    ${stakesCard(v)}
    ${progressCard(v)}`;
  bind();
  poll(v);
}

function stakesCard(v) {
  const mine = v.stakes.me, theirs = v.stakes.partner, pn = v.partner ? esc(v.partner.name) : t("partner_word");
  const ptxt = !theirs ? (v.partner ? t("partner_choosing", { name: pn }) : t("partner_not_joined")) : theirs.hidden ? t("partner_hidden", { name: pn })
    : t("partner_stakes", { name: pn, stake: esc(theirs.text) });
  return `<div class="card"><p>${t("your_stake_is", { stake: mine ? esc(mine.text) : "—" })}</p><p>${ptxt}</p></div>`;
}

// Шаг 1: своя ставка. Одно нажатие на плитку — и сразу к вопросам (у денег — ещё одно: сумма).
const STAKE_ICON = { money: "💵", chore: "🧹", dinner: "🍝", wish18: "🔥" };
function stakeView(v) {
  const S = ME.stakes;
  $app.innerHTML = `${top("home")}<h1 class="center">${t("stake_pick")}</h1>
    <p class="muted center">${t("stake_hint")}</p>
    <div class="stakes">${Object.entries(S).map(([k, s]) => `<button class="stake" data-stake="${k}">
      <span class="icon">${STAKE_ICON[k] || "💘"}</span><b>${esc(s.title)}</b><small>${esc(s.sub)}</small></button>`).join("")}</div>
    ${v.invite ? `<button class="btn ghost" id="share">${t("share_again")}</button>` : ""}`;
  bind();
  bindShare(v);
  const go = async (type, amount) => { haptic("ok"); gameScreen(v.id, await act("POST", `/games/${v.id}/stake`, { type, amount })); };
  $app.querySelectorAll("[data-stake]").forEach(b => b.onclick = () => {
    const type = b.dataset.stake;
    if (type === "money") return amountView(v, go);
    if (S[type].adult && !v.ageConfirmed) return ageModal(() => { v.ageConfirmed = true; go(type); });
    go(type);
  });
}
function amountView(v, go) {
  $app.innerHTML = `${top("home")}<h1 class="center">${t("amount_title")}</h1>
    ${ME.stakes.money.amounts.map(a => `<button class="btn big" data-amount="${a}">💵 ${a} ₽</button>`).join("")}
    <button class="btn ghost" id="back">${t("back")}</button>`;
  bind();
  $app.querySelectorAll("[data-amount]").forEach(b => b.onclick = () => go("money", Number(b.dataset.amount)));
  document.getElementById("back").onclick = () => stakeView(v);
}

function ageModal(onYes) {
  const bg = document.createElement("div");
  bg.className = "modal-bg";
  bg.innerHTML = `<div class="modal"><h2>${t("age_title")}</h2>
    <p class="muted">${t("age_text")}</p>
    <button class="btn" id="yes">${t("age_yes")}</button><button class="btn secondary" id="no">${t("age_no")}</button></div>`;
  document.body.appendChild(bg);
  bg.querySelector("#no").onclick = () => bg.remove();
  bg.querySelector("#yes").onclick = async () => { bg.remove(); await act("POST", "/age-confirm"); ME.user.ageConfirmed = true; onYes(); };
}

// Свой ход: экран мини-игры (о себе или угадывание).
async function playingView(v, ready) {
  // Перед угадыванием — один экран-переход с большой кнопкой, как между уровнями в игре.
  if (v.step === "guess" && !ready && !Object.keys(v.answers || {}).length) {
    const pn = v.partner ? esc(v.partner.name) : t("partner_word").toLowerCase();
    $app.innerHTML = `${top("home")}<div class="card hero level"><div class="big">🔮</div><h1>${t("guess_intro_title")}</h1>
      <p>${t(v.liveCheck ? "guess_intro_live" : "guess_intro_later", { name: pn })}</p></div>
      <button class="btn big" id="go">${t("go_btn")}</button>`;
    bind();
    document.getElementById("go").onclick = () => { haptic(); playingView(v, true); };
    return;
  }
  const mod = await import(`./games/${v.type}.js`);
  return mod.playStage($app, v, {
    api: (m, p, b) => act(m, `/games/${v.id}${p}`, b), haptic, toast, esc, t, header: top("home"), bind, fx: { guessFx, bump },
    done: nv => { haptic("ok"); gameScreen(nv.id, nv); },
  });
}

// ── Итог: рулетка, «угадай число», победитель ────────────────────────────

const PALETTE = { me: "#e8436b", partner: "#7a5cff", draw: "#f5b301" };

function prizeText(v) {
  const r = v.result, my = v.stakes.me, their = v.stakes.partner, pn = esc(v.partner.name);
  const iPay = my.type === "wish18" ? t("i_pay_wish") : t("i_pay", { name: pn, stake: esc(my.text) });
  const theyPay = their.type === "wish18" ? t("they_pay_wish", { name: pn }) : t("they_pay", { stake: esc(their.text) });
  if (r.outcome === "love") return `${t("love_each")}<br>${theyPay}<br>${iPay}`;
  return r.winner === "me" ? theyPay : iPay;
}

function finishedView(v) {
  const r = v.result;
  const needWheel = !!r.roulette;
  if (needWheel && !finishedView.revealed[v.id] && !r.seen) return wheelView(v);
  finishedView.revealed[v.id] = true;
  if (!r.seen) api("POST", `/games/${v.id}/seen`).catch(() => {});
  const pn = esc(v.partner.name);
  const head = r.outcome === "love" ? `<div class="confetti">💞</div><h1 class="center">${t("love_won")}</h1>`
    : r.winner === "me" ? `<div class="confetti">🏆</div><h1 class="center">${t("you_won")}</h1>`
    : `<div class="confetti">💐</div><h1 class="center">${t("partner_won", { name: pn })}</h1>`;
  const how = r.outcome === "score" ? "" : r.outcome === "roulette" ? `<p class="muted center">${t("by_roulette")}</p>`
    : `<p class="muted center">${t(r.tiebreak ? "by_number" : "by_draw")}</p>`; // by_number — только у старых игр с «угадай число»
  const tb = r.tiebreak ? `<div class="card"><b>${t("guess_number")}</b><p class="muted">${esc(r.tiebreak.text)}</p>
      <p>${t("tb_you", { g: r.tiebreak.myGuess, s: r.tiebreak.partnerSelf, d: r.tiebreak.myDist })}</p>
      <p>${t("tb_p", { name: pn, g: r.tiebreak.partnerGuess, s: r.tiebreak.mySelf, d: r.tiebreak.partnerDist })}</p></div>` : "";
  const opt = (qi, id) => { const o = (r.options[qi] || []).find(x => x.id === id); return o ? `${o.emoji || ""} ${esc(o.label)}` : "—"; };
  const details = r.details.map((d, i) => `<div class="detail list-item" data-review="${i}"><div>${i + 1}. ${esc(d.text)}<div class="muted">${t("you_guessed", { a: opt(i, d.myGuess), b: opt(i, d.partnerSelf) })}</div></div>
      <div class="${d.myHit ? "hit" : "miss"}">${d.myHit ? "✓" : "✗"}</div></div>`).join("");
  $app.innerHTML = `${top("home")}${head}${how}
    <div class="card"><div class="score"><div><b>${r.score.me}</b>${t("score_you")}</div><div><b>${r.score.partner}</b>${pn}</div></div>
      <p class="muted center">${t("of_total", { n: r.total })}</p></div>
    ${tb}
    <div class="card center"><p class="prize">${prizeText(v)}</p>
      ${r.prizeDone ? `<p class="muted">${t("prize_got")}</p>` : r.winner === "me" ? `<button class="btn small secondary" id="prize">${t("prize_btn")}</button>` : ""}</div>
    ${needWheel ? `<button class="btn ghost" id="replay">${t("replay")}</button>` : ""}
    <h2>${t("review")}</h2><button class="btn secondary" id="browse">${t("browse_btn")}</button><div class="card">${details}</div>
    <button class="btn" data-go="new:${v.type}">${t("play_again")}</button>`;
  bind();
  const p = document.getElementById("prize");
  if (p) p.onclick = async () => gameScreen(v.id, await act("POST", `/games/${v.id}/prize`));
  const rp = document.getElementById("replay");
  if (rp) rp.onclick = () => wheelView(v);
  document.getElementById("browse").onclick = () => reviewView(v, 0, "me");
  $app.querySelectorAll("[data-review]").forEach(el => el.onclick = () => reviewView(v, Number(el.dataset.review), "me"));
}
finishedView.revealed = {};

// Листать вопросы после игры: что я угадал(а) про партнёра и что партнёр угадал(а) про меня.
function reviewView(v, i, side) {
  // «мои догадки» — вопросы партнёра, «догадки партнёра» — мои вопросы (у каждого свои 5 под пол)
  const r = v.result, d = r.details[i], pn = esc(v.partner.name);
  const opts = (side === "partner" && r.optionsMine ? r.optionsMine[i] : r.options[i]) || [];
  const qtext = side === "partner" && d.textMine ? d.textMine : d.text;
  const guessId = side === "me" ? d.myGuess : d.partnerGuess, rightId = side === "me" ? d.partnerSelf : d.mySelf;
  const hit = side === "me" ? d.myHit : d.partnerHit;
  const label = id => { const o = opts.find(x => x.id === id); return o ? `${o.emoji || ""} ${esc(o.label)}` : "—"; };
  const pics = opts.length && opts.every(o => o.img);
  const cls = o => o.id === guessId ? (hit ? "hit" : "miss") : o.id === rightId ? "right" : "";
  const mark = o => o.id === guessId ? `<span class="mark">${hit ? "✓" : "✗"}</span>` : o.id === rightId ? `<span class="mark">✓</span>` : "";
  const tiles = opts.map(o => `<div class="option locked ${pics ? "pic" : ""} ${cls(o)}">${mark(o)}
      ${pics ? `<img src="${esc(o.img)}" alt="">` : `<span class="emoji">${o.emoji || ""}</span>`}<span class="label">${esc(o.label)}</span></div>`).join("");
  const verdict = side === "me"
    ? (hit ? t("rv_mine_hit", { name: pn }) : t("rv_mine_miss", { name: pn, b: label(rightId) }))
    : (hit ? t("rv_their_hit", { name: pn }) : t("rv_their_miss", { name: pn, a: label(guessId), b: label(rightId) }));
  $app.innerHTML = `${top("home")}
    <div class="chips" style="margin-bottom:12px"><button class="chip ${side === "me" ? "on" : ""}" data-side="me">${t("tab_mine")}</button>
      <button class="chip ${side === "partner" ? "on" : ""}" data-side="partner">${t("tab_theirs", { name: pn })}</button></div>
    <div class="qhead"><span class="counter">${t("q_of", { i: i + 1, n: r.details.length })}</span><span class="${hit ? "hit" : "miss"}">${hit ? "✓" : "✗"}</span></div>
    <div class="progress"><i style="width:${Math.round(((i + 1) / r.details.length) * 100)}%"></i></div>
    <div class="qtext">${esc(qtext)}</div>
    <p class="${hit ? "hit" : "miss"}">${verdict}</p>
    <div class="options">${tiles}</div>
    <div class="nav" style="margin-top:16px"><button class="btn secondary" id="rprev" ${i === 0 ? "disabled" : ""}>${t("back")}</button>
      <button class="btn secondary" id="rnext" ${i === r.details.length - 1 ? "disabled" : ""}>${t("next")}</button></div>
    <button class="btn ghost" id="toresult">${t("to_result")}</button>`;
  bind();
  $app.querySelectorAll("[data-side]").forEach(b => b.onclick = () => reviewView(v, i, b.dataset.side));
  document.getElementById("rprev").onclick = () => i > 0 && reviewView(v, i - 1, side);
  document.getElementById("rnext").onclick = () => i < r.details.length - 1 && reviewView(v, i + 1, side);
  document.getElementById("toresult").onclick = () => finishedView(v);
  // свайп влево/вправо — следующий/предыдущий вопрос
  let x0 = null;
  $app.ontouchstart = e => (x0 = e.touches[0].clientX);
  $app.ontouchend = e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null;
    if (Math.abs(dx) > 60) { if (dx < 0 && i < r.details.length - 1) reviewView(v, i + 1, side); else if (dx > 0 && i > 0) reviewView(v, i - 1, side); } };
}

// Колесо крутится до угла, который заранее выбрал сервер; повтор показывает тот же исход.
function wheelView(v) {
  const r = v.result, rl = r.roulette;
  let from = 0;
  const stops = rl.sectors.map(s => { const color = PALETTE[s.who || "draw"]; const a = from, b = from + s.share * 360; from = b; return { ...s, a, b, color }; });
  const grad = stops.map(s => `${s.color} ${s.a}deg ${s.b}deg`).join(", ");
  const labels = stops.map(s => { const mid = (s.a + s.b) / 2; return `<span class="lbl" style="transform: rotate(${mid}deg) translate(0, -88px) rotate(${-mid}deg) translate(-50%, -50%)">${esc(s.who === "me" ? t("wheel_you") : s.label)}</span>`; }).join("");
  $app.innerHTML = `${top("home")}<h1 class="center">${t("tie", { a: r.score.me, b: r.score.partner })}</h1>
    <p class="center muted">${t("spin_info", { name: esc(v.partner.name) })}</p>
    <div class="wheel-wrap"><div class="pointer">▼</div><div class="wheel" id="wheel" style="background: conic-gradient(${grad})">${labels}</div></div>
    <button class="btn" id="spin">${t("spin")}</button>`;
  bind();
  document.getElementById("spin").onclick = e => {
    e.target.disabled = true; haptic();
    const w = document.getElementById("wheel");
    w.style.transition = "transform 5s cubic-bezier(.12,.67,.15,1)";
    w.style.transform = `rotate(${360 * 6 - rl.angle}deg)`;
    setTimeout(() => {
      haptic("ok");
      const res = rl.landed === "draw" ? t("landed_draw") : (rl.sectors.find(s => s.key === rl.landed).who === "me" ? t("landed_me") : t("landed_p", { name: v.partner.name }));
      toast(res);
      setTimeout(() => { finishedView.revealed[v.id] = true; finishedView(v); }, 1800);
    }, 5200);
  };
}

// ── Старт ─────────────────────────────────────────────────────────────────

async function start() {
  // До ответа сервера — язык Telegram; потом — сохранённый выбор игрока.
  setLang(normLang(qs.get("lang") || (tg && tg.initDataUnsafe && tg.initDataUnsafe.user && tg.initDataUnsafe.user.language_code)));
  if (tg) {
    tg.ready(); tg.expand();
    // Полноэкранный режим (Bot API 8.0+) на телефонах; на компьютере Telegram открыл бы на весь монитор.
    const mobile = ["ios", "android", "android_x"].includes(tg.platform);
    if (mobile && tg.isVersionAtLeast && tg.isVersionAtLeast("8.0") && tg.requestFullscreen) { try { tg.requestFullscreen(); } catch (e) {} }
    // Свайп вниз не закрывает игру случайно (Bot API 7.7+); закрыть можно кнопкой или свайпом по шапке.
    if (tg.isVersionAtLeast && tg.isVersionAtLeast("7.7") && tg.disableVerticalSwipes) { try { tg.disableVerticalSwipes(); } catch (e) {} }
    try { tg.setHeaderColor("#fff5f7"); tg.setBackgroundColor("#fff5f7"); } catch (e) {}
    // Чтобы бот мог писать «твоя очередь», если игрок пришёл по ссылке, а не через /start.
    if (tg.requestWriteAccess && !localStorage.getItem("wa")) { try { tg.requestWriteAccess(() => localStorage.setItem("wa", "1")); } catch (e) {} }
  }
  if (!(tg && tg.initData) && !DEV_USER) {
    $app.innerHTML = `<div class="card center"><h1>💘</h1><p>${t("open_from_tg")}</p></div>`;
    return;
  }
  try { await loadMe(); } catch (e) { $app.innerHTML = `<div class="card center"><p>${esc(e.message)}</p></div>`; return; }
  // Язык ещё не выбран (пришёл по ссылке, минуя бота) — один раз предлагаем выбрать флагом.
  if (!ME.user.langChosen) await langModal(true);
  const startParam = (tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param) || qs.get("start") || "";
  const inv = /^inv_([A-Za-z0-9]+)$/.exec(startParam);
  if (inv) return inviteScreen(inv[1]);
  if (qs.get("game")) return gameScreen(qs.get("game"));
  home();
}
start();
