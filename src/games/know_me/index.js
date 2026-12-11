// Мини-игра «Узнай меня» (викторина №1).
// Оболочка «Ставка на любовь» ничего не знает о вопросах: она спрашивает у модуля
// этапы, вопросы этапа, проверку ответа, счёт и тай-брейк.

import { PACKS, OPTIONS_PER_QUESTION } from "./packs.js";
import { TEXTS, questionText, numberText } from "./i18n.js";

// Набор на нужном языке: те же id и порядок вариантов (от них зависит выбор 4 вариантов), другие тексты.
const cache = {};
function pack(packId, lang = "ru") {
  const key = `${packId}:${lang}`;
  if (cache[key]) return cache[key];
  const src = PACKS[packId];
  if (lang === "ru" || !TEXTS[lang]) return (cache[key] = src);
  const num = numberText(lang, packId);
  return (cache[key] = {
    ...src,
    title: (TEXTS[lang].packs || {})[packId] || src.title,
    questions: src.questions.map((q, i) => {
      const tr = questionText(lang, packId, q, i);
      if (!tr) return q;
      return { ...q, title: tr.title, self: tr.self, guess: tr.guess,
               options: q.options.map(o => (tr.options[o.id] ? { ...o, label: tr.options[o.id] } : o)) };
    }),
    number: num ? { ...src.number, text: num[0], guess: num[1] } : src.number,
  });
}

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
// Пул темы: если фото есть не у всех вариантов, но хотя бы у четырёх, берём только варианты с фото,
// чтобы вопрос всегда показывался с картинками. Когда появятся фото остальных, они вернутся в пул.
function poolOf(question) {
  const withImg = question.options.filter(o => o.img);
  return (withImg.length >= OPTIONS_PER_QUESTION ? withImg : question.options).slice();
}
function shuffle(arr, rnd) {
  for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
}

// sel — id игры (старые игры) или { seed, plan }: plan — заранее выбранные id вариантов по вопросам,
// сохранённые в игре при старте (см. planOptions). Оба игрока получают одни и те же варианты.
export function pickOptions(question, sel, q) {
  const seed = sel && typeof sel === "object" ? sel.seed : sel;
  const plan = sel && typeof sel === "object" && sel.plan ? sel.plan[q] : null;
  if (plan) {
    const byId = new Map(question.options.map(o => [o.id, o]));
    const picked = plan.map(id => byId.get(id)).filter(Boolean);
    if (picked.length === OPTIONS_PER_QUESTION) return picked;
  }
  return shuffle(poolOf(question), rng(hash(`${seed}:${q}:${question.id}`))).slice(0, OPTIONS_PER_QUESTION);
}

// Все темы викторины одним списком: базовые + бывшие пакеты 2 и 3 (Гасан, 2026-12-11: все 30 вопросов —
// в одной викторине, в игре случайные 10). Ключ темы — «набор:id», по нему темы хранятся в плане игры.
export const SOURCES = ["base", "pack2", "pack3"].filter(id => PACKS[id]);
export const TOPICS = SOURCES.flatMap(packId => PACKS[packId].questions.map((question, i) => ({ key: `${packId}:${question.id}`, packId, i, question })));
const BY_KEY = new Map(TOPICS.map(t => [t.key, t]));
export const QUESTIONS_PER_GAME = 10;

// Старые планы (массив вариантов по базовым темам) и игры без плана — базовые 10 тем по порядку.
function readPlan(sel) {
  const plan = sel && typeof sel === "object" ? sel.plan : null;
  if (plan && !Array.isArray(plan) && plan.t) return plan;
  return { t: PACKS.base.questions.map(q => `base:${q.id}`), o: Array.isArray(plan) ? plan : null, n: "base" };
}

// Ранжирование вариантов одной темы: сначала те, что создатель ещё не видел или видел реже и давнее всего.
function rankOptions(question, rnd, seen) {
  const ranked = shuffle(poolOf(question), rnd).map((o, k) => ({ o, k, s: seen.get(o.id) || { n: 0, last: Infinity } }))
    .sort((a, b) => a.s.n - b.s.n || b.s.last - a.s.last || a.k - b.k);
  return shuffle(ranked.slice(0, OPTIONS_PER_QUESTION).map(x => x.o.id), rnd);
}

// План новой игры: 10 случайных тем из всех 30, первая — та, что дольше всех (или ни разу) не была первой;
// варианты в каждой теме — по возможности новые. Числовой вопрос для ничьей пока всегда базовый (n),
// числовые вопросы пакетов лежат в packs.js про запас.
// history — планы прошлых игр создателя, от новых к старым.
export function planOptions(packId, seed, history = []) {
  const rnd = rng(hash(`${seed}:plan`));
  const past = history.map(h => readPlan({ plan: h }));
  const firstAge = new Map(); // ключ темы → сколько игр назад она была первой
  past.forEach((p, age) => { if (p.t[0] && !firstAge.has(p.t[0])) firstAge.set(p.t[0], age); });
  const all = shuffle(TOPICS.map(t => t.key), rnd);
  const age = k => (firstAge.has(k) ? firstAge.get(k) : Infinity);
  const first = all.reduce((best, k) => (age(k) > age(best) ? k : best), all[0]);
  const t = [first, ...all.filter(k => k !== first).slice(0, QUESTIONS_PER_GAME - 1)];
  const o = t.map(key => {
    const seen = new Map(); // id варианта → { n, last }
    past.forEach((p, age) => p.t.forEach((k, q) => {
      if (k !== key || !p.o || !p.o[q]) return;
      p.o[q].forEach(id => { const x = seen.get(id) || { n: 0, last: age }; x.n++; x.last = Math.min(x.last, age); seen.set(id, x); });
    }));
    return rankOptions(BY_KEY.get(key).question, rnd, seen);
  });
  return { t, o, n: "base" };
}

// Вопросы конкретной игры на нужном языке: [{ question, opts }] + числовой вопрос.
function gameSet(sel, lang = "ru") {
  const plan = readPlan(sel);
  const seed = sel && typeof sel === "object" ? sel.seed : sel;
  const list = plan.t.map((key, q) => {
    const tp = BY_KEY.get(key) || TOPICS[q];
    const question = pack(tp.packId, lang).questions[tp.i];
    return { question, options: pickOptions(question, { seed, plan: plan.o }, q) };
  });
  return { list, number: pack(PACKS[plan.n] ? plan.n : "base", lang).number };
}

const fill = (text, name) => text.replace("{name}", () => name);

const NUMBER_Q = 10; // номер скрытого 11-го вопроса (считаем с нуля)

export default {
  id: "know_me",
  title: "Узнай меня",
  description: "10 вопросов «что выберешь». Сначала каждый отвечает о себе, потом угадывает выбор партнёра.",
  price: 70,
  // Покупаемые наборы. Пакеты 2 и 3 вошли в общую викторину (решение Гасана 2026-12-11), отдельно не продаются.
  packs: { base: PACKS.base },

  // Название и описание на языке игрока.
  info(lang) { const t = TEXTS[lang] || {}; return { title: t.title || this.title, description: t.description || this.description }; },
  packTitle(packId, lang) { return pack(packId, lang).title; },
  questionTitle(packId, q, lang, sel) { const x = gameSet(sel, lang).list[q]; return x ? x.question.title : ""; },
  numberText(packId, lang, sel) { return gameSet(sel, lang).number.text; },

  // Части игры у каждого игрока: сначала о себе, потом угадывание.
  // Угадывать можно, когда партнёр ответил о себе: так каждая догадка сразу проверяется.
  phases() {
    return [{ kind: "self" }, { kind: "guess", needsPartner: "self" }];
  },

  // Вопросы этапа для игрока. partnerName нужен для угадывания, seed (id игры) — для выбора 4 вариантов из пула.
  questions(packId, kind, partnerName, seed, lang = "ru") {
    const set = gameSet(seed, lang), num = set.number;
    const who = partnerName || (TEXTS[lang] || TEXTS.ru).partner;
    const list = set.list.map(({ question: q, options }, i) => ({
      q: i, type: "choice", title: q.title, options,
      text: kind === "guess" ? fill(q.guess, who) : q.self,
    }));
    list.push({
      q: NUMBER_Q, type: "number", min: num.min, max: num.max, bonus: true,
      text: kind === "guess" ? fill(num.guess, who) : num.text,
    });
    return list;
  },

  // Варианты, показанные в этой игре, по номерам вопросов — для разбора результата.
  planOptions,

  options(packId, seed, lang = "ru") { return gameSet(seed, lang).list.map(x => x.options); },

  questionCount(packId) { return QUESTIONS_PER_GAME + 1; },

  // Нормализует ответ или возвращает null, если ответ неверного вида.
  validate(packId, q, value, seed) {
    if (!Number.isInteger(q)) return null;
    const set = gameSet(seed);
    if (q === NUMBER_Q) {
      const n = Number(value);
      if (!Number.isInteger(n) || n < set.number.min || n > set.number.max) return null;
      return String(n);
    }
    const x = set.list[q];
    if (!x) return null;
    return x.options.some(o => o.id === value) ? String(value) : null;
  },

  // Угадал ли догадку: true/false; null — вопрос не проверяется сразу («угадай число» — только для ничьей).
  isHit(packId, q, guess, partnerSelf) {
    if (q === NUMBER_Q || !Number.isInteger(q) || q < 0 || q >= QUESTIONS_PER_GAME) return null;
    return guess != null && guess === partnerSelf;
  },

  // a и b — { self: {q: value}, guess: {q: value} }. Счёт = сколько догадок совпало с ответом партнёра.
  score(packId, a, b, sel) {
    let scoreA = 0, scoreB = 0;
    const details = gameSet(sel).list.map(({ question: q }, i) => {
      const aHit = a.guess[i] === b.self[i], bHit = b.guess[i] === a.self[i];
      if (aHit) scoreA++; if (bHit) scoreB++;
      return { q: i, text: q.title, aSelf: a.self[i], bSelf: b.self[i], aGuess: a.guess[i], bGuess: b.guess[i], aHit, bHit };
    });
    return { scoreA, scoreB, details };
  },

  // Тай-брейк после «Ничьей» на рулетке: «угадай число», кто ближе к ответу партнёра.
  // winner: 'a' | 'b' | null (одинаково близко → «Победила любовь»).
  tiebreak(packId, a, b, sel) {
    const number = gameSet(sel).number;
    const aSelf = Number(a.self[NUMBER_Q]), bSelf = Number(b.self[NUMBER_Q]);
    const aGuess = Number(a.guess[NUMBER_Q]), bGuess = Number(b.guess[NUMBER_Q]);
    const aDist = Math.abs(aGuess - bSelf), bDist = Math.abs(bGuess - aSelf);
    return {
      text: number.text, aSelf, bSelf, aGuess, bGuess, aDist, bDist,
      winner: aDist < bDist ? "a" : bDist < aDist ? "b" : null,
    };
  },
};
