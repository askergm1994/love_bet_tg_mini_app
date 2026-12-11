# Контент викторины «Узнай меня»

- `content.py` — 10 тем базового набора: текст вопроса «о себе» и «угадай», пул из 6–8 вариантов (id, подпись, эмодзи, поисковый запрос для фото).
- `fetch.py` — ищет фото на Wikimedia Commons (только CC0 / Public domain / CC BY / CC BY-SA) и скачивает в `.work/` (не в git).
  `python3 fetch.py car/bmw=2` — взять 3-й кандидат, `car/bmw="Porsche 911 GT3"` — другой запрос.
- `compress.py <repo>` — обрезает до 4:3, 480×360, WebP ≤ 40 КБ → `public/img/know_me/<тема>/<вариант>.webp`.
- `gen_packs.py <repo>` — пересобирает `src/games/know_me/packs.js` (картинка подключается, только если файл есть; иначе эмодзи).
- `gen_docs.py <repo>` — пишет `public/img/know_me/CREDITS.md` (авторы и лицензии) и `GPT-prompts.md`.
- `GPT-prompts.md` — промпты для ChatGPT, если какую-то картинку нужно сгенерировать.

id вариантов хранятся в ответах игроков — после запуска их не менять, только добавлять новые.
