import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.environ.get('CONTENT_WORK', os.path.join(HERE, '.work'))  # скачанные исходники (не в git)
import sys, os, json
sys.path.insert(0, HERE)
from content import TOPICS, PACKS_EXTRA
REPO = sys.argv[1]
meta = json.load(open(WORK + '/img/meta.json')) if os.path.exists(WORK + '/img/meta.json') else {}
# CREDITS
c = ["# Картинки викторины «Узнай меня»", "",
     "Фото с Wikimedia Commons, свободные лицензии (CC0 / Public domain / CC BY / CC BY-SA).",
     "Уменьшены до 480×360 и пересжаты в WebP. Для CC BY и CC BY-SA обязательно указание автора и лицензии —",
     "этот файл и раздел «Источники фото» в приложении это обеспечивают. Не удаляйте его.", ""]
missing = []
for tid, title, s, g, opts in TOPICS:
    c.append(f"## {title}")
    for oid, label, emoji, q in opts:
        m = meta.get(f"{tid}/{oid}")
        if m and os.path.exists(f"{REPO}/public/img/know_me/{tid}/{oid}.webp"):
            c.append(f"- `{tid}/{oid}.webp` — {label}: [{m['file'][5:]}]({m['page']}), автор: {m['artist'] or 'см. страницу файла'}, лицензия: [{m['lic']}]({m['licurl'] or m['page']})")
        else:
            missing.append((tid, title, oid, label)); c.append(f"- `{tid}/{oid}` — {label}: картинки пока нет (показывается эмодзи {emoji})")
    c.append("")
# Темы бывших пакетов 2 и 3 (теперь в общей викторине): картинки в public/img/know_me/<набор>/<тема>/<вариант>.webp
for pid, ptitle, price, num, topics in PACKS_EXTRA:
    for tid, title, s, g, opts in topics:
        c.append(f"## {title} ({pid})")
        for oid, label, emoji in opts:
            key = f"{pid}/{tid}/{oid}"; m = meta.get(key)
            if m and os.path.exists(f"{REPO}/public/img/know_me/{key}.webp"):
                c.append(f"- `{key}.webp` — {label}: [{m['file'][5:]}]({m['page']}), автор: {m['artist'] or 'см. страницу файла'}, лицензия: [{m['lic']}]({m['licurl'] or m['page']})")
            else:
                c.append(f"- `{key}` — {label}: картинки пока нет (показывается эмодзи {emoji})")
        c.append("")
open(f"{REPO}/public/img/know_me/CREDITS.md", "w").write("\n".join(c))
# GPT prompts
style = ("Стиль для всех картинок одинаковый: реалистичное фото, мягкий тёплый дневной свет, объект по центру, "
         "чистый ненавязчивый фон, без текста, без логотипов и водяных знаков, без людей в кадре, горизонтальный кадр 4:3.")
p = ["# Промпты для генерации картинок в ChatGPT", "",
     "Нужны, если картинку из интернета заменить на свою (или для новых наборов вопросов).",
     "Как пользоваться: вставьте в ChatGPT общий стиль + строку нужного варианта. Готовую картинку сохраните как",
     "`public/img/know_me/<тема>/<вариант>.webp` (или пришлите мне — сожму сам до 480×360 WebP).", "",
     f"**Общий стиль (добавлять к каждому промпту):** {style}", ""]
PROMPT = {}
for tid, title, s, g, opts in TOPICS:
    p.append(f"## {title} — «{s}»")
    for oid, label, emoji, q in opts:
        p.append(f"- `{tid}/{oid}` — {label}: «Фото: {label.lower()} ({q}). {style}»")
    p.append("")
open(HERE + "/GPT-prompts.md", "w").write("\n".join(p))
print("missing", missing)
