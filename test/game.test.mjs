import { test } from "node:test";
import assert from "node:assert/strict";
import { makeD1 } from "./d1.mjs";
import { handle } from "../src/worker.js";
import * as shell from "../src/shell.js";
import { creditStars } from "../src/hearts.js";
import { verifyInitData, signInitData } from "../src/auth.js";
import { onUpdate } from "../src/bot.js";

// Telegram API подменяем: запоминаем, что бот отправил.
const sent = [];
globalThis.fetch = async (url, init) => {
  const body = JSON.parse(init.body || "{}");
  sent.push({ method: String(url).split("/").pop(), body });
  return new Response(JSON.stringify({ ok: true, result: "https://t.me/$invoice" }));
};

// Пол игроков по умолчанию (для мужских/женских вопросов): Тимур и Олег — m, Алина — f.
// setup({ gender: false }) — без этого, чтобы проверить шаг выбора пола.
const SEX = { 101: "m", 202: "f", 303: "m" };
function setup({ gender = true } = {}) {
  const env = { DB: makeD1(), DEV_AUTH: "1", BOT_USERNAME: "lovebet_bot", APP_URL: "https://x.test/", BOT_TOKEN: "123:abc" };
  const sexed = new Set();
  const call = async (who, method, path, body, start) => {
    const r = await raw(who, method, path, body, start);
    if (gender && !sexed.has(who.id) && SEX[who.id]) { sexed.add(who.id); await raw(who, "POST", "/gender", { gender: SEX[who.id] }); }
    return r;
  };
  const raw = async (who, method, path, body, start) => {
    const headers = { "x-dev-user": `${who.id}:${encodeURIComponent(who.name)}`, "content-type": "application/json" };
    if (start) headers["x-dev-start"] = start;
    const waits = [];
    const res = await handle(new Request("https://x.test/api" + path, { method, headers, body: body ? JSON.stringify(body) : undefined }),
      env, { waitUntil: p => waits.push(p) });
    await Promise.all(waits);
    const data = await res.json();
    return { http: res.status, ...data };
  };
  return { env, call };
}
const TIM = { id: 101, name: "Тимур" }, ALINA = { id: 202, name: "Алина" }, OLEG = { id: 303, name: "Олег" };

const slot = (q, letter) => q.options["abcd".indexOf(letter)].id;

async function answerAll(call, who, gameId, pick) {
  const v = await call(who, "GET", `/games/${gameId}`);
  assert.ok(["self", "guess"].includes(v.step), `${who.name} должен отвечать, а шаг ${v.step}`);
  for (const q of v.questions) {
    // в тестах выбираем вариант по позиции: «a» — первый из 4 показанных, «d» — последний
    const value = slot(q, pick.choice(q.q));
    const r = await call(who, "POST", `/games/${gameId}/answer`, { q: q.q, value });
    assert.equal(r.ok, true, JSON.stringify(r));
  }
  return call(who, "POST", `/games/${gameId}/finish-stage`);
}

// Создатель начинает игру: партия создаётся, первым шагом идёт отправка приглашения, потом — ставка.
async function created(call, body) {
  const g0 = await call(TIM, "POST", "/games", body);
  if (g0.error) return g0;
  assert.equal(g0.step, "send", "сначала — отправить приглашение");
  return call(TIM, "POST", `/games/${g0.id}/invite-sent`);
}

// Пара: Тимур создал игру и поставил, Алина приняла и поставила. Возвращает id игры.
async function startGame(call, { aliStake = { type: "dinner" } } = {}) {
  await call(TIM, "GET", "/me");
  assert.equal((await call(TIM, "POST", "/buy", { item: "game:know_me" })).item, "game:know_me");
  const g = await created(call, { type: "know_me", pack: "base" });
  await call(TIM, "POST", `/games/${g.id}/stake`, { type: "money", amount: 300 });
  await call(ALINA, "GET", "/me", null, `inv_${g.invite.code}`);
  const acc = await call(ALINA, "POST", `/invite/${g.invite.code}/accept`);
  assert.equal(acc.http, 200, JSON.stringify(acc));
  const a = await call(ALINA, "POST", `/games/${g.id}/stake`, aliStake);
  assert.equal(a.step, "self", "после ставки — сразу вопросы, подтверждать ничего не нужно");
  assert.equal((await call(TIM, "GET", `/games/${g.id}`)).step, "self");
  return g.id;
}

test("сердечки: старт, покупка викторины, приглашение, бонус за нового игрока", async () => {
  const { call } = setup();
  const me = await call(TIM, "GET", "/me");
  assert.equal(me.user.hearts, 100);
  // без викторины пригласить нельзя
  assert.equal((await call(TIM, "POST", "/games", { type: "know_me" })).error, "need_game");
  await call(TIM, "POST", "/buy", { item: "game:know_me" });
  assert.equal((await call(TIM, "POST", "/buy", { item: "game:know_me" })).error, "owned");
  assert.equal((await call(TIM, "GET", "/me")).user.hearts, 30);
  // пакеты вопросов отдельно не продаются: все темы уже в викторине
  assert.notEqual((await call(TIM, "POST", "/buy", { item: "pack:know_me:pack2" })).ok, true);
  assert.equal((await call(TIM, "GET", "/me")).user.hearts, 30);
});

test("приглашение: 10 ♥ списываются при принятии, +20 ♥ за нового игрока, третий не войдёт", async () => {
  const { call } = setup();
  await call(TIM, "GET", "/me");
  await call(TIM, "POST", "/buy", { item: "game:know_me" });
  const g = await created(call, { type: "know_me" });
  assert.match(g.invite.link, /^https:\/\/t\.me\/lovebet_bot\?startapp=inv_/);
  assert.equal((await call(TIM, "GET", "/me")).user.hearts, 30, "до принятия не списано");
  assert.equal((await call(TIM, "POST", `/invite/${g.invite.code}/accept`)).error, "own_invite");
  await call(ALINA, "GET", "/me", null, `inv_${g.invite.code}`); // новая, пришла по ссылке
  const info = await call(ALINA, "GET", `/invite/${g.invite.code}`);
  assert.equal(info.creatorName, "Тимур");
  const acc = await call(ALINA, "POST", `/invite/${g.invite.code}/accept`);
  assert.equal(acc.status, "playing");
  assert.equal(acc.step, "stake");
  assert.equal((await call(TIM, "GET", "/me")).user.hearts, 30 - 10 + 20);
  assert.equal((await call(ALINA, "GET", "/me")).user.hearts, 100, "партнёр играет бесплатно");
  // Алина не купила викторину — пригласить Тимура не может
  assert.equal((await call(ALINA, "POST", "/games", { type: "know_me" })).error, "need_game");
  assert.equal((await call(OLEG, "POST", `/invite/${g.invite.code}/accept`)).error, "taken");
  assert.equal((await call(OLEG, "GET", `/games/${g.id}`)).error, "forbidden");
  assert.ok(sent.some(s => s.body.chat_id === TIM.id && /принял/.test(s.body.text)));
});

test("приглашение сгорает через 48 часов и ничего не стоит", async () => {
  const { env, call } = setup();
  await call(TIM, "GET", "/me");
  await call(TIM, "POST", "/buy", { item: "game:know_me" });
  const g = await created(call, { type: "know_me" });
  env.DB.raw.prepare("UPDATE games SET expires_at = ? WHERE id = ?").run(Date.now() - 1, g.id);
  assert.equal((await call(ALINA, "POST", `/invite/${g.invite.code}/accept`)).error, "expired");
  assert.equal((await call(TIM, "GET", "/me")).user.hearts, 30);
  assert.equal((await call(TIM, "GET", "/me")).games[0].status, "expired");
  // свою часть можно играть и со сгоревшей ссылкой, а ссылку — обновить бесплатно
  const v = await call(TIM, "GET", `/games/${g.id}`);
  assert.equal(v.invite, null);
  assert.equal(v.canRenew, true);
  assert.equal(v.step, "stake");
  const r = await call(TIM, "POST", `/games/${g.id}/renew`);
  assert.notEqual(r.invite.code, g.invite.code);
  assert.ok(r.expiresAt > Date.now() + 47 * 3600 * 1000);
  assert.equal((await call(ALINA, "POST", `/invite/${g.invite.code}/accept`)).error, "not_found", "старая ссылка больше не работает");
  assert.equal((await call(ALINA, "POST", `/invite/${r.invite.code}/accept`)).status, "playing");
  assert.equal((await call(TIM, "POST", `/games/${g.id}/renew`)).error, "bad_state");
  assert.equal((await call(TIM, "GET", "/me")).user.hearts, 20);
});

test("партия начинается с отправки приглашения; неотправленная не дублируется", async () => {
  const { call } = setup();
  await call(TIM, "GET", "/me");
  await call(TIM, "POST", "/buy", { item: "game:know_me" });
  const g = await call(TIM, "POST", "/games", { type: "know_me" });
  assert.equal(g.step, "send");
  assert.equal((await call(TIM, "POST", `/games/${g.id}/stake`, { type: "dinner" })).error, "not_your_turn");
  assert.equal((await call(TIM, "GET", "/me")).games[0].myTurn, true);
  const again = await call(TIM, "POST", "/games", { type: "know_me" });
  assert.equal(again.id, g.id, "пока приглашение не отправлено, «Играть» открывает ту же партию");
  assert.equal((await call(ALINA, "POST", `/games/${g.id}/invite-sent`)).error, "forbidden");
  const s = await call(TIM, "POST", `/games/${g.id}/invite-sent`);
  assert.equal(s.step, "stake");
  assert.notEqual((await call(TIM, "POST", "/games", { type: "know_me" })).id, g.id, "после отправки — новая партия");
});

test("если у пригласившего кончились сердечки, принять нельзя", async () => {
  const { env, call } = setup();
  await call(TIM, "GET", "/me");
  await call(TIM, "POST", "/buy", { item: "game:know_me" });
  const g = await created(call, { type: "know_me" });
  env.DB.raw.prepare("UPDATE users SET hearts = 5 WHERE id = ?").run(TIM.id);
  assert.equal((await call(ALINA, "POST", `/invite/${g.invite.code}/accept`)).error, "inviter_no_hearts");
  assert.equal((await call(TIM, "GET", "/me")).user.hearts, 5);
});

test("ставки: одно нажатие, без подтверждения; скрыты до выбора обоими; 18+ спрашивает возраст у того, кто ставит", async () => {
  const { call } = setup();
  await call(TIM, "GET", "/me");
  await call(TIM, "POST", "/buy", { item: "game:know_me" });
  const g = await created(call, { type: "know_me" });
  assert.equal(g.step, "stake", "создатель сразу выбирает ставку");
  assert.equal((await call(TIM, "POST", `/games/${g.id}/answer`, { q: 0, value: "x" })).error, "not_your_turn");
  assert.equal((await call(TIM, "POST", `/games/${g.id}/stake`, { type: "wish18" })).error, "need_age");
  await call(TIM, "POST", "/age-confirm");
  const t0 = await call(TIM, "POST", `/games/${g.id}/stake`, { type: "wish18" });
  assert.equal(t0.step, "self", "после ставки — сразу вопросы, партнёр не нужен");
  assert.equal((await call(TIM, "POST", `/games/${g.id}/stake`, { type: "dinner" })).error, "bad_state", "ставка делается один раз");
  await call(ALINA, "POST", `/invite/${g.invite.code}/accept`);
  let a = await call(ALINA, "GET", `/games/${g.id}`);
  assert.equal(a.step, "stake");
  assert.deepEqual(a.stakes.partner, { hidden: true });
  assert.equal((await call(ALINA, "POST", `/games/${g.id}/stake`, { type: "money", amount: 150 })).error, "bad_amount");
  a = await call(ALINA, "POST", `/games/${g.id}/stake`, { type: "money", amount: 500 });
  assert.equal(a.step, "self");
  assert.equal(a.stakes.partner.type, "wish18");
  assert.equal((await call(ALINA, "POST", `/games/${g.id}/confirm`)).http, 404, "подтверждения ставок больше нет");
});

test("полная игра: создатель проходит обе части сразу, партнёр — когда примет; итог, когда закончили оба", async () => {
  const { call } = setup();
  await call(TIM, "GET", "/me");
  await call(TIM, "POST", "/buy", { item: "game:know_me" });
  const g = await created(call, { type: "know_me", pack: "base" });
  const id = g.id;
  await call(TIM, "POST", `/games/${id}/stake`, { type: "money", amount: 300 });
  // Тимур о себе: всегда «a», число 30 — партнёра ещё нет
  assert.equal((await call(TIM, "POST", `/games/${id}/answer`, { q: 0, value: "z" })).error, "bad_answer");
  assert.equal((await call(TIM, "POST", `/games/${id}/finish-stage`)).error, "incomplete");
  const s1 = await answerAll(call, TIM, id, { choice: () => "a" });
  assert.equal(s1.step, "guess", "угадывать можно сразу");
  assert.equal(s1.liveCheck, false);
  // Тимур угадывает до того, как Алина ответила: проверки сразу нет, итог покажет
  const tg = await call(TIM, "GET", `/games/${id}`);
  assert.match(tg.questions[0].text, /партнёр/); // догадка про партнёра, который ещё не принял
  const early = await call(TIM, "POST", `/games/${id}/answer`, { q: 0, value: slot(tg.questions[0], "c") });
  assert.equal(early.hit, undefined);
  const s2 = await answerAll(call, TIM, id, { choice: q => (q > 0 && q < 8 ? "b" : "c") });
  assert.equal(s2.step, "invite", "своя часть готова — ждём партнёра");
  assert.ok(s2.invite.link);
  assert.deepEqual(s2.progress.me, { stake: true, self: true, guess: true });
  // Алина принимает, ставит, соглашается
  await call(ALINA, "POST", `/invite/${g.invite.code}/accept`);
  assert.equal((await call(TIM, "GET", `/games/${id}`)).step, "wait");
  assert.equal((await call(ALINA, "POST", `/games/${id}/answer`, { q: 0, value: "a" })).error, "not_your_turn");
  await call(ALINA, "POST", `/games/${id}/stake`, { type: "dinner" });
  // Алина о себе: «b», 40
  await answerAll(call, ALINA, id, { choice: () => "b" });
  // Алина угадывает: ответы Тимура уже есть — каждая догадка проверяется сразу
  const ag = await call(ALINA, "GET", `/games/${id}`);
  assert.equal(ag.liveCheck, true);
  const miss = await call(ALINA, "POST", `/games/${id}/answer`, { q: 0, value: slot(ag.questions[0], "c") });
  assert.deepEqual({ ...miss, http: undefined }, { http: undefined, ok: true, hit: false, right: slot(ag.questions[0], "a") });
  assert.equal((await call(ALINA, "POST", `/games/${id}/answer`, { q: 0, value: slot(ag.questions[0], "a") })).error, "locked");
  assert.deepEqual((await call(ALINA, "GET", `/games/${id}`)).checks, { 0: { hit: false, right: slot(ag.questions[0], "a") } });
  const hit = await call(ALINA, "POST", `/games/${id}/answer`, { q: 1, value: slot(ag.questions[1], "a") });
  assert.deepEqual({ ...hit, http: undefined }, { http: undefined, ok: true, hit: true });
  // «угадай число» не проверяется сразу
  assert.equal((await call(ALINA, "POST", `/games/${id}/answer`, { q: 10, value: 30 })).hit, undefined);
  const af = await answerAll(call, ALINA, id, { choice: q => (q === 0 ? "c" : q < 4 ? "a" : "d") });
  // итог сразу, как только оба прошли обе части
  assert.equal(af.status, "finished");
  const fin = await call(TIM, "GET", `/games/${id}`);
  assert.equal(fin.stakes.partner.text, "Ужин");
  // Тимур: «b» на вопросах 1–7 → 7; Алина: «a» на 1–3 → 3
  assert.deepEqual(fin.result.score, { me: 7, partner: 3 });
  assert.equal(fin.result.winner, "me");
  assert.equal(fin.result.outcome, "score");
  assert.equal(fin.result.roulette, null);
  assert.equal(fin.result.details[0].myHit, false);
  assert.equal(fin.result.details[1].myHit, true);
  // для листания вопросов: обе стороны догадок и показанные варианты
  assert.equal(fin.result.details[1].partnerGuess, fin.result.details[1].mySelf);
  assert.equal(fin.result.options[0].length, 4);
  const a = await call(ALINA, "GET", `/games/${id}`);
  assert.equal(a.result.winner, "partner");
  // приз отмечает только победитель
  assert.equal((await call(ALINA, "POST", `/games/${id}/prize`)).error, "forbidden");
  assert.equal((await call(TIM, "POST", `/games/${id}/prize`)).result.prizeDone, true);
  // уведомление о результате не называет победителя
  const last = sent.filter(s => /Результат готов/.test(s.body.text || ""));
  assert.equal(last.length >= 2, true);
  assert.ok(last.every(s => !/Тимур|Алина/.test(s.body.text)));
});

// Ничья по счёту: доводим игру до последнего этапа и завершаем его с заданным случайным числом.
async function tieGame(call, env, rnd) {
  const id = await startGame(call);
  await answerAll(call, TIM, id, { choice: () => "a" });
  await answerAll(call, ALINA, id, { choice: () => "b" });
  await answerAll(call, TIM, id, { choice: q => (q < 5 ? "b" : "c") });
  const v = await call(ALINA, "GET", `/games/${id}`);
  for (const q of v.questions)
    await call(ALINA, "POST", `/games/${id}/answer`, { q: q.q, value: slot(q, q.q < 5 ? "a" : "d") });
  await shell.finishStage(env.DB, env, { id: ALINA.id, first_name: "Алина" }, id, () => rnd);
  return [await call(TIM, "GET", `/games/${id}`), await call(ALINA, "GET", `/games/${id}`)];
}

test("ничья → рулетка выбирает имя (45/45), оба видят один и тот же угол", async () => {
  const { env, call } = setup();
  const [t, a] = await tieGame(call, env, 0.2);
  assert.deepEqual(t.result.score, { me: 5, partner: 5 });
  assert.equal(t.result.outcome, "roulette");
  assert.equal(t.result.roulette.landed, "first");
  assert.equal(t.result.winner, "me");
  assert.equal(a.result.winner, "partner");
  assert.equal(t.result.roulette.angle, a.result.roulette.angle);
  assert.equal(t.result.roulette.angle, 72);
  assert.equal(t.result.roulette.sectors[0].label, "Тимур");
  const s2 = setup();
  const [t2] = await tieGame(s2.call, s2.env, 0.6);
  assert.equal(t2.result.roulette.landed, "second");
  assert.equal(t2.result.winner, "partner");
});

test("ничья → «Ничья» на рулетке → сразу «Победила любовь», без вопроса-числа", async () => {
  const s = setup();
  const [t, a] = await tieGame(s.call, s.env, 0.95);
  assert.equal(t.result.roulette.landed, "draw");
  assert.equal(t.result.outcome, "love");
  assert.equal(t.result.winner, null);
  assert.equal(a.result.outcome, "love");
  assert.ok(!t.result.tiebreak);
  assert.equal(t.result.details.length, 10); // только 10 вопросов, 11-го числового нет
});

test("ежедневный бонус — раз в день", async () => {
  const { call } = setup();
  await call(TIM, "GET", "/me");
  assert.equal((await call(TIM, "POST", "/bonus")).added, 5);
  assert.equal((await call(TIM, "POST", "/bonus")).error, "bonus_taken");
  const me = await call(TIM, "GET", "/me");
  assert.equal(me.user.hearts, 105);
  assert.equal(me.bonusAvailable, false);
});

test("Stars: проверка счёта и начисление один раз на платёж", async () => {
  const { env, call } = setup();
  await call(TIM, "GET", "/me");
  sent.length = 0;
  await onUpdate(env, env.DB, { pre_checkout_query: { id: "q1", from: { id: TIM.id }, currency: "XTR", total_amount: 300, invoice_payload: `hearts:h330:${TIM.id}` } });
  assert.equal(sent[0].body.ok, true);
  await onUpdate(env, env.DB, { pre_checkout_query: { id: "q2", from: { id: TIM.id }, currency: "XTR", total_amount: 100, invoice_payload: `hearts:h330:${TIM.id}` } });
  assert.equal(sent[1].body.ok, false);
  const pay = { message: { chat: { id: TIM.id }, from: { id: TIM.id }, successful_payment: { telegram_payment_charge_id: "ch1", invoice_payload: `hearts:h330:${TIM.id}`, total_amount: 300 } } };
  await onUpdate(env, env.DB, pay);
  await onUpdate(env, env.DB, pay);
  assert.equal((await call(TIM, "GET", "/me")).user.hearts, 430);
});

test("подпись initData Telegram", async () => {
  const fields = { auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id: 7, first_name: "Ann" }), start_param: "inv_abc" };
  const data = await signInitData(fields, "123:abc");
  const ok = await verifyInitData(data, "123:abc");
  assert.equal(ok.user.id, 7);
  assert.equal(ok.startParam, "inv_abc");
  assert.equal(await verifyInitData(data, "123:other"), null);
  assert.equal(await verifyInitData(data.replace("Ann", "Bob"), "123:abc"), null);
  // без DEV_AUTH заголовок разработчика не работает
  const env = { DB: makeD1(), BOT_TOKEN: "123:abc" };
  const r = await handle(new Request("https://x.test/api/me", { headers: { "x-dev-user": "1:x" } }), env, { waitUntil() {} });
  assert.equal(r.status, 401);
  const r2 = await handle(new Request("https://x.test/api/me", { headers: { authorization: "tma " + data } }), env, { waitUntil() {} });
  assert.equal((await r2.json()).user.hearts, 100);
});

test("в игре 4 варианта из пула, одинаковые для обоих; ответ можно поменять", async () => {
  const { call } = setup();
  const id = await startGame(call);
  const t1 = await call(TIM, "GET", `/games/${id}`);
  const t2 = await call(TIM, "GET", `/games/${id}`);
  const q0 = t1.questions[0];
  assert.equal(q0.options.length, 4);
  assert.deepEqual(q0.options, t2.questions[0].options); // повторный запрос не перемешивает
  assert.equal(t1.questions.filter(q => !q.bonus).length, 10);
  // вариант из пула, которого нет среди показанных, не принимается
  const { TOPICS } = await import("../src/games/know_me/index.js");
  const topic = TOPICS.find(t => t.question.title === q0.title).question;
  const hidden = topic.options.find(o => !q0.options.some(x => x.id === o.id));
  assert.equal((await call(TIM, "POST", `/games/${id}/answer`, { q: 0, value: hidden.id })).error, "bad_answer");
  // «назад» и смена ответа: сохраняется последний
  await call(TIM, "POST", `/games/${id}/answer`, { q: 0, value: q0.options[0].id });
  await call(TIM, "POST", `/games/${id}/answer`, { q: 0, value: q0.options[2].id });
  assert.equal((await call(TIM, "GET", `/games/${id}`)).answers[0], q0.options[2].id);
  await answerAll(call, TIM, id, { choice: () => "a" });
  const a1 = await call(ALINA, "GET", `/games/${id}`);
  await answerAll(call, ALINA, id, { choice: () => "b" });
  const g = await call(TIM, "GET", `/games/${id}`);
  assert.deepEqual(g.questions.map(q => q.options), a1.questions.map(q => q.options)); // угадывающий видит те же варианты
  assert.match(g.questions[0].text, /Алина/); // вопрос про партнёра, с её именем
});

test("Stars: /paysupport — возврат сразу, пока сердечки не потрачены; иначе заявка владельцу", async () => {
  const { env, call } = setup();
  env.OWNER_ID = "999";
  await call(TIM, "GET", "/me");
  const pay = (ch, pack, stars) => onUpdate(env, env.DB, { message: { chat: { id: TIM.id }, from: { id: TIM.id, first_name: "Тимур" },
    successful_payment: { currency: "XTR", telegram_payment_charge_id: ch, invoice_payload: `hearts:${pack}:${TIM.id}`, total_amount: stars } } });
  await pay("chA", "h100", 100);
  await pay("chB", "h700", 600);
  assert.equal((await call(TIM, "GET", "/me")).user.hearts, 900);
  // подделка: сумма не совпала — платёж записан с 0 ♥, игрок видит просьбу открыть /paysupport
  sent.length = 0;
  await pay("chX", "h700", 100);
  assert.equal((await call(TIM, "GET", "/me")).user.hearts, 900);
  assert.ok(sent.some(s => s.method === "sendMessage" && /paysupport/.test(s.body.text)));

  sent.length = 0;
  await onUpdate(env, env.DB, { message: { chat: { id: TIM.id }, from: { id: TIM.id }, text: "/paysupport" } });
  const kb = sent[0].body.reply_markup.inline_keyboard.flat();
  assert.equal(kb.length, 3);
  const btnB = kb[1].callback_data;
  const btnA = kb[2]; // список от новых к старым: chX, chB, chA
  const press = (data, from = TIM.id) => onUpdate(env, env.DB, { callback_query: { id: "c", from: { id: from }, data, message: { chat: { id: from }, message_id: 1 } } });

  // 700 ♥ не потрачены — возврат сразу
  sent.length = 0;
  await press(btnB);
  assert.ok(sent.some(s => s.method === "refundStarPayment" && s.body.telegram_payment_charge_id === "chB"));
  assert.equal((await call(TIM, "GET", "/me")).user.hearts, 200);
  // повторное нажатие ничего не списывает
  sent.length = 0;
  await press(btnB);
  assert.ok(!sent.some(s => s.method === "refundStarPayment"));
  assert.equal((await call(TIM, "GET", "/me")).user.hearts, 200);

  // сердечки потрачены (осталось 40 < 100) — только через владельца
  await env.DB.prepare("UPDATE users SET hearts = 40 WHERE id = ?").bind(TIM.id).run();
  sent.length = 0;
  await press(btnA.callback_data);
  assert.ok(!sent.some(s => s.method === "refundStarPayment"));
  const req = sent.find(s => s.body.chat_id === "999");
  assert.ok(req, "заявка владельцу");
  // чужой не может нажать кнопку владельца
  sent.length = 0;
  const oref = req.body.reply_markup.inline_keyboard[0][0].callback_data;
  await press(oref, TIM.id);
  assert.ok(!sent.some(s => s.method === "refundStarPayment"));
  // владелец возвращает: списываем сколько есть (40), не уходим в минус
  sent.length = 0;
  await press(oref, 999);
  assert.ok(sent.some(s => s.method === "refundStarPayment" && s.body.telegram_payment_charge_id === "chA"));
  assert.equal((await call(TIM, "GET", "/me")).user.hearts, 0);
  const led = env.DB.raw.prepare("SELECT delta FROM ledger WHERE user_id = ? AND reason = 'refund' ORDER BY id").all(TIM.id).map(r => r.delta);
  assert.deepEqual(led, [-700, -40]);
});

test("60 тем: 20 общих, 20 мужских, 20 женских; пакеты отдельно не продаются", async () => {
  const { TOPICS } = await import("../src/games/know_me/index.js");
  const count = g => TOPICS.filter(t => t.group === g).length;
  assert.deepEqual([count("c"), count("m"), count("f")], [20, 20, 20]);
  for (const t of TOPICS) assert.equal(new Set(t.question.options.map(o => o.id)).size, 10, t.key);
  const { call } = setup();
  await call(TIM, "GET", "/me");
  await call(TIM, "POST", "/buy", { item: "game:know_me" });
  assert.notEqual((await call(TIM, "POST", "/buy", { item: "pack:know_me:pack3" })).ok, true);
  assert.equal((await call(TIM, "POST", "/games", { type: "know_me", pack: "pack3" })).error, "bad_pack");
  assert.deepEqual((await call(TIM, "GET", "/me")).catalog[0].packs.map(p => p.id), ["base"]);
});

test("план: первые 5 — под пол, последние 5 — общие; сначала невиданные темы, потом по кругу", async () => {
  const { TOPICS, planGame } = await import("../src/games/know_me/index.js");
  const group = new Map(TOPICS.map(t => [t.key, t.group]));
  const hist = [];
  const seenM = new Set(), seenC = new Set();
  for (let i = 0; i < 8; i++) {
    const p = planGame(`g${i}`, "m", hist.slice(0, 30));
    assert.ok(p.p.a.t.every(k => group.get(k) === "m"), "мужчине — мужские");
    assert.ok(p.p.b.t.every(k => group.get(k) === "f"), "партнёрше заранее — женские");
    assert.ok(p.c.every(k => group.get(k) === "c"));
    assert.equal(new Set([...p.p.a.t, ...p.c]).size, 10);
    // 20 мужских по 5 — первые 4 игры без повторов; 20 общих по 5 — тоже
    if (i < 4) {
      p.p.a.t.forEach(k => { assert.ok(!seenM.has(k), `мужская тема ${k} повторилась в игре ${i}`); seenM.add(k); });
      p.c.forEach(k => { assert.ok(!seenC.has(k), `общая тема ${k} повторилась в игре ${i}`); seenC.add(k); });
    }
    hist.unshift(p);
  }
  assert.equal(seenM.size, 20);
  assert.equal(seenC.size, 20);
});

test("пол: спрашивается один раз; свои 5 вопросов под пол, партнёр угадывает их же; пол партнёра уточняет его вопросы", async () => {
  const { TOPICS } = await import("../src/games/know_me/index.js");
  const { call } = setup({ gender: false });
  await call(TIM, "GET", "/me");
  await call(TIM, "POST", "/buy", { item: "game:know_me" });
  const g = await created(call, { type: "know_me", pack: "base" });
  assert.equal(g.step, "gender", "после отправки приглашения — выбор пола");
  assert.equal((await call(TIM, "POST", `/games/${g.id}/stake`, { type: "dinner" })).error, "not_your_turn");
  assert.equal((await call(TIM, "POST", "/gender", { gender: "x" })).error, "bad_gender");
  await call(TIM, "POST", "/gender", { gender: "m" });
  assert.equal((await call(TIM, "GET", "/me")).user.gender, "m");
  await call(TIM, "POST", `/games/${g.id}/stake`, { type: "dinner" });
  const groupOf = q => (TOPICS.some(t => t.question.self === q.text && t.group === "m") ? "m" : "other");
  const tSelf = await call(TIM, "GET", `/games/${g.id}`);
  assert.equal(tSelf.step, "self");
  assert.ok(tSelf.questions.slice(0, 5).every(q => ["m"].includes(groupOf(q))), "первые 5 — мужские");
  await answerAll(call, TIM, g.id, { choice: () => "a" });
  // создатель угадывает до входа партнёра: первые 5 — женские (партнёрша по умолчанию — противоположного пола)
  const tGuess = await call(TIM, "GET", `/games/${g.id}`);
  assert.equal(tGuess.step, "guess");
  const guessTitles = tGuess.questions.map(q => q.title);
  await call(TIM, "POST", `/games/${g.id}/answer`, { q: 0, value: tGuess.questions[0].options[0].id });
  // партнёр — мужчина: его вопросы меняются на мужские, догадку создателя по первым 5 сбрасываем
  await call(OLEG, "GET", "/me", null, `inv_${g.invite.code}`);
  await call(OLEG, "POST", `/invite/${g.invite.code}/accept`);
  assert.equal((await call(OLEG, "GET", `/games/${g.id}`)).step, "gender");
  await call(OLEG, "POST", "/gender", { gender: "m" });
  await call(OLEG, "POST", `/games/${g.id}/stake`, { type: "dinner" });
  const o = await call(OLEG, "GET", `/games/${g.id}`);
  assert.ok(o.questions.slice(0, 5).every(q => groupOf(q) === "m"), "у Олега тоже мужские");
  const t2 = await call(TIM, "GET", `/games/${g.id}`);
  assert.equal(t2.answers[0], undefined, "догадка по старому вопросу сброшена");
  assert.deepEqual(t2.questions.map(q => q.title), o.questions.map(q => q.title), "Тимур угадывает вопросы Олега");
  assert.deepEqual(t2.questions.slice(5).map(q => q.title), guessTitles.slice(5), "общие остались");
  // игра доходит до итога; в разборе у каждого свои вопросы
  await answerAll(call, OLEG, g.id, { choice: () => "a" });
  await answerAll(call, TIM, g.id, { choice: () => "a" });
  await answerAll(call, OLEG, g.id, { choice: () => "a" });
  const fin = await call(TIM, "GET", `/games/${g.id}`);
  assert.equal(fin.status, "finished");
  assert.equal(fin.result.score.me, 10);
  assert.equal(fin.result.details[0].text, o.questions[0].title);
  assert.equal(fin.result.details[0].textMine, tSelf.questions[0].title);
  assert.equal(fin.result.optionsMine[0].length, 4);
});

test("если фото есть хотя бы у 4 вариантов, в игре показываются только варианты с фото", async () => {
  const { pickOptions } = await import("../src/games/know_me/index.js");
  const { PACKS } = await import("../src/games/know_me/packs.js");
  for (const [qi, q] of PACKS.base.questions.entries()) {
    if (q.options.filter(o => o.img).length < 4) continue;
    for (let s = 0; s < 50; s++) assert.ok(pickOptions(q, `g${s}`, qi).every(o => o.img), q.id);
  }
});

test("новая игра: другие варианты ответов; что я отвечаю о себе, то партнёр и угадывает", async () => {
  const { planGame } = await import("../src/games/know_me/index.js");
  const { TOPICS } = await import("../src/games/know_me/index.js");
  // две игры подряд: в темах, что повторились, только новые варианты (в пуле 10, показываем 4)
  const all = p => [...p.p.a.t, ...p.c].map((k, i) => [k, [...p.p.a.o, ...p.co][i]]);
  let p1 = planGame("g1", "m", []), common = 0;
  for (let i = 2; i < 8 && !common; i++) {
    const p2 = planGame(`g${i}`, "m", [p1]);
    for (const [k, o2] of all(p2)) {
      const prev = all(p1).find(x => x[0] === k);
      if (!prev) continue;
      common++;
      const q = TOPICS.find(t => t.key === k).question;
      const pool = q.options.filter(o => o.img).length >= 4 ? q.options.filter(o => o.img).length : q.options.length;
      assert.equal(o2.filter(id => prev[1].includes(id)).length, Math.max(0, 8 - pool), k);
    }
    p1 = { ...p2 };
  }
  // через API: вопросы Тимура о себе = вопросы, которые угадывает Алина (те же варианты)
  const { call } = setup();
  const id = await startGame(call);
  const t = await call(TIM, "GET", `/games/${id}`);
  await answerAll(call, ALINA, id, { choice: () => "a" });
  const a = await call(ALINA, "GET", `/games/${id}`);
  assert.equal(a.step, "guess");
  const ids = v => v.questions.map(q => q.options.map(o => o.id));
  assert.equal(ids(t).length, 10);
  assert.deepEqual(ids(a), ids(t));
});
