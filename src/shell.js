// Оболочка «Ставка на любовь»: пара по ссылке, кто первый, ставки, этапы мини-игры, итог и рулетка.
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
  return all(db, `SELECT p.*, u.first_name AS name, u.age_confirmed FROM players p JOIN users u ON u.id = p.user_id
                  WHERE p.game_id = ?`, gameId);
}
function member(g, uid) {
  if (g.creator_id !== uid && g.partner_id !== uid) fail("forbidden", "e_not_yours", 403);
}
const partnerOf = (g, uid) => (g.creator_id === uid ? g.partner_id : g.creator_id);
const secondOf = g => (g.first_id === g.creator_id ? g.partner_id : g.creator_id);
const stageOwner = (g, st) => (st.player === "first" ? g.first_id : secondOf(g));
const stakeText = (p, lang) => !p || !p.stake_type ? null
  : p.stake_type === "money" ? `${p.stake_amount} ${t(lang, "currency")}` : t(lang, `stake_${p.stake_type}`);

export function inviteLink(env, code) {
  const bot = env.BOT_USERNAME || "bot";
  return env.APP_SHORT_NAME
    ? `https://t.me/${bot}/${env.APP_SHORT_NAME}?startapp=inv_${code}`
    : `https://t.me/${bot}?startapp=inv_${code}`;
}

// ── Создание игры и приглашение ────────────────────────────────────────────

export async function createGame(db, env, user, { type, pack = "base" }) {
  const game = GAMES[type];
  if (!game) fail("bad_game", "e_bad_game");
  if (!game.packs[pack]) fail("bad_pack", "e_bad_pack");
  const items = await owned(db, user.id);
  if (!items.includes(gameItem(type))) fail("need_game", "e_need_game");
  if (game.packs[pack].price > 0 && !items.includes(packItem(type, pack))) fail("need_pack", "e_need_pack");
  const me = await one(db, "SELECT hearts FROM users WHERE id = ?", user.id);
  if (me.hearts < HEARTS.invite) fail("no_hearts", "e_invite_hearts", 400, { n: HEARTS.invite });
  const open = await one(db, "SELECT COUNT(*) AS n FROM games WHERE creator_id = ? AND status = 'invited' AND expires_at > ?", user.id, now());
  if (open.n >= MAX_OPEN_INVITES) fail("too_many", "e_too_many");
  const id = randomId(12), code = randomId(10), t = now();
  await db.batch([
    stmt(db, `INSERT INTO games (id, game_type, pack, creator_id, invite_code, status, created_at, expires_at)
              VALUES (?, ?, ?, ?, ?, 'invited', ?, ?)`, id, type, pack, user.id, code, t, t + INVITE_TTL_MS),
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
    stmt(db, `UPDATE games SET partner_id = ?, status = 'setup', accepted_at = ?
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

// ── Подготовка: кто первый и ставки ────────────────────────────────────────

async function setupGame(db, user, gameId) {
  const g = await loadGame(db, gameId);
  member(g, user.id);
  if (g.status !== "setup") fail("bad_state", "e_setup_only");
  return g;
}
const resetConfirm = (db, gameId) => stmt(db, "UPDATE players SET confirmed = 0 WHERE game_id = ?", gameId);

export async function chooseFirst(db, env, user, gameId, choice, rnd = secureRandom) {
  const g = await setupGame(db, user, gameId);
  const partner = partnerOf(g, user.id);
  const first = choice === "me" ? user.id : choice === "partner" ? partner
    : choice === "random" ? (rnd() < 0.5 ? user.id : partner) : fail("bad_choice", "e_bad_choice");
  await db.batch([stmt(db, "UPDATE games SET first_id = ? WHERE id = ?", first, g.id), resetConfirm(db, g.id)]);
  const key = `n_first_${choice === "random" ? "lot" : "chose"}_${first === partner ? "you" : "other"}`;
  return {
    view: await view(db, env, g.id, user.id, user.lang),
    notify: [{ to: partner, game: g.id, key, vars: { name: user.first_name, first: user.first_name } }],
  };
}

export async function ageConfirm(db, user) {
  await run(db, "UPDATE users SET age_confirmed = 1 WHERE id = ?", user.id);
}

export async function setStake(db, env, user, gameId, type, amount) {
  const g = await setupGame(db, user, gameId);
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
  await db.batch([
    stmt(db, "UPDATE players SET stake_type = ?, stake_amount = ? WHERE game_id = ? AND user_id = ?", type, amt, g.id, user.id),
    resetConfirm(db, g.id),
  ]);
  return { view: await view(db, env, g.id, user.id, user.lang), notify: [] };
}

// Любой из пары может отказаться от ставки «Особое желание 18+» партнёра до старта.
export async function veto(db, env, user, gameId) {
  const g = await setupGame(db, user, gameId);
  const partner = partnerOf(g, user.id);
  const p = await one(db, "SELECT stake_type FROM players WHERE game_id = ? AND user_id = ?", g.id, partner);
  if (!p || p.stake_type !== "wish18") fail("bad_state", "e_veto_only");
  await db.batch([
    stmt(db, "UPDATE players SET stake_type = NULL, stake_amount = NULL WHERE game_id = ? AND user_id = ?", g.id, partner),
    resetConfirm(db, g.id),
  ]);
  return {
    view: await view(db, env, g.id, user.id, user.lang),
    notify: [{ to: partner, game: g.id, key: "n_veto", vars: { name: user.first_name } }],
  };
}

export async function confirm(db, env, user, gameId) {
  const g = await setupGame(db, user, gameId);
  const players = await loadPlayers(db, g.id);
  if (!g.first_id) fail("need_first", "e_need_first");
  if (players.length < 2 || players.some(p => !p.stake_type)) fail("need_stakes", "e_need_stakes");
  const me = players.find(p => p.user_id === user.id);
  if (players.some(p => STAKES[p.stake_type].adult) && !me.age_confirmed) fail("need_age", "e_need_age_game");
  await run(db, "UPDATE players SET confirmed = 1 WHERE game_id = ? AND user_id = ?", g.id, user.id);
  // Старт, когда согласились оба.
  const r = await run(db, `UPDATE games SET status = 'playing', stage = 0 WHERE id = ? AND status = 'setup'
                           AND (SELECT COUNT(*) FROM players WHERE game_id = ? AND confirmed = 1 AND stake_type IS NOT NULL) = 2`, g.id, g.id);
  const notify = [];
  const partner = partnerOf(g, user.id);
  if (r.meta.changes) {
    const firstName = players.find(p => p.user_id === g.first_id).name;
    for (const p of players) notify.push({ to: p.user_id, game: g.id,
      ...(p.user_id === g.first_id ? { key: "n_started_you" } : { key: "n_started_wait", vars: { name: firstName } }) });
    notify.splice(notify.findIndex(n => n.to === user.id), 1); // себе не пишем, экран обновится сам
  } else {
    notify.push({ to: partner, game: g.id, key: "n_agreed", vars: { name: user.first_name } });
  }
  return { view: await view(db, env, g.id, user.id, user.lang), notify };
}

// ── Этапы мини-игры ────────────────────────────────────────────────────────

async function myStage(db, user, gameId) {
  const g = await loadGame(db, gameId);
  member(g, user.id);
  if (g.status !== "playing") fail("bad_state", "e_not_time");
  const game = GAMES[g.game_type];
  const st = game.stages()[g.stage];
  if (stageOwner(g, st) !== user.id) fail("not_your_turn", "e_not_your_turn");
  return { g, game, st };
}

export async function answer(db, env, user, gameId, q, value) {
  const { g, game, st } = await myStage(db, user, gameId);
  const v = game.validate(g.pack, Number(q), value, g.id);
  if (v == null) fail("bad_answer", "e_bad_answer");
  // Угадывание: сразу говорим, угадал ли игрок, поэтому такую догадку потом менять нельзя.
  const check = st.kind === "guess" ? await guessCheck(db, g, game, user.id, Number(q), v) : null;
  if (check) {
    const old = await one(db, "SELECT value FROM answers WHERE game_id = ? AND user_id = ? AND kind = 'guess' AND q = ?", g.id, user.id, Number(q));
    if (old && old.value !== v) fail("locked", "e_guess_locked");
  }
  await run(db, `INSERT INTO answers (game_id, user_id, kind, q, value) VALUES (?, ?, ?, ?, ?)
                 ON CONFLICT (game_id, user_id, kind, q) DO UPDATE SET value = excluded.value`, g.id, user.id, st.kind, Number(q), v);
  return { view: check ? { ok: true, ...check } : { ok: true }, notify: [] };
}

// { hit, right } для догадки или null, если вопрос так не проверяется (например, «угадай число»).
async function guessCheck(db, g, game, uid, q, value) {
  if (!game.isHit) return null;
  const self = await one(db, "SELECT value FROM answers WHERE game_id = ? AND user_id = ? AND kind = 'self' AND q = ?", g.id, partnerOf(g, uid), q);
  const hit = game.isHit(g.pack, q, value, self ? self.value : null);
  if (hit == null) return null;
  return hit ? { hit: true } : { hit: false, right: self ? self.value : null };
}

export async function finishStage(db, env, user, gameId, rnd = secureRandom) {
  const { g, game, st } = await myStage(db, user, gameId);
  const n = await one(db, "SELECT COUNT(*) AS n FROM answers WHERE game_id = ? AND user_id = ? AND kind = ?", g.id, user.id, st.kind);
  if (n.n < game.questionCount(g.pack)) fail("incomplete", "e_incomplete");
  const stages = game.stages();
  const last = g.stage === stages.length - 1;
  if (!last) {
    const r = await run(db, "UPDATE games SET stage = stage + 1 WHERE id = ? AND stage = ? AND status = 'playing'", g.id, g.stage);
    if (!r.meta.changes) fail("bad_state", "e_stage_done");
    const next = stages[g.stage + 1];
    const to = stageOwner(g, next);
    return { view: await view(db, env, g.id, user.id, user.lang), notify: [{ to, game: g.id, key: next.kind === "self" ? "n_turn_self" : "n_turn_guess" }] };
  }
  const result = await computeResult(db, g, game, rnd);
  const r = await run(db, "UPDATE games SET status = 'finished', result = ?, finished_at = ? WHERE id = ? AND status = 'playing' AND stage = ?",
    JSON.stringify(result), now(), g.id, g.stage);
  if (!r.meta.changes) fail("bad_state", "e_game_done");
  // Имя победителя в уведомлении не называем, чтобы не испортить момент.
  const key = result.outcome === "score" ? "n_result_score" : "n_result_draw";
  return { view: await view(db, env, g.id, user.id, user.lang), notify: [g.creator_id, g.partner_id].map(to => ({ to, game: g.id, key })) };
}

// Итог считает только сервер и только один раз. Рулетка — тоже здесь; телефоны лишь проигрывают анимацию.
export async function computeResult(db, g, game, rnd = secureRandom) {
  const rows = await all(db, "SELECT user_id, kind, q, value FROM answers WHERE game_id = ?", g.id);
  const pick = uid => {
    const o = { self: {}, guess: {} };
    for (const r of rows) if (r.user_id === uid) o[r.kind][r.q] = r.value;
    return o;
  };
  const aId = g.first_id, bId = secondOf(g);
  const a = pick(aId), b = pick(bId);
  const { scoreA, scoreB, details } = game.score(g.pack, a, b);
  const res = { a: aId, b: bId, scoreA, scoreB, details, outcome: "score", winner: null };
  if (scoreA !== scoreB) { res.winner = scoreA > scoreB ? aId : bId; return res; }
  // Равный счёт → рулетка 45/45/10.
  const u = rnd();
  let acc = 0, landed = ROULETTE[ROULETTE.length - 1].key;
  for (const s of ROULETTE) { acc += s.share; if (u < acc) { landed = s.key; break; } }
  // Угол стрелки на колесе (0–360°): сектора идут подряд в порядке ROULETTE, так анимация совпадает с исходом.
  res.roulette = { sectors: ROULETTE, landed, angle: Math.round(u * 360 * 100) / 100 };
  if (landed !== "draw") { res.outcome = "roulette"; res.winner = landed === "first" ? aId : bId; return res; }
  const tb = game.tiebreak(g.pack, a, b);
  res.tiebreak = tb;
  if (tb.winner) { res.outcome = "tiebreak"; res.winner = tb.winner === "a" ? aId : bId; }
  else res.outcome = "love"; // «Победила любовь»: каждый выполняет свою ставку для партнёра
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
  const g = await loadGame(db, gameId);
  member(g, uid);
  const game = GAMES[g.game_type];
  const players = await loadPlayers(db, g.id);
  const me = players.find(p => p.user_id === uid);
  const pid = partnerOf(g, uid);
  const partner = players.find(p => p.user_id === pid) || null;
  const stages = game.stages();
  const v = {
    id: g.id, type: g.game_type, title: game.info(lang).title, pack: g.pack, packTitle: game.packTitle(g.pack, lang),
    status: g.status, isCreator: g.creator_id === uid,
    me: { id: uid, name: me.name },
    partner: partner ? { id: partner.user_id, name: partner.name } : null,
    expiresAt: g.expires_at,
    invite: g.status === "invited" && g.creator_id === uid ? { code: g.invite_code, link: inviteLink(env, g.invite_code) } : null,
    first: g.first_id == null ? null : g.first_id === uid ? "me" : "partner",
  };
  if (g.status === "setup" || g.status === "playing" || g.status === "finished") {
    const both = !!(me.stake_type && partner && partner.stake_type);
    v.stakes = {
      me: me.stake_type ? { type: me.stake_type, amount: me.stake_amount, text: stakeText(me, lang) } : null,
      // ставка партнёра скрыта, пока оба не выбрали
      partner: !partner || !partner.stake_type ? null : both ? { type: partner.stake_type, amount: partner.stake_amount, text: stakeText(partner, lang) } : { hidden: true },
    };
    v.confirmed = { me: !!me.confirmed, partner: !!(partner && partner.confirmed) };
    v.ageConfirmed = !!me.age_confirmed;
  }
  if (g.status === "playing") {
    const st = stages[g.stage];
    const owner = stageOwner(g, st);
    v.stage = { index: g.stage, total: stages.length, kind: st.kind, turn: owner === uid ? "me" : "partner" };
    v.stages = stages.map((s, i) => ({ kind: s.kind, who: stageOwner(g, s) === uid ? "me" : "partner", done: i < g.stage }));
    if (owner === uid) {
      v.questions = game.questions(g.pack, st.kind, partner && partner.name, g.id, lang);
      const mine = await all(db, "SELECT q, value FROM answers WHERE game_id = ? AND user_id = ? AND kind = ?", g.id, uid, st.kind);
      v.answers = Object.fromEntries(mine.map(r => [r.q, r.value]));
      // Для угадывания — какие догадки уже проверены: счётчик «угадал / не угадал» и блокировка ответа.
      if (st.kind === "guess" && game.isHit) {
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
      details: r.details.map((d, i) => ({
        text: game.questionTitle(g.pack, d.q ?? i, lang) || d.text,
        myGuess: mineIsA ? d.aGuess : d.bGuess, partnerSelf: mineIsA ? d.bSelf : d.aSelf, myHit: mineIsA ? d.aHit : d.bHit,
        partnerGuess: mineIsA ? d.bGuess : d.aGuess, mySelf: mineIsA ? d.aSelf : d.bSelf, partnerHit: mineIsA ? d.bHit : d.aHit,
      })),
      options: game.options(g.pack, g.id, lang),
      roulette: r.roulette ? {
        angle: r.roulette.angle, landed: r.roulette.landed,
        sectors: r.roulette.sectors.map(s => ({ share: s.share, key: s.key,
          label: s.key === "draw" ? t(lang, "draw") : names[s.key === "first" ? r.a : r.b],
          who: s.key === "draw" ? null : (s.key === "first" ? r.a : r.b) === uid ? "me" : "partner" })),
      } : null,
      tiebreak: r.tiebreak ? {
        text: game.numberText(g.pack, lang) || r.tiebreak.text,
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
  const rows = await all(db, `SELECT g.id, g.game_type, g.status, g.stage, g.first_id, g.creator_id, g.partner_id, g.expires_at, g.created_at,
                                     u.first_name AS partner_name, p.seen_result
                              FROM games g LEFT JOIN users u ON u.id = CASE WHEN g.creator_id = ? THEN g.partner_id ELSE g.creator_id END
                              JOIN players p ON p.game_id = g.id AND p.user_id = ?
                              WHERE (g.creator_id = ? OR g.partner_id = ?) AND g.status <> 'cancelled'
                              ORDER BY g.created_at DESC LIMIT 20`, uid, uid, uid, uid);
  const t = now();
  return rows.map(g => {
    let status = g.status === "invited" && g.expires_at <= t ? "expired" : g.status;
    let myTurn = false;
    if (status === "playing") {
      const st = GAMES[g.game_type].stages()[g.stage];
      myTurn = stageOwner(g, st) === uid;
    }
    return { id: g.id, title: GAMES[g.game_type].info(lang).title, status, partnerName: g.partner_name, myTurn,
             newResult: status === "finished" && !g.seen_result, createdAt: g.created_at };
  });
}
