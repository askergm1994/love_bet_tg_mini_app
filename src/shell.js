// Оболочка «Ставка на любовь»: пара по ссылке, ставки, части мини-игры, итог и рулетка.
// Каждый играет свою часть сразу, не дожидаясь партнёра: ставка → о себе → угадывание (когда партнёр ответил о себе).
// Каждая функция возвращает { view?, notify: [{ to, key, vars, game }] } — уведомления отправляет бот на языке получателя.
import { HEARTS, INVITE_TTL_MS, STAKES, ROULETTE } from "./config.js";
import { GAMES, gameItem, packItem } from "./games/index.js";
import { one, all, stmt, run, fail } from "./db.js";
import { owned, creditStmts } from "./hearts.js";
import { t } from "./i18n.js";

const now = () => Date.now();
const randomId = (len, alphabet = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789") => {
  const b = crypto.getRandomValues(new Uint8Array(len));
  return [...b].map(x => alphabet[x % alphabet.length]).join("");
};
// Случайное число [0, 1) из криптографического генератора.
export const secureRandom = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;

const MAX_OPEN_INVITES = 5;

async function loadGame(db, id) {
  const g = await one(db, "SELECT * FROM games WHERE id = ?", id);
  if (!g) fail("not_found", "e_game_not_found", 404);
  if (g.status === "invited" && g.expires_at <= now()) g.status = "expired";
  return g;
}
async function loadPlayers(db, gameId) {
  return all(db, `SELECT p.*, u.first_name AS name, u.age_confirmed, u.gender FROM players p JOIN users u ON u.id = p.user_id
                  WHERE p.game_id = ?`, gameId);
}
function member(g, uid) {
  if (g.creator_id !== uid && g.partner_id !== uid) fail("forbidden", "e_not_yours", 403);
}
const partnerOf = (g, uid) => (g.creator_id === uid ? g.partner_id : g.creator_id);
const stakeText = (p, lang) => !p || !p.stake_type ? null
  : p.stake_type === "money" ? `${p.stake_amount} ${t(lang, "currency")}` : t(lang, `stake_${p.stake_type}`);

export function inviteLink(env, code) {
  const bot = env.BOT_USERNAME || "bot";
  return env.APP_SHORT_NAME
    ? `https://t.me/${bot}/${env.APP_SHORT_NAME}?startapp=inv_${code}`
    : `https://t.me/${bot}?startapp=inv_${code}`;
}

// ── Создание игры и приглашение ────────────────────────────────────────────

// Выбор вариантов игры: сохранённый план (новые игры) или id игры как seed (старые).
// role — чей список вопросов: 'a' — создателя, 'b' — партнёра (у каждого свои 5 вопросов под пол + 5 общих).
const optSel = (g, role = "a") => ({ seed: g.id, plan: g.options ? JSON.parse(g.options) : null, role });
const roleOf = (g, uid) => (uid === g.creator_id ? "a" : "b");
// Чей список у этапа: «о себе» — свой, угадывание — партнёра.
const listRole = (g, uid, kind) => (kind === "self" ? roleOf(g, uid) : roleOf(g, uid) === "a" ? "b" : "a");

// Прошлые планы игрока (последние 30 игр, от новых к старым) — чтобы давать вопросы, которых он ещё не видел.
async function pastPlans(db, uid, type, exceptId = "") {
  const rows = await all(db, `SELECT g.options FROM games g JOIN players p ON p.game_id = g.id AND p.user_id = ?
                              WHERE g.game_type = ? AND g.id != ? AND g.options IS NOT NULL
                              ORDER BY g.created_at DESC LIMIT 30`, uid, type, exceptId);
  return rows.map(x => JSON.parse(x.options));
}

// Части плана под пол каждого игрока. Часть игрока перепланируется (под его пол и его историю), пока
// по ней никто не ответил; если создатель уже угадывал вопросы партнёра, а пол партнёра оказался другим,
// эти догадки сбрасываются и создатель угадывает новые 5 вопросов.
export async function ensureParts(db, g, game) {
  if (!game || !game.planPart || !g.options || !["invited", "expired", "playing"].includes(g.status)) return g;
  const plan = JSON.parse(g.options);
  if (plan.v !== 3) return g;
  const ids = { a: g.creator_id, b: g.partner_id };
  const sexes = {};
  for (const r of ["a", "b"]) if (ids[r]) { const u = await one(db, "SELECT gender FROM users WHERE id = ?", ids[r]); sexes[r] = u && u.gender; }
  const answered = async (uid, kind) => !!uid && (await one(db,
    "SELECT COUNT(*) AS n FROM answers WHERE game_id = ? AND user_id = ? AND kind = ? AND q < ?", g.id, uid, kind, game.genderQuestions || 5)).n > 0;
  let changed = false;
  const resets = [];
  for (const r of ["a", "b"]) {
    const other = r === "a" ? "b" : "a";
    const part = plan.p[r];
    // пол владельца части: свой, а у ещё не вошедшего партнёра — противоположный полу создателя
    const sex = sexes[r] || (r === "b" && !ids.b && sexes.a ? (sexes.a === "f" ? "m" : "f") : null);
    if (!sex) continue;
    const own = !!sexes[r];
    if (part.sex === sex && (part.mine || !own)) continue;
    const selfDone = await answered(ids[r], "self");
    const guessed = await answered(ids[other], "guess");
    if (selfDone) { if (own && !part.mine) { part.mine = true; changed = true; } continue; }
    if (part.sex === sex && guessed) { if (own) { part.mine = true; changed = true; } continue; }
    const history = own ? await pastPlans(db, ids[r], g.game_type, g.id) : [];
    plan.p[r] = { ...game.planPart(`${g.id}:${r}:${Date.now()}`, sex, history, plan.c), mine: own };
    if (guessed) resets.push(ids[other]);
    changed = true;
  }
  if (!changed) return g;
  const json = JSON.stringify(plan);
  const ops = [stmt(db, "UPDATE games SET options = ? WHERE id = ?", json, g.id)];
  for (const uid of resets) ops.push(
    stmt(db, "DELETE FROM answers WHERE game_id = ? AND user_id = ? AND kind = 'guess' AND q < ?", g.id, uid, game.genderQuestions || 5),
    stmt(db, "UPDATE players SET guess_done = 0 WHERE game_id = ? AND user_id = ?", g.id, uid));
  await db.batch(ops);
  return { ...g, options: json };
}

// Пол игрока: m / f. Меняется в любой момент; в начатых играх вопросы, на которые он ещё не отвечал, подстроятся.
export async function setGender(db, user, gender) {
  if (!["m", "f"].includes(gender)) fail("bad_gender", "e_bad_gender");
  await run(db, "UPDATE users SET gender = ? WHERE id = ?", gender, user.id);
}

export async function createGame(db, env, user, { type, pack = "base" }) {
  const game = GAMES[type];
  if (!game) fail("bad_game", "e_bad_game");
  if (!game.packs[pack]) fail("bad_pack", "e_bad_pack");
  const items = await owned(db, user.id);
  if (!items.includes(gameItem(type))) fail("need_game", "e_need_game");
  if (game.packs[pack].price > 0 && !items.includes(packItem(type, pack))) fail("need_pack", "e_need_pack");
  // Неотправленная партия того же набора уже есть — продолжаем её, а не плодим новые.
  const unsent = await one(db, `SELECT id FROM games WHERE creator_id = ? AND game_type = ? AND pack = ? AND status = 'invited'
                                AND partner_id IS NULL AND invite_sent = 0 AND expires_at > ? ORDER BY created_at DESC LIMIT 1`,
    user.id, type, pack, now());
  if (unsent) return { view: await view(db, env, unsent.id, user.id, user.lang), notify: [] };
  const me = await one(db, "SELECT hearts FROM users WHERE id = ?", user.id);
  if (me.hearts < HEARTS.invite) fail("no_hearts", "e_invite_hearts", 400, { n: HEARTS.invite });
  const open = await one(db, "SELECT COUNT(*) AS n FROM games WHERE creator_id = ? AND status = 'invited' AND expires_at > ?", user.id, now());
  if (open.n >= MAX_OPEN_INVITES) fail("too_many", "e_too_many");
  const id = randomId(12), code = randomId(10), t = now();
  // Варианты ответов выбираются сразу (создатель играет, не дожидаясь партнёра): сначала те, что
  // создатель ещё не видел в своих прошлых играх этого набора. Партнёр получает те же варианты.
  const past = await pastPlans(db, user.id, type);
  const u = await one(db, "SELECT gender FROM users WHERE id = ?", user.id);
  const plan = game.planGame ? JSON.stringify(game.planGame(id, u && u.gender, past)) : null;
  await db.batch([
    stmt(db, `INSERT INTO games (id, game_type, pack, creator_id, invite_code, status, created_at, expires_at, options)
              VALUES (?, ?, ?, ?, ?, 'invited', ?, ?, ?)`, id, type, pack, user.id, code, t, t + INVITE_TTL_MS, plan),
    stmt(db, "INSERT INTO players (game_id, user_id) VALUES (?, ?)", id, user.id),
  ]);
  return { view: await view(db, env, id, user.id, user.lang), notify: [] };
}

export async function inviteInfo(db, env, code, uid, lang) {
  const g = await one(db, "SELECT g.*, u.first_name AS creator_name FROM games g JOIN users u ON u.id = g.creator_id WHERE invite_code = ?", code);
  if (!g) fail("not_found", "e_invite_not_found", 404);
  let status = g.status;
  if (status === "invited" && g.expires_at <= now()) status = "expired";
  return {
    gameId: g.id, status, creatorName: g.creator_name, title: GAMES[g.game_type].info(lang).title,
    mine: g.creator_id === uid, joined: g.partner_id === uid, expiresAt: g.expires_at,
  };
}

// Партнёр принимает приглашение: тут же списываем 10 ♥ у пригласившего.
export async function accept(db, env, user, code) {
  const g = await one(db, "SELECT * FROM games WHERE invite_code = ?", code);
  if (!g) fail("not_found", "e_invite_not_found", 404);
  if (g.partner_id === user.id) return { view: await view(db, env, g.id, user.id, user.lang), notify: [] };
  if (g.creator_id === user.id) fail("own_invite", "e_own_invite");
  if (g.status !== "invited" || g.partner_id) fail("taken", "e_taken");
  const t = now();
  if (g.expires_at <= t) fail("expired", "e_expired");
  const r = await db.batch([
    stmt(db, `UPDATE games SET partner_id = ?, status = 'playing', accepted_at = ?
              WHERE id = ? AND status = 'invited' AND partner_id IS NULL AND expires_at > ?
                AND (SELECT hearts FROM users WHERE id = ?) >= ?`, user.id, t, g.id, t, g.creator_id, HEARTS.invite),
    stmt(db, "UPDATE users SET hearts = hearts - ? WHERE id = ? AND changes() = 1", HEARTS.invite, g.creator_id),
    stmt(db, "INSERT INTO ledger (user_id, delta, reason, ref, created_at) SELECT ?, ?, 'invite', ?, ? WHERE changes() = 1",
      g.creator_id, -HEARTS.invite, g.id, t),
    stmt(db, "INSERT OR IGNORE INTO players (game_id, user_id) SELECT ?, ? WHERE changes() = 1", g.id, user.id),
  ]);
  if (!r[0].meta.changes) {
    const fresh = await one(db, "SELECT status, partner_id FROM games WHERE id = ?", g.id);
    if (fresh.partner_id) fail("taken", "e_taken");
    fail("inviter_no_hearts", "e_inviter_no_hearts");
  }
  const notify = [{ to: g.creator_id, game: g.id, key: "n_accepted", vars: { name: user.first_name } }];
  // +20 ♥ тому, чьё приглашение привело нового игрока
  const u = await one(db, "SELECT referred_by, referral_paid FROM users WHERE id = ?", user.id);
  if (u.referred_by === g.creator_id && !u.referral_paid) {
    const rr = await db.batch([
      stmt(db, "UPDATE users SET referral_paid = 1 WHERE id = ? AND referral_paid = 0", user.id),
      stmt(db, "UPDATE users SET hearts = hearts + ? WHERE id = ? AND changes() = 1", HEARTS.referral, g.creator_id),
      stmt(db, "INSERT INTO ledger (user_id, delta, reason, ref, created_at) SELECT ?, ?, 'referral', ?, ? WHERE changes() = 1",
        g.creator_id, HEARTS.referral, String(user.id), t),
    ]);
    if (rr[0].meta.changes) notify.push({ to: g.creator_id, key: "n_referral", vars: { n: HEARTS.referral } });
  }
  return { view: await view(db, env, g.id, user.id, user.lang), notify };
}

export async function cancel(db, env, user, gameId) {
  const g = await loadGame(db, gameId);
  if (g.creator_id !== user.id) fail("forbidden", "e_cancel_creator", 403);
  if (g.status !== "invited") fail("bad_state", "e_cancel_late");
  await run(db, "UPDATE games SET status = 'cancelled' WHERE id = ? AND status = 'invited'", g.id);
  return { view: await view(db, env, g.id, user.id, user.lang), notify: [] };
}

// Ссылка сгорела (или её надо отправить заново): новая ссылка ещё на 48 ч, ответы создателя сохраняются.
export async function renewInvite(db, env, user, gameId) {
  const g = await loadGame(db, gameId);
  if (g.creator_id !== user.id) fail("forbidden", "e_cancel_creator", 403);
  if (g.partner_id || !["invited", "expired"].includes(g.status)) fail("bad_state", "e_renew_late");
  const code = randomId(10), t = now();
  await run(db, "UPDATE games SET invite_code = ?, expires_at = ? WHERE id = ? AND partner_id IS NULL", code, t + INVITE_TTL_MS, g.id);
  return { view: await view(db, env, g.id, user.id, user.lang), notify: [] };
}

// Создатель отправил приглашение (или скопировал ссылку) — партия начата.
export async function inviteSent(db, env, user, gameId) {
  const g = await loadGame(db, gameId);
  if (g.creator_id !== user.id) fail("forbidden", "e_cancel_creator", 403);
  await run(db, "UPDATE games SET invite_sent = 1 WHERE id = ?", g.id);
  return { view: await view(db, env, g.id, user.id, user.lang), notify: [] };
}

// ── Шаги игрока ───────────────────────────────────────────────────────────

// Что игроку делать сейчас. me/partner — строки players (partner = null, пока партнёр не принял).
//   send    — (только создатель) отправить приглашение: без этого партия не начата;
//   stake   — выбрать ставку;
//   self    — ответить о себе;
//   guess   — угадывать ответы партнёра (если партнёр уже ответил о себе, каждая догадка проверяется сразу,
//             иначе — что угадал, видно в итоге);
//   invite  — свою часть сделал, ждём, когда партнёр примет приглашение;
//   wait    — ждём партнёра (waitFor: stake / self / guess).
// Подтверждать ставки не нужно (решение Гасана): выбрал ставку — сразу играешь.
export function nextStep(me, partner, needInvite = false, needGender = false) {
  if (needInvite && !partner) return { step: "send" };
  if (needGender && !me.gender) return { step: "gender" }; // пол — один раз, для мужских/женских вопросов
  if (!me.stake_type) return { step: "stake" };
  if (!me.self_done) return { step: "self" };
  if (!me.guess_done) return { step: "guess" }; // угадывать можно сразу, не дожидаясь ответов партнёра
  if (!partner) return { step: "invite" };
  if (!partner.stake_type) return { step: "wait", waitFor: "stake" };
  if (!partner.self_done) return { step: "wait", waitFor: "self" };
  return { step: "wait", waitFor: "guess" };
}
const isMyTurn = step => ["send", "gender", "stake", "self", "guess"].includes(step);
// Создателю нужно сначала отправить приглашение.
const needInvite = (g, uid) => g.creator_id === uid && !g.partner_id && !g.invite_sent;

// Игра, в которой игрок может действовать: своя, не завершена и не отменена (сгоревшая ссылка не мешает играть свою часть).
async function activeGame(db, user, gameId) {
  const g0 = await loadGame(db, gameId);
  member(g0, user.id);
  if (!["invited", "expired", "playing"].includes(g0.status)) fail("bad_state", "e_not_time");
  const g = await ensureParts(db, g0, GAMES[g0.game_type]);
  const players = await loadPlayers(db, g.id);
  const me = players.find(p => p.user_id === user.id);
  const partner = players.find(p => p.user_id !== user.id) || null;
  return { g, game: GAMES[g.game_type], players, me, partner, ...nextStep(me, partner, needInvite(g, user.id), !!GAMES[g.game_type].gendered) };
}

export async function ageConfirm(db, user) {
  await run(db, "UPDATE users SET age_confirmed = 1 WHERE id = ?", user.id);
}

// Ставка делается один раз, одним нажатием, и сразу ведёт к вопросам.
export async function setStake(db, env, user, gameId, type, amount) {
  const { g, me, step } = await activeGame(db, user, gameId);
  if (step === "send") fail("not_your_turn", "e_invite_first");
  if (step === "gender") fail("not_your_turn", "e_gender_first");
  if (me.stake_type) fail("bad_state", "e_stake_locked");
  const s = STAKES[type];
  if (!s) fail("bad_stake", "e_bad_stake");
  let amt = null;
  if (type === "money") {
    amt = Number(amount);
    if (!s.amounts.includes(amt)) fail("bad_amount", "e_bad_amount", 400, { list: s.amounts.join(" / ") });
  }
  if (s.adult) {
    const u = await one(db, "SELECT age_confirmed FROM users WHERE id = ?", user.id);
    if (!u.age_confirmed) fail("need_age", "e_need_age");
  }
  await run(db, "UPDATE players SET stake_type = ?, stake_amount = ? WHERE game_id = ? AND user_id = ? AND stake_type IS NULL", type, amt, g.id, user.id);
  return { view: await view(db, env, g.id, user.id, user.lang), notify: [] };
}

// ── Ответы ────────────────────────────────────────────────────────────────

async function myPhase(db, user, gameId) {
  const a = await activeGame(db, user, gameId);
  if (a.step !== "self" && a.step !== "guess") fail("not_your_turn", a.step === "stake" ? "e_stakes_first" : a.step === "send" ? "e_invite_first"
    : a.step === "gender" ? "e_gender_first" : "e_not_your_turn");
  return { ...a, kind: a.step };
}

export async function answer(db, env, user, gameId, q, value) {
  const { g, game, kind } = await myPhase(db, user, gameId);
  const v = game.validate(g.pack, Number(q), value, optSel(g, listRole(g, user.id, kind)));
  if (v == null) fail("bad_answer", "e_bad_answer");
  // Угадывание: сразу говорим, угадал ли игрок, поэтому такую догадку потом менять нельзя.
  const check = kind === "guess" ? await guessCheck(db, g, game, user.id, Number(q), v) : null;
  if (check) {
    const old = await one(db, "SELECT value FROM answers WHERE game_id = ? AND user_id = ? AND kind = 'guess' AND q = ?", g.id, user.id, Number(q));
    if (old && old.value !== v) fail("locked", "e_guess_locked");
  }
  await run(db, `INSERT INTO answers (game_id, user_id, kind, q, value) VALUES (?, ?, ?, ?, ?)
                 ON CONFLICT (game_id, user_id, kind, q) DO UPDATE SET value = excluded.value`, g.id, user.id, kind, Number(q), v);
  return { view: check ? { ok: true, ...check } : { ok: true }, notify: [] };
}

// { hit, right } для догадки или null, если вопрос так не проверяется (например, «угадай число»).
async function guessCheck(db, g, game, uid, q, value) {
  if (!game.isHit || !g.partner_id) return null;
  // Сразу проверяем, только если партнёр уже закончил ответы о себе.
  const done = await one(db, "SELECT self_done FROM players WHERE game_id = ? AND user_id = ?", g.id, g.partner_id === uid ? g.creator_id : g.partner_id);
  if (!done || !done.self_done) return null;
  const self = await one(db, "SELECT value FROM answers WHERE game_id = ? AND user_id = ? AND kind = 'self' AND q = ?", g.id, partnerOf(g, uid), q);
  const hit = game.isHit(g.pack, q, value, self ? self.value : null);
  if (hit == null) return null;
  return hit ? { hit: true } : { hit: false, right: self ? self.value : null };
}

// Закончить свою часть («о себе» или угадывание).
export async function finishStage(db, env, user, gameId, rnd = secureRandom) {
  const { g, game, partner, kind } = await myPhase(db, user, gameId);
  const n = await one(db, "SELECT COUNT(*) AS n FROM answers WHERE game_id = ? AND user_id = ? AND kind = ?", g.id, user.id, kind);
  if (n.n < game.questionCount(g.pack)) fail("incomplete", "e_incomplete");
  const col = kind === "self" ? "self_done" : "guess_done";
  const r = await run(db, `UPDATE players SET ${col} = 1 WHERE game_id = ? AND user_id = ? AND ${col} = 0`, g.id, user.id);
  if (!r.meta.changes) fail("bad_state", "e_stage_done");
  const notify = [];
  const fin = await tryFinish(db, g, game, rnd);
  if (fin) notify.push(...fin);
  return { view: await view(db, env, g.id, user.id, user.lang), notify };
}

// Итог, когда оба выбрали ставки и прошли обе части. Возвращает уведомления или null.
async function tryFinish(db, g, game, rnd) {
  const ps = await loadPlayers(db, g.id);
  if (ps.length < 2 || !ps.every(p => p.stake_type && p.self_done && p.guess_done)) return null;
  const result = await computeResult(db, g, game, rnd);
  const r = await run(db, "UPDATE games SET status = 'finished', result = ?, finished_at = ? WHERE id = ? AND status = 'playing'",
    JSON.stringify(result), now(), g.id);
  if (!r.meta.changes) return null;
  // Имя победителя в уведомлении не называем, чтобы не испортить момент.
  const key = result.outcome === "score" ? "n_result_score" : "n_result_draw";
  return [g.creator_id, g.partner_id].map(to => ({ to, game: g.id, key }));
}

// Итог считает только сервер и только один раз. Рулетка — тоже здесь; телефоны лишь проигрывают анимацию.
export async function computeResult(db, g, game, rnd = secureRandom) {
  const rows = await all(db, "SELECT user_id, kind, q, value FROM answers WHERE game_id = ?", g.id);
  const pick = uid => {
    const o = { self: {}, guess: {} };
    for (const r of rows) if (r.user_id === uid) o[r.kind][r.q] = r.value;
    return o;
  };
  const aId = g.creator_id, bId = g.partner_id; // в рулетке: «first» — создатель игры, «second» — партнёр
  const a = pick(aId), b = pick(bId);
  const { scoreA, scoreB, details } = game.score(g.pack, a, b, optSel(g));
  const res = { a: aId, b: bId, scoreA, scoreB, details, outcome: "score", winner: null };
  if (scoreA !== scoreB) { res.winner = scoreA > scoreB ? aId : bId; return res; }
  // Равный счёт → рулетка 45/45/10.
  const u = rnd();
  let acc = 0, landed = ROULETTE[ROULETTE.length - 1].key;
  for (const s of ROULETTE) { acc += s.share; if (u < acc) { landed = s.key; break; } }
  // Угол стрелки на колесе (0–360°): сектора идут подряд в порядке ROULETTE, так анимация совпадает с исходом.
  res.roulette = { sectors: ROULETTE, landed, angle: Math.round(u * 360 * 100) / 100 };
  if (landed !== "draw") { res.outcome = "roulette"; res.winner = landed === "first" ? aId : bId; return res; }
  res.outcome = "love"; // «Ничья» на рулетке → «Победила любовь»: каждый выполняет свою ставку для партнёра
  return res;
}

export async function markSeen(db, env, user, gameId) {
  const g = await loadGame(db, gameId);
  member(g, user.id);
  await run(db, "UPDATE players SET seen_result = 1 WHERE game_id = ? AND user_id = ?", g.id, user.id);
  return { ok: true, notify: [] };
}

// Победитель отмечает, что приз получен.
export async function prizeDone(db, env, user, gameId) {
  const g = await loadGame(db, gameId);
  member(g, user.id);
  if (g.status !== "finished") fail("bad_state", "e_not_finished");
  const res = JSON.parse(g.result);
  if (res.winner && res.winner !== user.id) fail("forbidden", "e_prize_winner", 403);
  await run(db, "UPDATE games SET prize_done = 1 WHERE id = ?", g.id);
  return { view: await view(db, env, g.id, user.id, user.lang), notify: [] };
}

// ── Что видит игрок ────────────────────────────────────────────────────────

export async function view(db, env, gameId, uid, lang) {
  const g0 = await loadGame(db, gameId);
  member(g0, uid);
  const game = GAMES[g0.game_type];
  const g = await ensureParts(db, g0, game);
  const players = await loadPlayers(db, g.id);
  const me = players.find(p => p.user_id === uid);
  const pid = partnerOf(g, uid);
  const partner = players.find(p => p.user_id === pid) || null;
  const v = {
    id: g.id, type: g.game_type, title: game.info(lang).title, pack: g.pack, packTitle: game.packTitle(g.pack, lang),
    status: g.status, isCreator: g.creator_id === uid,
    me: { id: uid, name: me.name },
    partner: partner ? { id: partner.user_id, name: partner.name } : null,
    expiresAt: g.expires_at,
    invite: !g.partner_id && g.creator_id === uid && g.status === "invited" ? { code: g.invite_code, link: inviteLink(env, g.invite_code) } : null,
    canRenew: !g.partner_id && g.creator_id === uid && ["invited", "expired"].includes(g.status),
  };
  if (g.status === "cancelled") return v;
  const both = !!(me.stake_type && partner && partner.stake_type);
  v.stakes = {
    me: me.stake_type ? { type: me.stake_type, amount: me.stake_amount, text: stakeText(me, lang) } : null,
    // ставка партнёра скрыта, пока оба не выбрали
    partner: !partner || !partner.stake_type ? null : both ? { type: partner.stake_type, amount: partner.stake_amount, text: stakeText(partner, lang) } : { hidden: true },
  };
  v.ageConfirmed = !!me.age_confirmed;
  // Прогресс обоих: что уже сделано (сами ответы партнёра до конца игры не показываем).
  const prog = p => p ? { stake: !!p.stake_type, self: !!p.self_done, guess: !!p.guess_done } : null;
  v.progress = { me: prog(me), partner: prog(partner) };
  if (g.status !== "finished") {
    const ns = nextStep(me, partner, needInvite(g, uid), !!game.gendered);
    v.step = ns.step;
    if (ns.waitFor) v.waitFor = ns.waitFor;
    if (ns.step === "self" || ns.step === "guess") {
      v.stage = { kind: ns.step }; // для экрана мини-игры
      v.questions = game.questions(g.pack, ns.step, partner && partner.name, optSel(g, listRole(g, uid, ns.step)), lang);
      const mine = await all(db, "SELECT q, value FROM answers WHERE game_id = ? AND user_id = ? AND kind = ?", g.id, uid, ns.step);
      v.answers = Object.fromEntries(mine.map(r => [r.q, r.value]));
      // Для угадывания — какие догадки уже проверены: счётчик «угадал / не угадал» и блокировка ответа.
      // Догадки проверяются сразу, только если партнёр уже ответил о себе.
      v.liveCheck = ns.step === "guess" && !!game.isHit && !!(partner && partner.self_done);
      if (v.liveCheck) {
        const self = await all(db, "SELECT q, value FROM answers WHERE game_id = ? AND user_id = ? AND kind = 'self'", g.id, pid);
        const right = Object.fromEntries(self.map(r => [r.q, r.value]));
        v.checks = {};
        for (const r of mine) {
          const hit = game.isHit(g.pack, r.q, r.value, right[r.q] ?? null);
          if (hit != null) v.checks[r.q] = hit ? { hit: true } : { hit: false, right: right[r.q] ?? null };
        }
      }
    }
  }
  if (g.status === "finished") {
    const r = JSON.parse(g.result);
    const mineIsA = r.a === uid;
    const names = { [uid]: me.name, [pid]: partner.name };
    v.result = {
      outcome: r.outcome,
      winner: r.winner == null ? null : r.winner === uid ? "me" : "partner",
      score: { me: mineIsA ? r.scoreA : r.scoreB, partner: mineIsA ? r.scoreB : r.scoreA },
      total: r.details.length,
      // разбор: моя догадка против ответа партнёра и наоборот
      // text/options — вопросы партнёра (их угадывал я), textMine/optionsMine — мои (их угадывал партнёр).
      details: r.details.map((d, i) => ({
        text: game.questionTitle(g.pack, d.q ?? i, lang, optSel(g, mineIsA ? "b" : "a")) || d.text || (mineIsA ? d.textB : d.textA),
        textMine: game.questionTitle(g.pack, d.q ?? i, lang, optSel(g, mineIsA ? "a" : "b")) || d.text || (mineIsA ? d.textA : d.textB),
        myGuess: mineIsA ? d.aGuess : d.bGuess, partnerSelf: mineIsA ? d.bSelf : d.aSelf, myHit: mineIsA ? d.aHit : d.bHit,
        partnerGuess: mineIsA ? d.bGuess : d.aGuess, mySelf: mineIsA ? d.aSelf : d.bSelf, partnerHit: mineIsA ? d.bHit : d.aHit,
      })),
      options: game.options(g.pack, optSel(g, mineIsA ? "b" : "a"), lang),
      optionsMine: game.options(g.pack, optSel(g, mineIsA ? "a" : "b"), lang),
      roulette: r.roulette ? {
        angle: r.roulette.angle, landed: r.roulette.landed,
        sectors: r.roulette.sectors.map(s => ({ share: s.share, key: s.key,
          label: s.key === "draw" ? t(lang, "draw") : names[s.key === "first" ? r.a : r.b],
          who: s.key === "draw" ? null : (s.key === "first" ? r.a : r.b) === uid ? "me" : "partner" })),
      } : null,
      tiebreak: r.tiebreak ? {
        text: r.tiebreak.text, // только у старых игр, где был вопрос «угадай число»
        myGuess: mineIsA ? r.tiebreak.aGuess : r.tiebreak.bGuess, partnerSelf: mineIsA ? r.tiebreak.bSelf : r.tiebreak.aSelf,
        partnerGuess: mineIsA ? r.tiebreak.bGuess : r.tiebreak.aGuess, mySelf: mineIsA ? r.tiebreak.aSelf : r.tiebreak.bSelf,
        myDist: mineIsA ? r.tiebreak.aDist : r.tiebreak.bDist, partnerDist: mineIsA ? r.tiebreak.bDist : r.tiebreak.aDist,
      } : null,
      seen: !!me.seen_result, prizeDone: !!g.prize_done,
    };
  }
  return v;
}

export async function listGames(db, uid, lang) {
  const rows = await all(db, `SELECT g.id, g.game_type, g.status, g.creator_id, g.partner_id, g.expires_at, g.created_at, g.invite_sent,
                                     u.first_name AS partner_name
                              FROM games g LEFT JOIN users u ON u.id = CASE WHEN g.creator_id = ? THEN g.partner_id ELSE g.creator_id END
                              WHERE (g.creator_id = ? OR g.partner_id = ?) AND g.status <> 'cancelled'
                              ORDER BY g.created_at DESC LIMIT 20`, uid, uid, uid);
  if (!rows.length) return [];
  const ps = await all(db, `SELECT * FROM players WHERE game_id IN (${rows.map(() => "?").join(",")})`, ...rows.map(r => r.id));
  const t = now();
  return rows.map(g => {
    const status = g.status === "invited" && g.expires_at <= t ? "expired" : g.status;
    const me = ps.find(p => p.game_id === g.id && p.user_id === uid);
    const partner = ps.find(p => p.game_id === g.id && p.user_id !== uid) || null;
    const step = status === "finished" ? null : nextStep(me, partner, needInvite(g, uid)).step;
    return { id: g.id, title: GAMES[g.game_type].info(lang).title, status, step, partnerName: g.partner_name, myTurn: !!step && isMyTurn(step),
             newResult: status === "finished" && !me.seen_result, createdAt: g.created_at };
  });
}
