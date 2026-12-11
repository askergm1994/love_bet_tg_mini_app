import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.environ.get('CONTENT_WORK', os.path.join(HERE, '.work'))  # скачанные исходники (не в git)
import sys, os, json
sys.path.insert(0, HERE)
from content import TOPICS
REPO = sys.argv[1]
js = lambda v: json.dumps(v, ensure_ascii=False)
lines = []
for tid, title, s, g, opts in TOPICS:
    lines.append(f'    {{ id: {js(tid)}, title: {js(title)}, self: {js(s)}, guess: {js(g)}, options: [')
    for oid, label, emoji, q in opts:
        img = f"img/know_me/{tid}/{oid}.webp"
        extra = f", img: {js('/' + img)}" if os.path.exists(f"{REPO}/public/{img}") else ""
        lines.append(f'      {{ id: {js(oid)}, label: {js(label)}, emoji: {js(emoji)}{extra} }},')
    lines.append('    ] },')
base = "\n".join(lines)
open(f"{REPO}/src/games/know_me/packs.js", "w").write(f'''// Наборы вопросов «Узнай меня».
// Набор = 10 тем «что выберешь» + 1 числовой вопрос (11-й, скрытый — нужен только при ничьей).
// У каждой темы пул из 6+ вариантов; в каждой игре сервер берёт из пула 4 случайных
// (одни и те же для обоих игроков — см. pickOptions в index.js).
// Новый набор вопросов = новые темы, а не новые варианты к старым.
// Вариант: {{ id, label, emoji, img? }}. id хранится в ответах — после запуска его не менять.
// Картинки: public/img/know_me/<тема>/<вариант>.webp, источники и лицензии — в public/img/know_me/CREDITS.md.
// Этот файл собирается скриптом tools/content/gen_packs.py из tools/content/content.py.

export const OPTIONS_PER_QUESTION = 4;

export const PACKS = {{
  // базовый набор входит в покупку викторины
  base: {{ id: "base", title: "Базовый набор", price: 0, questions: [
{base}
  ], number: {{ text: "Сколько стран ты хочешь посетить за жизнь?", guess: "Сколько стран хочет посетить за жизнь {{name}}?", min: 0, max: 200 }} }},

  // дополнительный набор за 30 ♥ — ПОКА ЗАГЛУШКА: темы придумаем отдельно
  pack2: {{ id: "pack2", title: "Набор 2", price: 30, questions: [
    ["Сезон", ["❄️", "🌸", "☀️", "🍂", "🌧️", "🌈"]], ["Спорт", ["⚽", "🎾", "🏊", "🧘", "🚴", "🥊"]],
    ["Фильм", ["😂", "😱", "💘", "🚀", "🕵️", "🧙"]], ["Музыка", ["🎸", "🎹", "🎧", "🎻", "🎤", "🥁"]],
    ["Фрукт", ["🍓", "🍌", "🍉", "🍍", "🥭", "🍒"]], ["Цвет", ["🔴", "🔵", "🟢", "🟡", "🟣", "⚫"]],
    ["Транспорт", ["🚲", "🛵", "🚂", "⛵", "🚁", "🚗"]], ["Выходной", ["🛌", "🎮", "🛍️", "🏞️", "🎨", "🧹"]],
    ["Цветы", ["🌹", "🌷", "🌻", "🌼", "💮", "🪻"]], ["Перекус", ["🍿", "🥨", "🧀", "🍫", "🥜", "🍪"]],
  ].map(([title, emojis], i) => ({{
    id: `p2_${{i}}`, title, self: `${{title}}: что выберешь ты? (заглушка)`, guess: `${{title}}: что выберет {{name}}? (заглушка)`,
    options: emojis.map((emoji, j) => ({{ id: `o${{j}}`, label: `${{title}} ${{j + 1}}`, emoji }})),
  }})),
  number: {{ text: "Сколько минут ты готов(а) ждать опоздание партнёра? (заглушка)", guess: "Сколько минут готов(а) ждать опоздание {{name}}? (заглушка)", min: 0, max: 180 }} }},
}};
''')
print("ok")
