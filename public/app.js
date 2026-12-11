// «Ставка на любовь» — экраны оболочки. Мини-игры подключаются из games/<id>.js.
const tg = window.Telegram && window.Telegram.WebApp;
const $app = document.getElementById("app");
const qs = new URLSearchParams(location.search);

// Проверка в обычном браузере: ?dev=101:Тимур (только если на сервере DEV_AUTH=1).
const DEV_USER = qs.get("dev");

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const haptic = kind => { try { tg && tg.HapticFeedback && (kind === "ok" ? tg.HapticFeedback.notificationOccurred("success") : tg.HapticFeedback.impactOccurred("light")); } catch (e) {} };

function toast(text) {
  const t = document.getElementById("toast");
  t.textContent = text; t.hidden = false;
  clearTimeout(toast.timer); toast.timer = setTimeout(() => (t.hidden = true), 3200);
}

export async function api(method, path, body) {
  const headers = { "content-type": "application/json" };
  if (tg && tg.initData) headers.authorization = "tma " + tg.initData;
  else if (DEV_USER) {
    const [id, ...name] = DEV_USER.split(":");
    headers["x-dev-user"] = `${id}:${encodeURIComponent(name.join(":") || "Игрок")}`;
    if (qs.get("start")) headers["x-dev-start"] = qs.get("start");
  }
  const r = await fetch("/api" + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(data.message || "Ошибка сети"); e.code = data.error; throw e; }
  return data;
}
// Запрос с показом ошибки.
async function act(method, path, body) {
  try { return await api(method, path, body); } catch (e) { toast(e.message); haptic(); throw e; }
}

let ME = null;
let pollTimer = null;
const stopPoll = () => { clearTimeout(pollTimer); pollTimer = null; };

function top(back) {
  return `<div class="top">${back ? `<button class="back" data-go="${back}">‹ Назад</button>` : "<span></span>"}
    <span class="balance">${ME ? ME.user.hearts : "…"} ♥</span></div>`;
}
function bind(root = $app) {
  root.querySelectorAll("[data-go]").forEach(b => b.onclick = () => go(b.dataset.go));
}
function go(where) {
  stopPoll();
  const [screen, id] = where.split(":");
  if (screen === "home") return home();
  if (screen === "game") return gameScreen(id);
  if (screen === "shop") return shop();
  if (screen === "invite") return inviteScreen(id);
  if (screen === "new") return newGame(id);
}

async function loadMe() { ME = await api("GET", "/me"); return ME; }

// ── Главная ───────────────────────────────────────────────────────────────

async function home() {
  await loadMe();
  const statusText = g => ({
    invited: ["Ждём партнёра", "grey"], expired: ["Сгорело", "grey"], setup: ["Ставки", ""],
    playing: g.myTurn ? ["Твой ход", ""] : ["Ход партнёра", "grey"], finished: g.newResult ? ["Результат!", ""] : ["Завершена", "grey"],
  }[g.status] || [g.status, "grey"]);
  const games = ME.games.map(g => {
    const [txt, cls] = statusText(g);
    return `<div class="card row list-item" data-go="game:${g.id}"><div><b>${esc(g.title)}</b>
      <div class="muted">${g.partnerName ? "с " + esc(g.partnerName) : "приглашение отправлено"}</div></div>
      <span class="badge ${cls}">${txt}</span></div>`;
  }).join("");
  const cat = ME.catalog.map(c => `<div class="card"><b>${esc(c.title)}</b><p class="muted">${esc(c.description)}</p>
      ${c.owned ? `<button class="btn" data-go="new:${c.id}">Новая игра · ${ME.invitePrice} ♥</button>
        <p class="muted center">Сердечки спишутся, когда партнёр примет приглашение</p>`
      : `<button class="btn" data-buy="game:${c.id}">Купить за ${c.price} ♥</button>`}</div>`).join("");
  $app.innerHTML = `${top()}
    <div class="card hero"><div class="big">💘</div><h1>Ставка на любовь</h1><p>Кто лучше знает партнёра — тот и выиграл ставку</p></div>
    ${ME.bonusAvailable ? `<button class="btn secondary" id="bonus">🎁 Забрать ежедневный бонус +${ME.bonus} ♥</button>` : ""}
    ${games ? `<h2>Мои игры</h2>${games}` : ""}
    <h2>Во что играем</h2>${cat}
    <button class="btn ghost" data-go="shop">Пополнить сердечки</button>`;
  bind();
  const b = document.getElementById("bonus");
  if (b) b.onclick = async () => { const r = await act("POST", "/bonus"); haptic("ok"); toast(`+${r.added} ♥`); home(); };
  $app.querySelectorAll("[data-buy]").forEach(btn => btn.onclick = async () => {
    try { await act("POST", "/buy", { item: btn.dataset.buy }); haptic("ok"); toast("Куплено навсегда!"); home(); }
    catch (e) { if (e.code === "no_hearts") shop(); }
  });
}

// ── Магазин сердечек (Telegram Stars) ────────────────────────────────────

async function shop() {
  await loadMe();
  $app.innerHTML = `${top("home")}<h1>Сердечки</h1>
    <p class="muted">Сердечки нужны для викторин, наборов вопросов и приглашений. Их нельзя выиграть, поставить или вывести.</p>
    ${ME.heartPacks.map(p => `<div class="card row"><div><b>${p.hearts} ♥</b>${p.hearts > p.stars ? `<div class="muted">+${p.hearts - p.stars} в подарок</div>` : ""}</div>
      <button class="btn small" data-pack="${p.id}">${p.stars} ⭐</button></div>`).join("")}
    <p class="muted center">Помощь с оплатой: команда /paysupport в боте</p>`;
  bind();
  $app.querySelectorAll("[data-pack]").forEach(btn => btn.onclick = async () => {
    const r = await act("POST", "/stars-invoice", { pack: btn.dataset.pack });
    if (!tg || !tg.openInvoice) return toast("Оплата работает только внутри Telegram.");
    tg.openInvoice(r.link, status => {
      if (status === "paid") { haptic("ok"); toast("Спасибо! Сердечки зачислены"); setTimeout(shop, 1200); }
    });
  });
}

// ── Новая игра: выбор набора вопросов ────────────────────────────────────

async function newGame(type) {
  await loadMe();
  const c = ME.catalog.find(x => x.id === type);
  $app.innerHTML = `${top("home")}<h1>${esc(c.title)}</h1><h2>Набор вопросов</h2>
    ${c.packs.map(p => `<div class="card row"><b>${esc(p.title)}</b>
      ${p.owned ? `<button class="btn small" data-pack="${p.id}">Играть</button>` : `<button class="btn small secondary" data-buypack="${p.id}">${p.price} ♥</button>`}</div>`).join("")}
    <p class="muted">Создание игры стоит ${ME.invitePrice} ♥. Они спишутся, только когда партнёр примет приглашение. Если за 48 часов не примет — приглашение сгорит бесплатно.</p>`;
  bind();
  $app.querySelectorAll("[data-buypack]").forEach(b => b.onclick = async () => {
    try { await act("POST", "/buy", { item: `pack:${type}:${b.dataset.buypack}` }); haptic("ok"); newGame(type); } catch (e) { if (e.code === "no_hearts") shop(); }
  });
  $app.querySelectorAll("[data-pack]").forEach(b => b.onclick = async () => {
    try { const g = await act("POST", "/games", { type, pack: b.dataset.pack }); gameScreen(g.id, g); } catch (e) { if (e.code === "no_hearts") shop(); }
  });
}

// ── Приглашение (у партнёра) ─────────────────────────────────────────────

async function inviteScreen(code) {
  await loadMe();
  let info;
  try { info = await api("GET", `/invite/${code}`); } catch (e) { $app.innerHTML = `${top("home")}<div class="card center"><p>${esc(e.message)}</p></div>`; return bind(); }
  if (info.mine || info.joined) return gameScreen(info.gameId);
  const dead = info.status === "expired" ? "Приглашение сгорело: прошло 48 часов. Попроси прислать новое."
    : info.status !== "invited" ? "В эту игру уже играют двое." : null;
  $app.innerHTML = `${top("home")}<div class="card hero"><div class="big">💌</div>
      <h1>${esc(info.creatorName)} зовёт тебя сыграть</h1><p>«${esc(info.title)}» — кто лучше знает партнёра?</p></div>
    ${dead ? `<div class="card center">${dead}</div>` : `<div class="card"><p>Вы оба отвечаете на вопросы о себе, потом угадываете ответы друг друга.
      Перед игрой каждый делает ставку — победитель получает ставку проигравшего.</p><p class="muted">Для тебя игра бесплатная.</p></div>
      <button class="btn" id="accept">Принять приглашение</button>`}`;
  bind();
  const b = document.getElementById("accept");
  if (b) b.onclick = async () => { const v = await act("POST", `/invite/${code}/accept`); haptic("ok"); gameScreen(v.id, v); };
}

// ── Экран игры ────────────────────────────────────────────────────────────

async function gameScreen(id, preloaded) {
  stopPoll();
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
  $app.innerHTML = `${top("home")}<div class="card center"><p>${v.status === "expired" ? "Приглашение сгорело: партнёр не принял его за 48 часов. Сердечки не списаны." : "Игра отменена."}</p>
    <button class="btn" data-go="new:${v.type}">Создать новую</button></div>`;
  bind();
}

function invitedView(v) {
  const left = Math.max(0, Math.round((v.expiresAt - Date.now()) / 3600000));
  $app.innerHTML = `${top("home")}<h1>Пригласи партнёра</h1>
    <div class="card"><p>Отправь ссылку своей половинке. Игра начнётся, когда партнёр её откроет и примет.</p>
      <div class="linkbox">${esc(v.invite.link)}</div>
      <button class="btn" id="share">Отправить в Telegram</button>
      <button class="btn secondary" id="copy">Скопировать ссылку</button>
      <p class="muted center">Ссылка действует ещё ${left} ч. ${ME.invitePrice} ♥ спишутся, когда партнёр примет.</p></div>
    <button class="btn ghost" id="cancel">Отменить приглашение</button>`;
  bind();
  const text = "Давай проверим, кто кого лучше знает? 💘 Игра «Ставка на любовь»";
  document.getElementById("share").onclick = () => {
    const url = `https://t.me/share/url?url=${encodeURIComponent(v.invite.link)}&text=${encodeURIComponent(text)}`;
    tg && tg.openTelegramLink ? tg.openTelegramLink(url) : window.open(url, "_blank");
  };
  document.getElementById("copy").onclick = async () => { try { await navigator.clipboard.writeText(v.invite.link); toast("Скопировано"); } catch (e) { toast("Не удалось скопировать"); } };
  document.getElementById("cancel").onclick = async () => { await act("POST", `/games/${v.id}/cancel`); home(); };
  poll(v);
}

// Подготовка: кто первый, ставки, согласие.
function setupView(v) {
  const S = ME.stakes;
  const mine = v.stakes.me, theirs = v.stakes.partner;
  const firstTxt = v.first === "me" ? "Первым отвечаешь ты" : v.first === "partner" ? `Первым отвечает ${esc(v.partner.name)}` : "Ещё не выбрано";
  const stakeCards = Object.entries(S).map(([k, s]) => `<button class="stake ${mine && mine.type === k ? "on" : ""}" data-stake="${k}">
      <b>${esc(s.title)}</b><small>${esc(s.sub)}</small></button>`).join("");
  const amounts = mine && mine.type === "money" ? `<div class="chips" style="margin-top:10px">${S.money.amounts.map(a =>
      `<button class="chip ${mine.amount === a ? "on" : ""}" data-amount="${a}">${a} ₽</button>`).join("")}</div>` : "";
  const partnerStake = !theirs ? `${esc(v.partner.name)} ещё выбирает` : theirs.hidden ? `${esc(v.partner.name)} выбрал(а) ставку — покажем, когда выберешь ты`
    : `${esc(v.partner.name)} ставит: <b>${esc(theirs.text)}</b>`;
  const ready = v.first && mine && theirs && !theirs.hidden;
  $app.innerHTML = `${top("home")}<h1>Подготовка</h1>
    <div class="card"><b>Кто отвечает первым?</b><p class="muted">${firstTxt}. Первый раньше проходит каждый этап.</p>
      <div class="chips"><button class="chip ${v.first === "me" ? "on" : ""}" data-first="me">Я</button>
        <button class="chip ${v.first === "partner" ? "on" : ""}" data-first="partner">${esc(v.partner.name)}</button>
        <button class="chip" data-first="random">🎲 Жребий</button></div></div>
    <div class="card"><b>Твоя ставка</b><p class="muted">Проиграешь — выполняешь её для партнёра. Деньги приложение не переводит, только записывает.</p>
      <div class="stakes">${stakeCards}</div>${amounts}</div>
    <div class="card"><p>${partnerStake}</p>
      ${theirs && theirs.type === "wish18" ? `<button class="btn small secondary" id="veto">Попросить другую ставку</button>` : ""}</div>
    <div class="card"><p>${v.confirmed.me ? "✅ Ты согласен(на)" : "Ты ещё не подтвердил(а)"} · ${v.confirmed.partner ? `✅ ${esc(v.partner.name)} согласен(на)` : `${esc(v.partner.name)} ещё не подтвердил(а)`}</p>
      <p class="muted">Любое изменение ставок или порядка сбрасывает согласие.</p>
      <button class="btn" id="confirm" ${!ready || v.confirmed.me ? "disabled" : ""}>Согласен, начинаем</button></div>`;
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
  bg.innerHTML = `<div class="modal"><h2>Подтвердите, что вам есть 18 лет</h2>
    <p class="muted">Ставка «Особое желание 18+» — одно желание наедине, по взаимному согласию.</p>
    <button class="btn" id="yes">Мне есть 18</button><button class="btn secondary" id="no">Выбрать другую ставку</button></div>`;
  document.body.appendChild(bg);
  bg.querySelector("#no").onclick = () => bg.remove();
  bg.querySelector("#yes").onclick = async () => { bg.remove(); await act("POST", "/age-confirm"); ME.user.ageConfirmed = true; onYes(); };
}

// Этапы: свой ход — экран мини-игры, ход партнёра — ожидание.
async function playingView(v) {
  const stageName = s => (s.kind === "self" ? "отвечает о себе" : "угадывает ответы партнёра");
  const list = v.stages.map((s, i) => `<li class="${i === v.stage.index ? "now" : s.done ? "done" : ""}">${i + 1}. ${s.who === "me" ? "Ты" : esc(v.partner.name)} ${stageName(s)}</li>`).join("");
  if (v.stage.turn === "me") {
    const mod = await import(`./games/${v.type}.js`);
    return mod.playStage($app, v, {
      api: (m, p, b) => act(m, `/games/${v.id}${p}`, b), haptic, toast, esc, header: top("home"), bind,
      done: nv => { haptic("ok"); gameScreen(nv.id, nv); },
    });
  }
  $app.innerHTML = `${top("home")}<h1>Ход партнёра</h1>
    <div class="card center"><div class="big" style="font-size:48px">⏳</div>
      <p>Сейчас ${esc(v.partner.name)} ${stageName(v.stages[v.stage.index])}. Мы пришлём сообщение, когда будет твоя очередь.</p></div>
    <div class="card"><b>Этапы</b><ul class="stages">${list}</ul></div>`;
  bind();
  poll(v);
}

// ── Итог: рулетка, «угадай число», победитель ────────────────────────────

const PALETTE = { me: "#e8436b", partner: "#7a5cff", draw: "#f5b301" };

function prizeText(v) {
  const r = v.result, my = v.stakes.me, their = v.stakes.partner, pn = esc(v.partner.name);
  const iPay = my.type === "wish18" ? `Ты выполняешь особое желание партнёра` : `${pn} получает твою ставку: ${esc(my.text)}`;
  const theyPay = their.type === "wish18" ? `${pn} выполняет твоё особое желание` : `Тебе достаётся ставка партнёра: ${esc(their.text)}`;
  if (r.outcome === "love") return `Каждый выполняет свою ставку для партнёра 💞<br>${theyPay}<br>${iPay}`;
  return r.winner === "me" ? theyPay : iPay;
}

function finishedView(v) {
  const r = v.result;
  const needWheel = !!r.roulette;
  if (needWheel && !finishedView.revealed[v.id] && !r.seen) return wheelView(v);
  finishedView.revealed[v.id] = true;
  if (!r.seen) api("POST", `/games/${v.id}/seen`).catch(() => {});
  const head = r.outcome === "love" ? `<div class="confetti">💞</div><h1 class="center">Победила любовь!</h1>`
    : r.winner === "me" ? `<div class="confetti">🏆</div><h1 class="center">Ты победил(а)!</h1>`
    : `<div class="confetti">💐</div><h1 class="center">Победа за ${esc(v.partner.name)}</h1>`;
  const how = r.outcome === "score" ? "" : r.outcome === "roulette" ? `<p class="muted center">Счёт равный — решила рулетка 🎡</p>`
    : `<p class="muted center">Рулетка выпала на «Ничью» — решил вопрос «угадай число»</p>`;
  const tb = r.tiebreak ? `<div class="card"><b>Угадай число</b><p class="muted">${esc(r.tiebreak.text)}</p>
      <p>Ты: ${r.tiebreak.myGuess} (на самом деле ${r.tiebreak.partnerSelf}, ошибка ${r.tiebreak.myDist})</p>
      <p>${esc(v.partner.name)}: ${r.tiebreak.partnerGuess} (на самом деле ${r.tiebreak.mySelf}, ошибка ${r.tiebreak.partnerDist})</p></div>` : "";
  const opt = (qi, id) => { const o = (r.options[qi] || []).find(x => x.id === id); return o ? `${o.emoji || ""} ${esc(o.label)}` : "—"; };
  const details = r.details.map((d, i) => `<div class="detail"><div>${i + 1}. ${esc(d.text)}<div class="muted">Ты угадал(а): ${opt(i, d.myGuess)} · выбор: ${opt(i, d.partnerSelf)}</div></div>
      <div class="${d.myHit ? "hit" : "miss"}">${d.myHit ? "✓" : "✗"}</div></div>`).join("");
  $app.innerHTML = `${top("home")}${head}${how}
    <div class="card"><div class="score"><div><b>${r.score.me}</b>ты угадал(а)</div><div><b>${r.score.partner}</b>${esc(v.partner.name)}</div></div>
      <p class="muted center">из ${r.total}</p></div>
    ${tb}
    <div class="card center"><p class="prize">${prizeText(v)}</p>
      ${r.prizeDone ? `<p class="muted">✅ Приз получен</p>` : r.winner === "me" ? `<button class="btn small secondary" id="prize">Приз получен</button>` : ""}</div>
    ${needWheel ? `<button class="btn ghost" id="replay">Посмотреть рулетку ещё раз</button>` : ""}
    <h2>Разбор</h2><div class="card">${details}</div>
    <button class="btn" data-go="new:${v.type}">Сыграть ещё</button>`;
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
  const labels = stops.map(s => { const mid = (s.a + s.b) / 2; return `<span class="lbl" style="transform: rotate(${mid}deg) translate(0, -88px) rotate(${-mid}deg) translate(-50%, -50%)">${esc(s.who === "me" ? "Ты" : s.label)}</span>`; }).join("");
  $app.innerHTML = `${top("home")}<h1 class="center">Ничья ${r.score.me}:${r.score.partner}!</h1>
    <p class="center muted">Крутим рулетку: 45% — ты, 45% — ${esc(v.partner.name)}, 10% — «Ничья»</p>
    <div class="wheel-wrap"><div class="pointer">▼</div><div class="wheel" id="wheel" style="background: conic-gradient(${grad})">${labels}</div></div>
    <button class="btn" id="spin">Крутить!</button>`;
  bind();
  document.getElementById("spin").onclick = e => {
    e.target.disabled = true; haptic();
    const w = document.getElementById("wheel");
    w.style.transition = "transform 5s cubic-bezier(.12,.67,.15,1)";
    w.style.transform = `rotate(${360 * 6 - rl.angle}deg)`;
    setTimeout(() => {
      haptic("ok");
      const res = rl.landed === "draw" ? "«Ничья»! Решает вопрос «угадай число»…" : (rl.sectors.find(s => s.key === rl.landed).who === "me" ? "Выпало: ты!" : `Выпало: ${esc(v.partner.name)}!`);
      toast(res);
      setTimeout(() => { finishedView.revealed[v.id] = true; finishedView(v); }, 1800);
    }, 5200);
  };
}

// ── Старт ─────────────────────────────────────────────────────────────────

async function start() {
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
    $app.innerHTML = `<div class="card center"><h1>💘</h1><p>Откройте игру из Telegram.</p></div>`;
    return;
  }
  try { await loadMe(); } catch (e) { $app.innerHTML = `<div class="card center"><p>${esc(e.message)}</p></div>`; return; }
  const startParam = (tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param) || qs.get("start") || "";
  const inv = /^inv_([A-Za-z0-9]+)$/.exec(startParam);
  if (inv) return inviteScreen(inv[1]);
  if (qs.get("game")) return gameScreen(qs.get("game"));
  home();
}
start();
