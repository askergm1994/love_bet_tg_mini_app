// Мини-игра «Узнай меня» (викторина №1).
// Оболочка «Ставка на любовь» ничего не знает о вопросах: она спрашивает у модуля
// этапы, вопросы этапа, проверку ответа, счёт и тай-брейк.

import { PACKS, OPTIONS_PER_QUESTION } from "./packs.js";

// Детерминированный выбор: для одной и той же игры (seed = id игры) и вопроса — всегда одни и те же
// 4 варианта в одном порядке. Так оба игрока видят одинаковые варианты, а повторный запрос их не меняет.
function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function rng(seed) {
  let a = seed;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function pickOptions(question, seed, q) {
  const pool = question.options.slice();
  const rnd = rng(hash(`${seed}:${q}:${question.id}`));
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return pool.slice(0, OPTIONS_PER_QUESTION);
}
const fill = (text, name) => text.replace("{name}", name);

const NUMBER_Q = 10; // номер скрытого 11-го вопроса (считаем с нуля)

export default {
  id: "know_me",
  title: "Узнай меня",
  description: "10 вопросов «что выберешь». Сначала каждый отвечает о себе, потом угадывает выбор партнёра.",
  price: 70,
  packs: PACKS,

  // 4 этапа: каждый отвечает о себе, затем каждый угадывает. Первый проходит каждый этап раньше.
  stages() {
    return [
      { player: "first", kind: "self" },
      { player: "second", kind: "self" },
      { player: "first", kind: "guess" },
      { player: "second", kind: "guess" },
    ];
  },

  // Вопросы этапа для игрока. partnerName нужен для угадывания, seed (id игры) — для выбора 4 вариантов из пула.
  questions(packId, kind, partnerName, seed) {
    const pack = PACKS[packId];
    const who = partnerName || "партнёр";
    const list = pack.questions.map((q, i) => ({
      q: i, type: "choice", title: q.title, options: pickOptions(q, seed, i),
      text: kind === "guess" ? fill(q.guess, who) : q.self,
    }));
    list.push({
      q: NUMBER_Q, type: "number", min: pack.number.min, max: pack.number.max, bonus: true,
      text: kind === "guess" ? fill(pack.number.guess, who) : pack.number.text,
    });
    return list;
  },

  // Варианты, показанные в этой игре, по номерам вопросов — для разбора результата.
  options(packId, seed) { return PACKS[packId].questions.map((q, i) => pickOptions(q, seed, i)); },

  questionCount(packId) { return PACKS[packId].questions.length + 1; },

  // Нормализует ответ или возвращает null, если ответ неверного вида.
  validate(packId, q, value, seed) {
    const pack = PACKS[packId];
    if (!Number.isInteger(q)) return null;
    if (q === NUMBER_Q) {
      const n = Number(value);
      if (!Number.isInteger(n) || n < pack.number.min || n > pack.number.max) return null;
      return String(n);
    }
    const question = pack.questions[q];
    if (!question) return null;
    return pickOptions(question, seed, q).some(o => o.id === value) ? String(value) : null;
  },

  // a и b — { self: {q: value}, guess: {q: value} }. Счёт = сколько догадок совпало с ответом партнёра.
  score(packId, a, b) {
    const pack = PACKS[packId];
    let scoreA = 0, scoreB = 0;
    const details = pack.questions.map((q, i) => {
      const aHit = a.guess[i] === b.self[i], bHit = b.guess[i] === a.self[i];
      if (aHit) scoreA++; if (bHit) scoreB++;
      return { q: i, text: q.title, aSelf: a.self[i], bSelf: b.self[i], aGuess: a.guess[i], bGuess: b.guess[i], aHit, bHit };
    });
    return { scoreA, scoreB, details };
  },

  // Тай-брейк после «Ничьей» на рулетке: «угадай число», кто ближе к ответу партнёра.
  // winner: 'a' | 'b' | null (одинаково близко → «Победила любовь»).
  tiebreak(packId, a, b) {
    const pack = PACKS[packId];
    const aSelf = Number(a.self[NUMBER_Q]), bSelf = Number(b.self[NUMBER_Q]);
    const aGuess = Number(a.guess[NUMBER_Q]), bGuess = Number(b.guess[NUMBER_Q]);
    const aDist = Math.abs(aGuess - bSelf), bDist = Math.abs(bGuess - aSelf);
    return {
      text: pack.number.text, aSelf, bSelf, aGuess, bGuess, aDist, bDist,
      winner: aDist < bDist ? "a" : bDist < aDist ? "b" : null,
    };
  },
};
