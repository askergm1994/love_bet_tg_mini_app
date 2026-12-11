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
  const statusText = g => ({
    invited: [t("st_invited"), "grey"], expired: [t("st_expired"), "grey"], setup: [t("st_setup"), ""],
    playing: g.myTurn ? [t("st_myturn"), ""] : [t("st_theirturn"), "grey"], finished: g.newResult ? [t("st_result"), ""] : [t("st_finished"), "grey"],
  }[g.status] || [g.status, "grey"]);
  const games = ME.games.map(g => {
    const [txt, cls] = statusText(g);
    return `<div class="card row list-item" data-go="game:${g.id}"><div><b>${esc(g.title)}</b>
      <div class="muted">${g.partnerName ? t("with_name", { name: esc(g.partnerName) }) : t("invite_sent")}</div></div>
      <span class="badge ${cls}">${txt}</span></div>`;
  }).join("");
  const cat = ME.catalog.map(c => `<div class="card"><b>${esc(c.title)}</b><p class="muted">${esc(c.description)}</p>
      ${c.owned ? `<button class="btn" data-go="new:${c.id}">${t("new_game", { n: ME.invitePrice })}</button>
        <p class="muted center">${t("hearts_on_accept")}</p>`
      : `<button class="btn" data-buy="game:${c.id}">${t("buy_for", { n: c.price })}</button>`}</div>`).join("");
  $app.innerHTML = `${top()}
    <div class="card hero"><div class="big">💘</div><h1>${t("app_title")}</h1><p>${t("tagline")}</p></div>
    ${ME.bonusAvailable ? `<button class="btn secondary" id="bonus">${t("bonus_btn", { n: ME.bonus })}</button>` : ""}
    ${games ? `<h2>${t("my_games")}</h2>${games}` : ""}
    <h2>${t("what_play")}</h2>${cat}
    <button class="btn ghost" data-go="shop">${t("topup")}</button>`;
  bind();
  const b = document.getElementById("bonus");
  if (b) b.onclick = async () => { const r = await act("POST", "/bonus"); haptic("ok"); toast(`+${r.added} ♥`); home(); };
  $app.querySelectorAll("[data-buy]").forEach(btn => btn.onclick = async () => {
    try { btn.disabled = true; await spend(btn, { item: btn.dataset.buy }); haptic("ok"); toast(t("bought")); home(); }
    catch (e) { btn.disabled = false; if (e.code === "no_hearts") shop(); }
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
  $app.innerHTML = `${top("home")}<h1>${esc(c.title)}</h1><h2>${t("pack_set")}</h2>
    ${c.packs.map(p => `<div class="card row"><b>${esc(p.title)}</b>
      ${p.owned ? `<button class="btn small" data-pack="${p.id}">${t("play")}</button>` : `<button class="btn small secondary" data-buypack="${p.id}">${p.price} ♥</button>`}</div>`).join("")}
    <p class="muted">${t("new_game_info", { n: ME.invitePrice })}</p>`;
  bind();
  $app.querySelectorAll("[data-buypack]").forEach(b => b.onclick = async () => {
    try { b.disabled = true; await spend(b, { item: `pack:${type}:${b.dataset.buypack}` }); haptic("ok"); newGame(type); } catch (e) { b.disabled = false; if (e.code === "no_hearts") shop(); }
  });
  $app.querySelectorAll("[data-pack]").forEach(b => b.onclick = async () => {
    try { const g = await act("POST", "/games", { type, pack: b.dataset.pack }); gameScreen(g.id, g); } catch (e) { if (e.code === "no_hearts") shop(); }
  });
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
      <button class="btn" id="accept">${t("accept")}</button>`}`;
  bind();
  const b = document.getElementById("accept");
  if (b) b.onclick = async () => { const v = await act("POST", `/invite/${code}/accept`); haptic("ok"); gameScreen(v.id, v); };
}

// ── Экран игры ────────────────────────────────────────────────────────────

async function gameScreen(id, preloaded) {
  stopPoll();
  ROUTE = `game:${id}`;
  if (!ME) await loadMe();
  let v;
  try { v = preloaded || await api("GET", `/games/${id}`); }
  catch (e) { $app.innerHTML = `${top("home")}<div class="card center">${esc(e.message)}</div>`; return bind(); }
  const screens = { invited: invitedView, setup: setupView, playing: playingView, finished: finishedView };
  (screens[v.status] || deadView)(v);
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

function invitedView(v) {
  const left = Math.max(0, Math.round((v.expiresAt - Date.now()) / 3600000));
  $app.innerHTML = `${top("home")}<h1>${t("invite_title")}</h1>
    <div class="card"><p>${t("invite_text")}</p>
      <div class="linkbox">${esc(v.invite.link)}</div>
      <button class="btn" id="share">${t("share_tg")}</button>
      <button class="btn secondary" id="copy">${t("copy")}</button>
      <p class="muted center">${t("link_left", { h: left, n: ME.invitePrice })}</p></div>
    <button class="btn ghost" id="cancel">${t("cancel_invite")}</button>`;
  bind();
  const text = t("share_text");
  document.getElementById("share").onclick = () => {
    const url = `https://t.me/share/url?url=${encodeURIComponent(v.invite.link)}&text=${encodeURIComponent(text)}`;
    tg && tg.openTelegramLink ? tg.openTelegramLink(url) : window.open(url, "_blank");
  };
  document.getElementById("copy").onclick = async () => { try { await navigator.clipboard.writeText(v.invite.link); toast(t("copied")); } catch (e) { toast(t("copy_fail")); } };
  document.getElementById("cancel").onclick = async () => { await act("POST", `/games/${v.id}/cancel`); home(); };
  poll(v);
}

// Подготовка: кто первый, ставки, согласие.
function setupView(v) {
  const S = ME.stakes;
  const mine = v.stakes.me, theirs = v.stakes.partner;
  const pn = esc(v.partner.name);
  const firstTxt = v.first === "me" ? t("first_me") : v.first === "partner" ? t("first_partner", { name: pn }) : t("first_none");
  const stakeCards = Object.entries(S).map(([k, s]) => `<button class="stake ${mine && mine.type === k ? "on" : ""}" data-stake="${k}">
      <b>${esc(s.title)}</b><small>${esc(s.sub)}</small></button>`).join("");
  const amounts = mine && mine.type === "money" ? `<div class="chips" style="margin-top:10px">${S.money.amounts.map(a =>
      `<button class="chip ${mine.amount === a ? "on" : ""}" data-amount="${a}">${a} ₽</button>`).join("")}</div>` : "";
  const partnerStake = !theirs ? t("partner_choosing", { name: pn }) : theirs.hidden ? t("partner_hidden", { name: pn })
    : t("partner_stakes", { name: pn, stake: esc(theirs.text) });
  const ready = v.first && mine && theirs && !theirs.hidden;
  $app.innerHTML = `${top("home")}<h1>${t("setup_title")}</h1>
    <div class="card"><b>${t("who_first")}</b><p class="muted">${firstTxt}. ${t("first_hint")}</p>
      <div class="chips"><button class="chip ${v.first === "me" ? "on" : ""}" data-first="me">${t("me")}</button>
        <button class="chip ${v.first === "partner" ? "on" : ""}" data-first="partner">${pn}</button>
        <button class="chip" data-first="random">${t("lot")}</button></div></div>
    <div class="card"><b>${t("your_stake")}</b><p class="muted">${t("stake_hint")}</p>
      <div class="stakes">${stakeCards}</div>${amounts}</div>
    <div class="card"><p>${partnerStake}</p>
      ${theirs && theirs.type === "wish18" ? `<button class="btn small secondary" id="veto">${t("ask_other")}</button>` : ""}</div>
    <div class="card"><p>${v.confirmed.me ? t("you_agree") : t("you_not")} · ${v.confirmed.partner ? t("p_agree", { name: pn }) : t("p_not", { name: pn })}</p>
      <p class="muted">${t("reset_hint")}</p>
      <button class="btn" id="confirm" ${!ready || v.confirmed.me ? "disabled" : ""}>${t("confirm")}</button></div>`;
  bind();
  const refresh = nv => setupOrNext(nv);
  $app.querySelectorAll("[data-first]").forEach(b => b.onclick = async () => refresh(await act("POST", `/games/${v.id}/first`, { choice: b.dataset.first })));
  $app.querySelectorAll("[data-stake]").forEach(b => b.onclick = async () => {
    const type = b.dataset.stake;
    if (S[type].adult && !v.ageConfirmed) return ageModal(async () => { v.ageConfirmed = true; refresh(await act("POST", `/games/${v.id}/stake`, { type })); });
    refresh(await act("POST", `/games/${v.id}/stake`, { type, amount: type === "money" ? S.money.amounts[0] : undefined }));
  });
  $app.querySelectorAll("[data-amount]").forEach(b => b.onclick = async () => refresh(await act("POST", `/games/${v.id}/stake`, { type: "money", amount: Number(b.dataset.amount) })));
  const veto = document.getElementById("veto");
  if (veto) veto.onclick = async () => refresh(await act("POST", `/games/${v.id}/veto`));
  document.getElementById("confirm").onclick = async () => {
    const adult = [mine, theirs].some(s => s && s.type === "wish18");
    const doIt = async () => { haptic("ok"); refresh(await act("POST", `/games/${v.id}/confirm`)); };
    if (adult && !v.ageConfirmed) return ageModal(doIt);
    doIt();
  };
  poll(v);
}
const setupOrNext = nv => gameScreen(nv.id, nv);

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

// Этапы: свой ход — экран мини-игры, ход партнёра — ожидание.
async function playingView(v) {
  const stageName = s => t(`stage_${s.who === "me" ? "me" : "p"}_${s.kind}`, { name: esc(v.partner.name) });
  const list = v.stages.map((s, i) => `<li class="${i === v.stage.index ? "now" : s.done ? "done" : ""}">${i + 1}. ${stageName(s)}</li>`).join("");
  if (v.stage.turn === "me") {
    const mod = await import(`./games/${v.type}.js`);
    return mod.playStage($app, v, {
      api: (m, p, b) => act(m, `/games/${v.id}${p}`, b), haptic, toast, esc, t, header: top("home"), bind, fx: { guessFx, bump },
      done: nv => { haptic("ok"); gameScreen(nv.id, nv); },
    });
  }
  $app.innerHTML = `${top("home")}<h1>${t("partner_turn")}</h1>
    <div class="card center"><div class="big" style="font-size:48px">⏳</div>
      <p>${t("now_doing", { doing: stageName(v.stages[v.stage.index]) })}</p></div>
    <div class="card"><b>${t("stages")}</b><ul class="stages">${list}</ul></div>`;
  bind();
  poll(v);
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
    : `<p class="muted center">${t("by_number")}</p>`;
  const tb = r.tiebreak ? `<div class="card"><b>${t("guess_number")}</b><p class="muted">${esc(r.tiebreak.text)}</p>
      <p>${t("tb_you", { g: r.tiebreak.myGuess, s: r.tiebreak.partnerSelf, d: r.tiebreak.myDist })}</p>
      <p>${t("tb_p", { name: pn, g: r.tiebreak.partnerGuess, s: r.tiebreak.mySelf, d: r.tiebreak.partnerDist })}</p></div>` : "";
  const opt = (qi, id) => { const o = (r.options[qi] || []).find(x => x.id === id); return o ? `${o.emoji || ""} ${esc(o.label)}` : "—"; };
  const details = r.details.map((d, i) => `<div class="detail"><div>${i + 1}. ${esc(d.text)}<div class="muted">${t("you_guessed", { a: opt(i, d.myGuess), b: opt(i, d.partnerSelf) })}</div></div>
      <div class="${d.myHit ? "hit" : "miss"}">${d.myHit ? "✓" : "✗"}</div></div>`).join("");
  $app.innerHTML = `${top("home")}${head}${how}
    <div class="card"><div class="score"><div><b>${r.score.me}</b>${t("score_you")}</div><div><b>${r.score.partner}</b>${pn}</div></div>
      <p class="muted center">${t("of_total", { n: r.total })}</p></div>
    ${tb}
    <div class="card center"><p class="prize">${prizeText(v)}</p>
      ${r.prizeDone ? `<p class="muted">${t("prize_got")}</p>` : r.winner === "me" ? `<button class="btn small secondary" id="prize">${t("prize_btn")}</button>` : ""}</div>
    ${needWheel ? `<button class="btn ghost" id="replay">${t("replay")}</button>` : ""}
    <h2>${t("review")}</h2><div class="card">${details}</div>
    <button class="btn" data-go="new:${v.type}">${t("play_again")}</button>`;
  bind();
  const p = document.getElementById("prize");
  if (p) p.onclick = async () => gameScreen(v.id, await act("POST", `/games/${v.id}/prize`));
  const rp = document.getElementById("replay");
  if (rp) rp.onclick = () => wheelView(v);
}
finishedView.revealed = {};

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
