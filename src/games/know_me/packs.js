// Наборы вопросов «Узнай меня».
// Набор = 10 тем «что выберешь» + 1 числовой вопрос (11-й, скрытый — нужен только при ничьей).
// У каждой темы пул из 6+ вариантов; в каждой игре сервер берёт из пула 4 случайных
// (одни и те же для обоих игроков — см. pickOptions в index.js).
// Новый набор вопросов = новые темы, а не новые варианты к старым.
// Вариант: { id, label, emoji, img? }. id хранится в ответах — после запуска его не менять.
// Картинки: public/img/know_me/<тема>/<вариант>.webp, источники и лицензии — в public/img/know_me/CREDITS.md.
// Этот файл собирается скриптом tools/content/gen_packs.py из tools/content/content.py.

export const OPTIONS_PER_QUESTION = 4;

export const PACKS = {
  // базовый набор входит в покупку викторины
  base: { id: "base", title: "Базовый набор", price: 0, questions: [
    { id: "car", title: "Автомобиль", self: "Какой автомобиль ты выберешь?", guess: "Какой автомобиль выберет {name}?", options: [
      { id: "bmw", label: "BMW 5 серии", emoji: "🚘" },
      { id: "mercedes", label: "Mercedes-Benz E-класса", emoji: "🚘" },
      { id: "mustang", label: "Ford Mustang", emoji: "🐎" },
      { id: "lamborghini", label: "Lamborghini Huracán", emoji: "🏎️" },
      { id: "ferrari", label: "Ferrari F8 Tributo", emoji: "🏎️" },
      { id: "mazda", label: "Mazda CX-5", emoji: "🚙" },
      { id: "porsche", label: "Porsche 911", emoji: "🏁" },
      { id: "toyota", label: "Toyota Land Cruiser", emoji: "🚙" },
      { id: "tesla", label: "Tesla Model 3", emoji: "⚡" },
      { id: "mini", label: "Mini Cooper", emoji: "🚗" },
    ] },
    { id: "kitchen", title: "Кухня", self: "Какую кухню ты выберешь?", guess: "Какую кухню выберет {name}?", options: [
      { id: "classic", label: "Классическая с деревянными фасадами", emoji: "🏛️" },
      { id: "scandi", label: "Скандинавская светлая", emoji: "🤍" },
      { id: "loft", label: "Лофт с кирпичной стеной", emoji: "🧱" },
      { id: "modern", label: "Современный минимализм", emoji: "◻️" },
      { id: "provence", label: "Прованс", emoji: "🌿" },
      { id: "island", label: "Большая с островом", emoji: "🏝️" },
      { id: "dark", label: "Тёмная в стиле хай-тек", emoji: "🖤" },
      { id: "retro", label: "Ретро 60-х", emoji: "📻" },
      { id: "japandi", label: "Японский стиль", emoji: "🎋" },
      { id: "openair", label: "Летняя кухня на улице", emoji: "🔥" },
    ] },
    { id: "home", title: "Дом мечты", self: "Где ты хочешь жить?", guess: "Где хочет жить {name}?", options: [
      { id: "penthouse", label: "Пентхаус в центре", emoji: "🏙️" },
      { id: "country", label: "Загородный дом", emoji: "🏡" },
      { id: "seaside", label: "Вилла у моря", emoji: "🌊" },
      { id: "chalet", label: "Шале в горах", emoji: "🏔️" },
      { id: "townhouse", label: "Таунхаус", emoji: "🏘️" },
      { id: "cabin", label: "Домик в лесу", emoji: "🌲" },
      { id: "castle", label: "Старинный особняк", emoji: "🏰" },
      { id: "boat", label: "Дом на воде", emoji: "⛵" },
      { id: "farm", label: "Ферма с садом", emoji: "🌾" },
      { id: "studio", label: "Уютная студия в старом центре", emoji: "🏛️" },
    ] },
    { id: "trip", title: "Отпуск", self: "Куда ты поедешь в отпуск?", guess: "Куда поедет в отпуск {name}?", options: [
      { id: "maldives", label: "Мальдивы", emoji: "🏝️" },
      { id: "paris", label: "Париж", emoji: "🗼" },
      { id: "alps", label: "Альпы", emoji: "🏔️" },
      { id: "tokyo", label: "Токио", emoji: "🗾" },
      { id: "dubai", label: "Дубай", emoji: "🌇" },
      { id: "baikal", label: "Байкал", emoji: "❄️" },
      { id: "newyork", label: "Нью-Йорк", emoji: "🗽" },
      { id: "bali", label: "Бали", emoji: "🌴" },
      { id: "rome", label: "Рим", emoji: "🏛️" },
      { id: "sochi", label: "Сочи", emoji: "🌅" },
    ] },
    { id: "food", title: "Ужин", self: "Какую кухню мира ты выберешь на ужин?", guess: "Что выберет на ужин {name}?", options: [
      { id: "italian", label: "Итальянская: паста и пицца", emoji: "🍕" },
      { id: "japanese", label: "Японская: суши и роллы", emoji: "🍣" },
      { id: "georgian", label: "Грузинская: хинкали", emoji: "🥟" },
      { id: "steak", label: "Стейк-хаус", emoji: "🥩" },
      { id: "burger", label: "Бургеры", emoji: "🍔" },
      { id: "thai", label: "Тайская: том ям", emoji: "🍜" },
      { id: "russian", label: "Домашняя русская", emoji: "🥣" },
      { id: "mexican", label: "Мексиканская: тако", emoji: "🌮" },
      { id: "seafood", label: "Морепродукты", emoji: "🦐" },
      { id: "uzbek", label: "Узбекская: плов", emoji: "🍚" },
    ] },
    { id: "date", title: "Свидание", self: "Какое свидание ты выберешь?", guess: "Какое свидание выберет {name}?", options: [
      { id: "cinema", label: "Кино", emoji: "🎬" },
      { id: "restaurant", label: "Ужин в ресторане", emoji: "🍷" },
      { id: "picnic", label: "Пикник", emoji: "🧺" },
      { id: "concert", label: "Концерт", emoji: "🎤" },
      { id: "skating", label: "Каток", emoji: "⛸️" },
      { id: "bowling", label: "Боулинг", emoji: "🎳" },
      { id: "walk", label: "Прогулка по городу", emoji: "🌆" },
      { id: "home", label: "Кино дома под пледом", emoji: "🛋️" },
      { id: "quest", label: "Квест-комната", emoji: "🔐" },
      { id: "balloon", label: "Полёт на воздушном шаре", emoji: "🎈" },
    ] },
    { id: "gift", title: "Подарок", self: "Какой подарок ты хочешь получить?", guess: "Какой подарок хочет получить {name}?", options: [
      { id: "flowers", label: "Букет цветов", emoji: "💐" },
      { id: "jewelry", label: "Украшение", emoji: "💍" },
      { id: "perfume", label: "Парфюм", emoji: "🌸" },
      { id: "gadget", label: "Гаджет", emoji: "📱" },
      { id: "spa", label: "Сертификат в спа", emoji: "🧖" },
      { id: "watch", label: "Часы", emoji: "⌚" },
      { id: "trip", label: "Путешествие", emoji: "✈️" },
      { id: "handmade", label: "Подарок своими руками", emoji: "🎨" },
      { id: "tickets", label: "Билеты на концерт", emoji: "🎟️" },
      { id: "money", label: "Деньги в конверте", emoji: "✉️" },
    ] },
    { id: "pet", title: "Питомец", self: "Какого питомца ты заведёшь?", guess: "Какого питомца заведёт {name}?", options: [
      { id: "dog", label: "Собака", emoji: "🐶" },
      { id: "cat", label: "Кошка", emoji: "🐱" },
      { id: "parrot", label: "Попугай", emoji: "🦜" },
      { id: "rabbit", label: "Кролик", emoji: "🐰" },
      { id: "hamster", label: "Хомяк", emoji: "🐹" },
      { id: "turtle", label: "Черепаха", emoji: "🐢" },
      { id: "fish", label: "Аквариумные рыбки", emoji: "🐠" },
      { id: "horse", label: "Лошадь", emoji: "🐴" },
      { id: "ferret", label: "Хорёк", emoji: "🦦" },
      { id: "none", label: "Никого, только мы вдвоём", emoji: "💑" },
    ] },
    { id: "drink", title: "Утро", self: "С чего ты начнёшь утро?", guess: "С чего начнёт утро {name}?", options: [
      { id: "coffee", label: "Кофе", emoji: "☕" },
      { id: "tea", label: "Чай", emoji: "🍵" },
      { id: "cocoa", label: "Какао", emoji: "🍫" },
      { id: "smoothie", label: "Смузи", emoji: "🥤" },
      { id: "juice", label: "Свежевыжатый сок", emoji: "🍊" },
      { id: "matcha", label: "Матча", emoji: "🍵" },
      { id: "water", label: "Стакан воды с лимоном", emoji: "🍋" },
      { id: "workout", label: "Зарядка", emoji: "🏃" },
      { id: "breakfast", label: "Сытный завтрак", emoji: "🍳" },
      { id: "sleep", label: "Ещё поспать", emoji: "😴" },
    ] },
    { id: "dessert", title: "Десерт", self: "Какой десерт ты выберешь?", guess: "Какой десерт выберет {name}?", options: [
      { id: "tiramisu", label: "Тирамису", emoji: "🍰" },
      { id: "cheesecake", label: "Чизкейк", emoji: "🍰" },
      { id: "icecream", label: "Мороженое", emoji: "🍨" },
      { id: "macarons", label: "Макарон", emoji: "🍬" },
      { id: "napoleon", label: "Наполеон", emoji: "🥮" },
      { id: "eclair", label: "Эклеры", emoji: "🥐" },
      { id: "donut", label: "Пончики", emoji: "🍩" },
      { id: "chocolate", label: "Шоколад", emoji: "🍫" },
      { id: "fruit", label: "Фрукты", emoji: "🍓" },
      { id: "pancakes", label: "Блины со сгущёнкой", emoji: "🥞" },
    ] },
  ], number: { text: "Сколько стран ты хочешь посетить за жизнь?", guess: "Сколько стран хочет посетить за жизнь {name}?", min: 0, max: 200 } },

  // дополнительный набор за 30 ♥ — ПОКА ЗАГЛУШКА: темы придумаем отдельно
  pack2: { id: "pack2", title: "Набор 2", price: 30, questions: [
    ["Сезон", ["❄️", "🌸", "☀️", "🍂", "🌧️", "🌈"]], ["Спорт", ["⚽", "🎾", "🏊", "🧘", "🚴", "🥊"]],
    ["Фильм", ["😂", "😱", "💘", "🚀", "🕵️", "🧙"]], ["Музыка", ["🎸", "🎹", "🎧", "🎻", "🎤", "🥁"]],
    ["Фрукт", ["🍓", "🍌", "🍉", "🍍", "🥭", "🍒"]], ["Цвет", ["🔴", "🔵", "🟢", "🟡", "🟣", "⚫"]],
    ["Транспорт", ["🚲", "🛵", "🚂", "⛵", "🚁", "🚗"]], ["Выходной", ["🛌", "🎮", "🛍️", "🏞️", "🎨", "🧹"]],
    ["Цветы", ["🌹", "🌷", "🌻", "🌼", "💮", "🪻"]], ["Перекус", ["🍿", "🥨", "🧀", "🍫", "🥜", "🍪"]],
  ].map(([title, emojis], i) => ({
    id: `p2_${i}`, title, self: `${title}: что выберешь ты? (заглушка)`, guess: `${title}: что выберет {name}? (заглушка)`,
    options: emojis.map((emoji, j) => ({ id: `o${j}`, label: `${title} ${j + 1}`, emoji })),
  })),
  number: { text: "Сколько минут ты готов(а) ждать опоздание партнёра? (заглушка)", guess: "Сколько минут готов(а) ждать опоздание {name}? (заглушка)", min: 0, max: 180 } },
};
