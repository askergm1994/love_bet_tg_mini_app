// Мини-игра «Узнай меня» (викторина №1).
// Оболочка «Ставка на любовь» ничего не знает о вопросах: она спрашивает у модуля
// этапы, вопросы этапа, проверку ответа, счёт и тай-брейк.

import { PACKS, OPTIONS_PER_QUESTION } from "./packs.js";
import { TEXTS, questionText } from "./i18n.js";

// Набор на нужном языке: те же id и порядок вариантов (от них зависит выбор 4 вариантов), другие тексты.
const cache = {};
function pack(packId, lang = "ru") {
  const key = `${packId}:${lang}`;
  if (cache[key]) return cache[key];
  const src = PACKS[packId];
  if (lang === "ru" || !TEXTS[lang]) return (cache[key] = src);
  return (cache[key] = {
    ...src,
    title: (TEXTS[lang].packs || {})[packId] || src.title,
    questions: src.questions.map((q, i) => {
      const tr = questionText(lang, packId, q, i);
      if (!tr) return q;
      return { ...q, title: tr.title, self: tr.self, guess: tr.guess,
               options: q.options.map(o => (tr.options[o.id] ? { ...o, label: tr.options[o.id] } : o)) };
    }),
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

// Все темы викторины одним списком: базовые + бывшие пакеты 2 и 3 + мужские и женские (когда появятся).
// Ключ темы — «набор:id», по нему темы хранятся в плане игры.
export const SOURCES = ["base", "pack2", "pack3", "male", "female"].filter(id => PACKS[id]);
// Группа темы (Гасан, 2026-12-12): m — мужские (отвечает мужчина о себе), f — женские, c — общие,
// off — больше не выдаются (остаются для разбора старых игр).
const GROUP_OF_PACK = { male: "m", female: "f" };
// Общих оставлено 20 из 30 (Гасан, 2026-12-12: всего 60 вопросов — 20 общих, 20 мужских, 20 женских).
const GROUP_OF_TOPIC = {
  "base:car": "m", "pack3:outfit": "f",
  "base:gift": "off", "base:kitchen": "off", "pack2:transport": "off", "pack2:fruit": "off",
  "pack2:job": "off", "pack2:weekend": "off", "pack3:honeymoon": "off", "pack2:power": "off",
};
export const TOPICS = SOURCES.flatMap(packId => PACKS[packId].questions.map((question, i) => {
  const key = `${packId}:${question.id}`;
  return { key, packId, i, question, group: GROUP_OF_TOPIC[key] || GROUP_OF_PACK[packId] || "c" };
}));
const BY_KEY = new Map(TOPICS.map(t => [t.key, t]));
export const QUESTIONS_PER_GAME = 10;
export const GENDER_QUESTIONS = 5; // первые 5 — по полу отвечающего, последние 5 — общие
export const SEXES = ["m", "f"];
export const otherSex = sex => (sex === "f" ? "m" : "f");

// План игры. Новые игры (v: 3): у каждого игрока свой список из 10 тем —
//   первые 5 под его пол (p.a — создатель, p.b — партнёр), последние 5 общие для обоих (c).
// Свои вопросы игрок отвечает о себе, а партнёр угадывает их же. Старые планы: { t, o } (одна общая десятка)
// и массив вариантов по базовым темам; игры без плана — базовые 10 тем по порядку.
function readList(plan, role) {
  if (plan && plan.v === 3) {
    const part = plan.p[role] || plan.p.a;
    return { t: [...part.t, ...plan.c], o: [...part.o, ...plan.co] };
  }
  if (plan && !Array.isArray(plan) && plan.t) return { t: plan.t, o: plan.o };
  return { t: PACKS.base.questions.map(q => `base:${q.id}`), o: Array.isArray(plan) ? plan : null };
}
// Все пары «тема → показанные варианты» из прошлого плана (что игрок видел: свои, партнёра и общие).
function seenPairs(plan) {
  if (plan && plan.v === 3) {
    return [...Object.values(plan.p), { t: plan.c, o: plan.co }].flatMap(x => x.t.map((k, i) => [k, x.o[i]]));
  }
  const l = readList(plan, "a");
  return l.t.map((k, i) => [k, l.o && l.o[i]]);
}

// Ранжирование вариантов одной темы: сначала те, что игрок ещё не видел или видел реже и давнее всего.
function rankOptions(question, rnd, seen) {
  const ranked = shuffle(poolOf(question), rnd).map((o, k) => ({ o, k, s: seen.get(o.id) || { n: 0, last: Infinity } }))
    .sort((a, b) => a.s.n - b.s.n || b.s.last - a.s.last || a.k - b.k);
  return shuffle(ranked.slice(0, OPTIONS_PER_QUESTION).map(x => x.o.id), rnd);
}

// Выбор n тем из пула: сначала те, что игрок видел меньше всего раз (невиданные — первыми),
// при равенстве — случайно. Когда все темы уже были, они так и перемешиваются по кругу.
function pickTopics(pool, n, rnd, counts) {
  return shuffle(pool.slice(), rnd).map((k, i) => ({ k, i, n: counts.get(k) || 0 }))
    .sort((a, b) => a.n - b.n || a.i - b.i).slice(0, n).map(x => x.k);
}
function historyStats(history) {
  const counts = new Map(), opts = new Map(); // тема → сколько раз; тема → (вариант → { n, last })
  history.forEach((plan, age) => seenPairs(plan).forEach(([k, ids]) => {
    counts.set(k, (counts.get(k) || 0) + 1);
    if (!ids) return;
    const m = opts.get(k) || new Map(); opts.set(k, m);
    ids.forEach(id => { const x = m.get(id) || { n: 0, last: age }; x.n++; x.last = Math.min(x.last, age); m.set(id, x); });
  }));
  return { counts, opts };
}
const optionsFor = (keys, rnd, stats) => keys.map(k => rankOptions(BY_KEY.get(k).question, rnd, stats.opts.get(k) || new Map()));

// 5 тем под пол игрока. Если тем этого пола меньше 5, добираем общими (кроме exclude — общих тем этой игры).
// history — планы прошлых игр этого игрока, от новых к старым.
export function planPart(seed, sex, history = [], exclude = []) {
  const rnd = rng(hash(`${seed}:part:${sex}`));
  const stats = historyStats(history);
  const own = TOPICS.filter(t => t.group === sex).map(t => t.key);
  let t = pickTopics(own, GENDER_QUESTIONS, rnd, stats.counts);
  if (t.length < GENDER_QUESTIONS) {
    const common = TOPICS.filter(x => x.group === "c" && !exclude.includes(x.key)).map(x => x.key);
    t = [...t, ...pickTopics(common, GENDER_QUESTIONS - t.length, rnd, stats.counts)];
  }
  return { sex, t, o: optionsFor(t, rnd, stats) };
}

// План новой игры. sex — пол создателя (если ещё не выбран — null: его часть перепланируется, когда выберет).
// Часть партнёра заранее планируется под противоположный пол; когда партнёр войдёт, оболочка уточнит её
// под его пол и его историю (ensureParts в shell.js).
export function planGame(seed, sex, history = []) {
  const rnd = rng(hash(`${seed}:plan`));
  const stats = historyStats(history);
  const common = TOPICS.filter(t => t.group === "c").map(t => t.key);
  const c = pickTopics(common, QUESTIONS_PER_GAME - GENDER_QUESTIONS, rnd, stats.counts);
  const aSex = sex || "m";
  return {
    v: 3, c, co: optionsFor(c, rnd, stats),
    p: { a: { ...planPart(`${seed}:a`, aSex, history, c), mine: !!sex }, b: { ...planPart(`${seed}:b`, otherSex(aSex), [], c), mine: false } },
  };
}

// Вопросы конкретного списка на нужном языке. sel = { seed, plan, role }: role — чей это список
// ('a' — создателя, 'b' — партнёра). Свои вопросы игрок отвечает о себе, партнёр угадывает их же.
function gameSet(sel, lang = "ru") {
  const plan = sel && typeof sel === "object" ? sel.plan : null;
  const role = (sel && typeof sel === "object" && sel.role) || "a";
  const seed = sel && typeof sel === "object" ? sel.seed : sel;
  const l = readList(plan, role);
  const list = l.t.map((key, q) => {
    const tp = BY_KEY.get(key) || TOPICS[q];
    const question = pack(tp.packId, lang).questions[tp.i];
    return { question, options: pickOptions(question, { seed, plan: l.o }, q) };
  });
  return { list };
}

const fill = (text, name) => text.replace("{name}", () => name);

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

  // Части игры у каждого игрока: сначала о себе, потом угадывание.
  // Угадывать можно, когда партнёр ответил о себе: так каждая догадка сразу проверяется.
  phases() {
    return [{ kind: "self" }, { kind: "guess", needsPartner: "self" }];
  },

  // Вопросы этапа для игрока. partnerName нужен для угадывания, seed (id игры) — для выбора 4 вариантов из пула.
  questions(packId, kind, partnerName, seed, lang = "ru") {
    const set = gameSet(seed, lang);
    const who = partnerName || (TEXTS[lang] || TEXTS.ru).partner;
    const list = set.list.map(({ question: q, options }, i) => ({
      q: i, type: "choice", title: q.title, options,
      text: kind === "guess" ? fill(q.guess, who) : q.self,
    }));
    return list;
  },

  // Планирование вопросов и вариантов новой игры (см. выше).
  planGame, planPart, gendered: true,

  options(packId, seed, lang = "ru") { return gameSet(seed, lang).list.map(x => x.options); },

  questionCount(packId) { return QUESTIONS_PER_GAME; },

  // Нормализует ответ или возвращает null, если ответ неверного вида.
  validate(packId, q, value, seed) {
    if (!Number.isInteger(q)) return null;
    const set = gameSet(seed);
    const x = set.list[q];
    if (!x) return null;
    return x.options.some(o => o.id === value) ? String(value) : null;
  },

  // Угадал ли догадку: true/false; null — нет такого вопроса.
  isHit(packId, q, guess, partnerSelf) {
    if (!Number.isInteger(q) || q < 0 || q >= QUESTIONS_PER_GAME) return null;
    return guess != null && guess === partnerSelf;
  },

  // a и b — { self: {q: value}, guess: {q: value} }. Счёт = сколько догадок совпало с ответом партнёра.
  // У каждого свой список: a угадывает список b (ответы b о себе), b — список a.
  score(packId, a, b, sel) {
    let scoreA = 0, scoreB = 0;
    const listA = gameSet({ ...sel, role: "a" }).list, listB = gameSet({ ...sel, role: "b" }).list;
    const details = listA.map((x, i) => {
      const aHit = a.guess[i] === b.self[i], bHit = b.guess[i] === a.self[i];
      if (aHit) scoreA++; if (bHit) scoreB++;
      return { q: i, textA: x.question.title, textB: listB[i].question.title,
               aSelf: a.self[i], bSelf: b.self[i], aGuess: a.guess[i], bGuess: b.guess[i], aHit, bHit };
    });
    return { scoreA, scoreB, details };
  },
};
