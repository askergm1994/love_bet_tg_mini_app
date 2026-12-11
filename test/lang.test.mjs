// Языки: ru / en / tr / ka — тексты, вопросы, выбор языка в боте и в приложении.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeD1 } from "./d1.mjs";
import { handle } from "../src/worker.js";
import { onUpdate } from "../src/bot.js";
import { STRINGS, LANGS, normLang } from "../src/i18n.js";
import { STRINGS as UI } from "../public/i18n.js";
import { PACKS } from "../src/games/know_me/packs.js";
import { TEXTS, questionText } from "../src/games/know_me/i18n.js";

const sent = [];
globalThis.fetch = async (url, init) => {
  sent.push({ method: String(url).split("/").pop(), body: JSON.parse(init.body || "{}") });
  return new Response(JSON.stringify({ ok: true, result: "https://t.me/$invoice" }));
};

function setup() {
  const env = { DB: makeD1(), DEV_AUTH: "1", BOT_USERNAME: "lovebet_bot", APP_URL: "https://x.test/", BOT_TOKEN: "123:abc" };
  const call = async (who, method, path, body, start) => {
    const headers = { "x-dev-user": `${who.id}:${encodeURIComponent(who.name)}`, "content-type": "application/json" };
    if (start) headers["x-dev-start"] = start;
    const waits = [];
    const res = await handle(new Request("https://x.test/api" + path, { method, headers, body: body ? JSON.stringify(body) : undefined }),
      env, { waitUntil: p => waits.push(p) });
    await Promise.all(waits);
    return { http: res.status, ...(await res.json()) };
  };
  return { env, call };
}
const TIM = { id: 101, name: "Tim" }, ALINA = { id: 202, name: "Alina" };

test("у всех языков одинаковый набор текстов (сервер и приложение)", () => {
  for (const [name, dict] of [["src/i18n.js", STRINGS], ["public/i18n.js", UI]]) {
    const ru = Object.keys(dict.ru).sort();
    for (const l of LANGS) assert.deepEqual(Object.keys(dict[l]).sort(), ru, `${name}: ${l}`);
  }
});

test("переведены все темы и все варианты базового набора", () => {
  const missing = [];
  for (const l of ["en", "tr", "ka"]) {
    assert.ok(TEXTS[l].title && TEXTS[l].description && TEXTS[l].number, l);
    // пакеты 2 и 3 переведём после того, как Гасан утвердит русские тексты
    for (const [pid, pack] of Object.entries({ base: PACKS.base })) pack.questions.forEach((q, i) => {
      const tr = questionText(l, pid, q, i);
      if (!tr) return missing.push(`${l}:${pid}:${q.id}`);
      for (const o of q.options) if (!tr.options[o.id]) missing.push(`${l}:${pid}:${q.id}:${o.id}`);
    });
  }
  assert.deepEqual(missing, []);
});

test("язык Telegram → наш язык", () => {
  assert.equal(normLang("ru"), "ru");
  assert.equal(normLang("en-US"), "en");
  assert.equal(normLang("tr"), "tr");
  assert.equal(normLang("ka"), "ka");
  assert.equal(normLang("uk"), "ru");
  assert.equal(normLang("az"), "tr");
  assert.equal(normLang("de"), "en");
  assert.equal(normLang(undefined), "ru");
});

test("бот: /start без выбранного языка → флаги; выбор сохраняется; дальше приветствие на этом языке", async () => {
  const { env } = setup();
  sent.length = 0;
  const from = { id: 777, first_name: "Gio", language_code: "ka" };
  await onUpdate(env, env.DB, { message: { chat: { id: 777 }, from, text: "/start inv_ABC123" } });
  const pick = sent.pop();
  const buttons = pick.body.reply_markup.inline_keyboard.flat();
  assert.deepEqual(buttons.map(b => b.text), ["🇷🇺 Русский", "🇬🇧 English", "🇹🇷 Türkçe", "🇬🇪 ქართული"]);
  assert.equal(buttons[2].callback_data, "lang:tr:inv_ABC123");
  // нажал «Türkçe»
  await onUpdate(env, env.DB, { callback_query: { id: "cb1", from, data: "lang:tr:inv_ABC123", message: { chat: { id: 777 }, message_id: 5 } } });
  const edit = sent.find(s => s.method === "editMessageText");
  assert.match(edit.body.text, /Aşka Bahis/);
  const play = edit.body.reply_markup.inline_keyboard[0][0];
  assert.equal(play.text, "▶ Oyna");
  assert.equal(new URL(play.web_app.url).searchParams.get("start"), "inv_ABC123");
  assert.equal((await env.DB.prepare("SELECT lang FROM users WHERE id = 777").first()).lang, "tr");
  // повторный /start — сразу приветствие на турецком
  sent.length = 0;
  await onUpdate(env, env.DB, { message: { chat: { id: 777 }, from, text: "/start" } });
  assert.match(sent[0].body.text, /Aşka Bahis/);
  // /language — снова флаги
  await onUpdate(env, env.DB, { message: { chat: { id: 777 }, from, text: "/language" } });
  assert.equal(sent[1].body.reply_markup.inline_keyboard.flat().length, 4);
});

test("приложение: смена языка, вопросы, ставки, ошибки и уведомления на языке каждого игрока", async () => {
  const { call } = setup();
  const me0 = await call(TIM, "GET", "/me");
  assert.equal(me0.user.lang, "ru");
  assert.equal(me0.user.langChosen, false);
  assert.equal((await call(TIM, "POST", "/lang", { lang: "xx" })).error, "bad_lang");
  await call(TIM, "POST", "/lang", { lang: "en" });
  const me = await call(TIM, "GET", "/me");
  assert.equal(me.user.lang, "en");
  assert.equal(me.user.langChosen, true);
  assert.equal(me.stakes.dinner.title, "Dinner");
  assert.equal(me.catalog[0].title, "Know Me");
  // ошибка — на английском
  assert.equal((await call(TIM, "POST", "/bonus")).added, 5);
  assert.equal((await call(TIM, "POST", "/bonus")).message, "You've already claimed today's bonus. Come back tomorrow!");

  await call(TIM, "POST", "/buy", { item: "game:know_me" });
  const g = await call(TIM, "POST", "/games", { type: "know_me", pack: "base" });
  await call(ALINA, "GET", "/me", null, `inv_${g.invite.code}`);
  await call(ALINA, "POST", "/lang", { lang: "ka" });
  sent.length = 0;
  await call(ALINA, "POST", `/invite/${g.invite.code}/accept`);
  // Тиму (en) уведомление на английском
  const n = sent.find(s => s.body.chat_id === TIM.id);
  assert.equal(n.body.text, "Alina accepted your invitation! Decide who goes first and place your bets 💘");
  assert.equal(n.body.reply_markup.inline_keyboard[0][0].text, "Open game");
  await call(TIM, "POST", `/games/${g.id}/first`, { choice: "me" });
  await call(TIM, "POST", `/games/${g.id}/stake`, { type: "dinner" });
  await call(ALINA, "POST", `/games/${g.id}/stake`, { type: "money", amount: 300 });
  await call(TIM, "POST", `/games/${g.id}/confirm`);
  await call(ALINA, "POST", `/games/${g.id}/confirm`);
  const vt = await call(TIM, "GET", `/games/${g.id}`);
  assert.equal(vt.questions[0].text, "Which car would you choose?");
  assert.equal(vt.stakes.me.text, "Dinner");
  // те же 4 варианта на любом языке
  await call(TIM, "POST", "/lang", { lang: "tr" });
  const vtr = await call(TIM, "GET", `/games/${g.id}`);
  assert.equal(vtr.questions[0].text, "Hangi arabayı seçersin?");
  assert.deepEqual(vtr.questions.map(q => (q.options || []).map(o => o.id)), vt.questions.map(q => (q.options || []).map(o => o.id)));
  assert.equal(vtr.title, "Beni Tanı");
  // Алина видит ставку Тима по-грузински
  assert.equal((await call(ALINA, "GET", `/games/${g.id}`)).stakes.partner.text, "ვახშამი");
});
