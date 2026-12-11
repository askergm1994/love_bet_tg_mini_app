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
      { id: "bmw", label: "BMW 5 серии", emoji: "🚘", img: "/img/know_me/car/bmw.webp" },
      { id: "mercedes", label: "Mercedes-Benz E-класса", emoji: "🚘", img: "/img/know_me/car/mercedes.webp" },
      { id: "mustang", label: "Ford Mustang", emoji: "🐎", img: "/img/know_me/car/mustang.webp" },
      { id: "lamborghini", label: "Lamborghini Huracán", emoji: "🏎️", img: "/img/know_me/car/lamborghini.webp" },
      { id: "ferrari", label: "Ferrari F8 Tributo", emoji: "🏎️", img: "/img/know_me/car/ferrari.webp" },
      { id: "mazda", label: "Mazda CX-5", emoji: "🚙", img: "/img/know_me/car/mazda.webp" },
      { id: "porsche", label: "Porsche 911", emoji: "🏁", img: "/img/know_me/car/porsche.webp" },
      { id: "toyota", label: "Toyota Land Cruiser", emoji: "🚙", img: "/img/know_me/car/toyota.webp" },
      { id: "tesla", label: "Tesla Model 3", emoji: "⚡", img: "/img/know_me/car/tesla.webp" },
      { id: "mini", label: "Mini Cooper", emoji: "🚗", img: "/img/know_me/car/mini.webp" },
    ] },
    { id: "kitchen", title: "Кухня", self: "Какую кухню ты выберешь?", guess: "Какую кухню выберет {name}?", options: [
      { id: "classic", label: "Классическая с деревянными фасадами", emoji: "🏛️" },
      { id: "scandi", label: "Скандинавская светлая", emoji: "🤍", img: "/img/know_me/kitchen/scandi.webp" },
      { id: "loft", label: "Лофт с кирпичной стеной", emoji: "🧱" },
      { id: "modern", label: "Современный минимализм", emoji: "◻️", img: "/img/know_me/kitchen/modern.webp" },
      { id: "provence", label: "Прованс", emoji: "🌿" },
      { id: "island", label: "Большая с островом", emoji: "🏝️", img: "/img/know_me/kitchen/island.webp" },
      { id: "dark", label: "Тёмная в стиле хай-тек", emoji: "🖤", img: "/img/know_me/kitchen/dark.webp" },
      { id: "retro", label: "Ретро 60-х", emoji: "📻", img: "/img/know_me/kitchen/retro.webp" },
      { id: "japandi", label: "Японский стиль", emoji: "🎋" },
      { id: "openair", label: "Летняя кухня на улице", emoji: "🔥", img: "/img/know_me/kitchen/openair.webp" },
    ] },
    { id: "home", title: "Дом мечты", self: "Где ты хочешь жить?", guess: "Где хочет жить {name}?", options: [
      { id: "penthouse", label: "Пентхаус в центре", emoji: "🏙️", img: "/img/know_me/home/penthouse.webp" },
      { id: "country", label: "Загородный дом", emoji: "🏡", img: "/img/know_me/home/country.webp" },
      { id: "seaside", label: "Вилла у моря", emoji: "🌊", img: "/img/know_me/home/seaside.webp" },
      { id: "chalet", label: "Шале в горах", emoji: "🏔️", img: "/img/know_me/home/chalet.webp" },
      { id: "townhouse", label: "Таунхаус", emoji: "🏘️", img: "/img/know_me/home/townhouse.webp" },
      { id: "cabin", label: "Домик в лесу", emoji: "🌲", img: "/img/know_me/home/cabin.webp" },
      { id: "castle", label: "Старинный особняк", emoji: "🏰", img: "/img/know_me/home/castle.webp" },
      { id: "boat", label: "Дом на воде", emoji: "⛵", img: "/img/know_me/home/boat.webp" },
      { id: "farm", label: "Ферма с садом", emoji: "🌾", img: "/img/know_me/home/farm.webp" },
      { id: "studio", label: "Уютная студия в старом центре", emoji: "🏛️", img: "/img/know_me/home/studio.webp" },
    ] },
    { id: "trip", title: "Отпуск", self: "Куда ты поедешь в отпуск?", guess: "Куда поедет в отпуск {name}?", options: [
      { id: "maldives", label: "Мальдивы", emoji: "🏝️", img: "/img/know_me/trip/maldives.webp" },
      { id: "paris", label: "Париж", emoji: "🗼", img: "/img/know_me/trip/paris.webp" },
      { id: "alps", label: "Альпы", emoji: "🏔️", img: "/img/know_me/trip/alps.webp" },
      { id: "tokyo", label: "Токио", emoji: "🗾", img: "/img/know_me/trip/tokyo.webp" },
      { id: "dubai", label: "Дубай", emoji: "🌇", img: "/img/know_me/trip/dubai.webp" },
      { id: "baikal", label: "Байкал", emoji: "❄️", img: "/img/know_me/trip/baikal.webp" },
      { id: "newyork", label: "Нью-Йорк", emoji: "🗽", img: "/img/know_me/trip/newyork.webp" },
      { id: "bali", label: "Бали", emoji: "🌴", img: "/img/know_me/trip/bali.webp" },
      { id: "rome", label: "Рим", emoji: "🏛️", img: "/img/know_me/trip/rome.webp" },
      { id: "sochi", label: "Сочи", emoji: "🌅", img: "/img/know_me/trip/sochi.webp" },
    ] },
    { id: "food", title: "Ужин", self: "Какую кухню мира ты выберешь на ужин?", guess: "Что выберет на ужин {name}?", options: [
      { id: "italian", label: "Итальянская: паста и пицца", emoji: "🍕", img: "/img/know_me/food/italian.webp" },
      { id: "japanese", label: "Японская: суши и роллы", emoji: "🍣", img: "/img/know_me/food/japanese.webp" },
      { id: "georgian", label: "Грузинская: хинкали", emoji: "🥟", img: "/img/know_me/food/georgian.webp" },
      { id: "steak", label: "Стейк-хаус", emoji: "🥩", img: "/img/know_me/food/steak.webp" },
      { id: "burger", label: "Бургеры", emoji: "🍔", img: "/img/know_me/food/burger.webp" },
      { id: "thai", label: "Тайская: том ям", emoji: "🍜", img: "/img/know_me/food/thai.webp" },
      { id: "russian", label: "Домашняя русская", emoji: "🥣", img: "/img/know_me/food/russian.webp" },
      { id: "mexican", label: "Мексиканская: тако", emoji: "🌮", img: "/img/know_me/food/mexican.webp" },
      { id: "seafood", label: "Морепродукты", emoji: "🦐", img: "/img/know_me/food/seafood.webp" },
      { id: "uzbek", label: "Узбекская: плов", emoji: "🍚", img: "/img/know_me/food/uzbek.webp" },
    ] },
    { id: "date", title: "Свидание", self: "Какое свидание ты выберешь?", guess: "Какое свидание выберет {name}?", options: [
      { id: "cinema", label: "Кино", emoji: "🎬", img: "/img/know_me/date/cinema.webp" },
      { id: "restaurant", label: "Ужин в ресторане", emoji: "🍷", img: "/img/know_me/date/restaurant.webp" },
      { id: "picnic", label: "Пикник", emoji: "🧺", img: "/img/know_me/date/picnic.webp" },
      { id: "concert", label: "Концерт", emoji: "🎤", img: "/img/know_me/date/concert.webp" },
      { id: "skating", label: "Каток", emoji: "⛸️", img: "/img/know_me/date/skating.webp" },
      { id: "bowling", label: "Боулинг", emoji: "🎳", img: "/img/know_me/date/bowling.webp" },
      { id: "walk", label: "Прогулка по городу", emoji: "🌆", img: "/img/know_me/date/walk.webp" },
      { id: "home", label: "Кино дома под пледом", emoji: "🛋️", img: "/img/know_me/date/home.webp" },
      { id: "quest", label: "Квест-комната", emoji: "🔐", img: "/img/know_me/date/quest.webp" },
      { id: "balloon", label: "Полёт на воздушном шаре", emoji: "🎈", img: "/img/know_me/date/balloon.webp" },
    ] },
    { id: "gift", title: "Подарок", self: "Какой подарок ты хочешь получить?", guess: "Какой подарок хочет получить {name}?", options: [
      { id: "flowers", label: "Букет цветов", emoji: "💐", img: "/img/know_me/gift/flowers.webp" },
      { id: "jewelry", label: "Украшение", emoji: "💍", img: "/img/know_me/gift/jewelry.webp" },
      { id: "perfume", label: "Парфюм", emoji: "🌸", img: "/img/know_me/gift/perfume.webp" },
      { id: "gadget", label: "Гаджет", emoji: "📱", img: "/img/know_me/gift/gadget.webp" },
      { id: "spa", label: "Сертификат в спа", emoji: "🧖", img: "/img/know_me/gift/spa.webp" },
      { id: "watch", label: "Часы", emoji: "⌚", img: "/img/know_me/gift/watch.webp" },
      { id: "trip", label: "Путешествие", emoji: "✈️", img: "/img/know_me/gift/trip.webp" },
      { id: "handmade", label: "Подарок своими руками", emoji: "🎨", img: "/img/know_me/gift/handmade.webp" },
      { id: "tickets", label: "Билеты на концерт", emoji: "🎟️", img: "/img/know_me/gift/tickets.webp" },
      { id: "money", label: "Деньги в конверте", emoji: "✉️", img: "/img/know_me/gift/money.webp" },
    ] },
    { id: "pet", title: "Питомец", self: "Какого питомца ты заведёшь?", guess: "Какого питомца заведёт {name}?", options: [
      { id: "dog", label: "Собака", emoji: "🐶", img: "/img/know_me/pet/dog.webp" },
      { id: "cat", label: "Кошка", emoji: "🐱", img: "/img/know_me/pet/cat.webp" },
      { id: "parrot", label: "Попугай", emoji: "🦜", img: "/img/know_me/pet/parrot.webp" },
      { id: "rabbit", label: "Кролик", emoji: "🐰", img: "/img/know_me/pet/rabbit.webp" },
      { id: "hamster", label: "Хомяк", emoji: "🐹", img: "/img/know_me/pet/hamster.webp" },
      { id: "turtle", label: "Черепаха", emoji: "🐢", img: "/img/know_me/pet/turtle.webp" },
      { id: "fish", label: "Аквариумные рыбки", emoji: "🐠", img: "/img/know_me/pet/fish.webp" },
      { id: "horse", label: "Лошадь", emoji: "🐴", img: "/img/know_me/pet/horse.webp" },
      { id: "ferret", label: "Хорёк", emoji: "🦦", img: "/img/know_me/pet/ferret.webp" },
      { id: "none", label: "Никого, только мы вдвоём", emoji: "💑", img: "/img/know_me/pet/none.webp" },
    ] },
    { id: "drink", title: "Утро", self: "С чего ты начнёшь утро?", guess: "С чего начнёт утро {name}?", options: [
      { id: "coffee", label: "Кофе", emoji: "☕", img: "/img/know_me/drink/coffee.webp" },
      { id: "tea", label: "Чай", emoji: "🍵", img: "/img/know_me/drink/tea.webp" },
      { id: "cocoa", label: "Какао", emoji: "🍫", img: "/img/know_me/drink/cocoa.webp" },
      { id: "smoothie", label: "Смузи", emoji: "🥤", img: "/img/know_me/drink/smoothie.webp" },
      { id: "juice", label: "Свежевыжатый сок", emoji: "🍊", img: "/img/know_me/drink/juice.webp" },
      { id: "matcha", label: "Матча", emoji: "🍵", img: "/img/know_me/drink/matcha.webp" },
      { id: "water", label: "Стакан воды с лимоном", emoji: "🍋", img: "/img/know_me/drink/water.webp" },
      { id: "workout", label: "Зарядка", emoji: "🏃", img: "/img/know_me/drink/workout.webp" },
      { id: "breakfast", label: "Сытный завтрак", emoji: "🍳", img: "/img/know_me/drink/breakfast.webp" },
      { id: "sleep", label: "Ещё поспать", emoji: "😴", img: "/img/know_me/drink/sleep.webp" },
    ] },
    { id: "dessert", title: "Десерт", self: "Какой десерт ты выберешь?", guess: "Какой десерт выберет {name}?", options: [
      { id: "tiramisu", label: "Тирамису", emoji: "🍰", img: "/img/know_me/dessert/tiramisu.webp" },
      { id: "cheesecake", label: "Чизкейк", emoji: "🍰", img: "/img/know_me/dessert/cheesecake.webp" },
      { id: "icecream", label: "Мороженое", emoji: "🍨", img: "/img/know_me/dessert/icecream.webp" },
      { id: "macarons", label: "Макарон", emoji: "🍬", img: "/img/know_me/dessert/macarons.webp" },
      { id: "napoleon", label: "Наполеон", emoji: "🥮", img: "/img/know_me/dessert/napoleon.webp" },
      { id: "eclair", label: "Эклеры", emoji: "🥐", img: "/img/know_me/dessert/eclair.webp" },
      { id: "donut", label: "Пончики", emoji: "🍩", img: "/img/know_me/dessert/donut.webp" },
      { id: "chocolate", label: "Шоколад", emoji: "🍫", img: "/img/know_me/dessert/chocolate.webp" },
      { id: "fruit", label: "Фрукты", emoji: "🍓", img: "/img/know_me/dessert/fruit.webp" },
      { id: "pancakes", label: "Блины со сгущёнкой", emoji: "🥞", img: "/img/know_me/dessert/pancakes.webp" },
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
