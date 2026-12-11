// Мини-игра «Узнай меня» (викторина №1).
// Оболочка «Ставка на любовь» ничего не знает о вопросах: она спрашивает у модуля
// этапы, вопросы этапа, проверку ответа, счёт и тай-брейк.

import { PACKS } from "./packs.js";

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

  // Вопросы этапа для игрока. partnerName нужен для угадывания.
  questions(packId, kind, partnerName) {
    const pack = PACKS[packId];
    const who = partnerName || "партнёр";
    const list = pack.questions.map((q, i) => ({
      q: i, type: "choice", options: q.options,
      text: kind === "guess" ? `Что выберет ${who}? ${q.text}` : q.text,
    }));
    list.push({
      q: NUMBER_Q, type: "number", min: pack.number.min, max: pack.number.max, bonus: true,
      text: kind === "guess" ? `Как ответит ${who}? ${pack.number.text}` : pack.number.text,
    });
    return list;
  },

  questionCount(packId) { return PACKS[packId].questions.length + 1; },

  // Нормализует ответ или возвращает null, если ответ неверного вида.
  validate(packId, q, value) {
    const pack = PACKS[packId];
    if (!Number.isInteger(q)) return null;
    if (q === NUMBER_Q) {
      const n = Number(value);
      if (!Number.isInteger(n) || n < pack.number.min || n > pack.number.max) return null;
      return String(n);
    }
    const question = pack.questions[q];
    if (!question) return null;
    return question.options.some(o => o.id === value) ? String(value) : null;
  },

  // a и b — { self: {q: value}, guess: {q: value} }. Счёт = сколько догадок совпало с ответом партнёра.
  score(packId, a, b) {
    const pack = PACKS[packId];
    let scoreA = 0, scoreB = 0;
    const details = pack.questions.map((q, i) => {
      const aHit = a.guess[i] === b.self[i], bHit = b.guess[i] === a.self[i];
      if (aHit) scoreA++; if (bHit) scoreB++;
      return { q: i, text: q.text, aSelf: a.self[i], bSelf: b.self[i], aGuess: a.guess[i], bGuess: b.guess[i], aHit, bHit };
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
