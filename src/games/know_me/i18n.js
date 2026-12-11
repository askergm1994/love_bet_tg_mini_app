// Переводы «Узнай меня» на английский, турецкий и грузинский.
// Русский — исходник в packs.js. Ключи: id темы и id варианта (как в packs.js).
// Если темы или варианта здесь нет — игрок увидит русский текст (тест покажет, чего не хватает).

// Марки машин на всех языках пишутся одинаково.
const CARS = { mustang: "Ford Mustang", lamborghini: "Lamborghini Huracán", ferrari: "Ferrari F8 Tributo", mazda: "Mazda CX-5",
  porsche: "Porsche 911", toyota: "Toyota Land Cruiser", tesla: "Tesla Model 3", mini: "Mini Cooper" };

const BASE = {
  en: {
    car: ["Car", "Which car would you choose?", "Which car would {name} choose?", {
      ...CARS, bmw: "BMW 5 Series", mercedes: "Mercedes-Benz E-Class" }],
    kitchen: ["Kitchen", "Which kitchen would you choose?", "Which kitchen would {name} choose?", {
      classic: "Classic with wooden fronts", scandi: "Bright Scandinavian", loft: "Loft with a brick wall", modern: "Modern minimalism",
      provence: "Provence", island: "Large with an island", dark: "Dark high-tech", retro: "1960s retro", japandi: "Japanese style",
      openair: "Outdoor summer kitchen" }],
    home: ["Dream home", "Where would you like to live?", "Where would {name} like to live?", {
      penthouse: "Penthouse downtown", country: "Country house", seaside: "Seaside villa", chalet: "Mountain chalet", townhouse: "Townhouse",
      cabin: "Cabin in the woods", castle: "Old mansion", boat: "House on the water", farm: "Farm with a garden",
      studio: "Cozy studio in the old town" }],
    trip: ["Vacation", "Where would you go on vacation?", "Where would {name} go on vacation?", {
      maldives: "Maldives", paris: "Paris", alps: "The Alps", tokyo: "Tokyo", dubai: "Dubai", baikal: "Lake Baikal", newyork: "New York",
      bali: "Bali", rome: "Rome", sochi: "Sochi" }],
    food: ["Dinner", "Which cuisine would you choose for dinner?", "What would {name} choose for dinner?", {
      italian: "Italian: pasta and pizza", japanese: "Japanese: sushi and rolls", georgian: "Georgian: khinkali", steak: "Steakhouse",
      burger: "Burgers", thai: "Thai: tom yum", russian: "Homemade Russian food", mexican: "Mexican: tacos", seafood: "Seafood",
      uzbek: "Uzbek: plov" }],
    date: ["Date", "Which date would you choose?", "Which date would {name} choose?", {
      cinema: "Movies", restaurant: "Dinner at a restaurant", picnic: "Picnic", concert: "Concert", skating: "Ice skating",
      bowling: "Bowling", walk: "Walk around the city", home: "Movie at home under a blanket", quest: "Escape room",
      balloon: "Hot air balloon ride" }],
    gift: ["Gift", "What gift would you like to get?", "What gift would {name} like to get?", {
      flowers: "Bouquet of flowers", jewelry: "Jewelry", perfume: "Perfume", gadget: "Gadget", spa: "Spa voucher", watch: "Watch",
      trip: "A trip", handmade: "Handmade gift", tickets: "Concert tickets", money: "Money in an envelope" }],
    pet: ["Pet", "What pet would you get?", "What pet would {name} get?", {
      dog: "Dog", cat: "Cat", parrot: "Parrot", rabbit: "Rabbit", hamster: "Hamster", turtle: "Turtle", fish: "Aquarium fish",
      horse: "Horse", ferret: "Ferret", none: "No one, just the two of us" }],
    drink: ["Morning", "How do you start your morning?", "How does {name} start the morning?", {
      coffee: "Coffee", tea: "Tea", cocoa: "Hot cocoa", smoothie: "Smoothie", juice: "Fresh juice", matcha: "Matcha",
      water: "Glass of water with lemon", workout: "Morning exercise", breakfast: "Hearty breakfast", sleep: "A bit more sleep" }],
    dessert: ["Dessert", "Which dessert would you choose?", "Which dessert would {name} choose?", {
      tiramisu: "Tiramisu", cheesecake: "Cheesecake", icecream: "Ice cream", macarons: "Macarons", napoleon: "Napoleon cake",
      eclair: "Éclairs", donut: "Donuts", chocolate: "Chocolate", fruit: "Fruit", pancakes: "Crepes with condensed milk" }],
  },
  tr: {
    car: ["Araba", "Hangi arabayı seçersin?", "{name} hangi arabayı seçer?", {
      ...CARS, bmw: "BMW 5 Serisi", mercedes: "Mercedes-Benz E-Serisi" }],
    kitchen: ["Mutfak", "Hangi mutfağı seçersin?", "{name} hangi mutfağı seçer?", {
      classic: "Ahşap kapaklı klasik", scandi: "Aydınlık İskandinav", loft: "Tuğla duvarlı loft", modern: "Modern minimalizm",
      provence: "Provence tarzı", island: "Adalı geniş mutfak", dark: "Koyu renkli hi-tech", retro: "60'lar retro", japandi: "Japon tarzı",
      openair: "Açık havada yazlık mutfak" }],
    home: ["Hayalindeki ev", "Nerede yaşamak istersin?", "{name} nerede yaşamak ister?", {
      penthouse: "Şehir merkezinde çatı katı", country: "Şehir dışında müstakil ev", seaside: "Deniz kenarında villa",
      chalet: "Dağlarda şale", townhouse: "Sıra ev", cabin: "Ormanda kulübe", castle: "Tarihi konak", boat: "Su üstünde ev",
      farm: "Bahçeli çiftlik", studio: "Eski şehirde şirin bir stüdyo daire" }],
    trip: ["Tatil", "Tatile nereye gidersin?", "{name} tatile nereye gider?", {
      maldives: "Maldivler", paris: "Paris", alps: "Alpler", tokyo: "Tokyo", dubai: "Dubai", baikal: "Baykal Gölü", newyork: "New York",
      bali: "Bali", rome: "Roma", sochi: "Soçi" }],
    food: ["Akşam yemeği", "Akşam yemeğinde hangi mutfağı seçersin?", "{name} akşam yemeğinde ne seçer?", {
      italian: "İtalyan: makarna ve pizza", japanese: "Japon: suşi ve roll", georgian: "Gürcü: hinkali", steak: "Steakhouse",
      burger: "Burger", thai: "Tayland: tom yum", russian: "Ev usulü Rus yemekleri", mexican: "Meksika: tako", seafood: "Deniz ürünleri",
      uzbek: "Özbek: pilav" }],
    date: ["Randevu", "Nasıl bir randevu seçersin?", "{name} nasıl bir randevu seçer?", {
      cinema: "Sinema", restaurant: "Restoranda akşam yemeği", picnic: "Piknik", concert: "Konser", skating: "Buz pateni",
      bowling: "Bowling", walk: "Şehirde yürüyüş", home: "Evde battaniye altında film", quest: "Kaçış odası",
      balloon: "Sıcak hava balonu turu" }],
    gift: ["Hediye", "Hangi hediyeyi almak istersin?", "{name} hangi hediyeyi almak ister?", {
      flowers: "Çiçek buketi", jewelry: "Takı", perfume: "Parfüm", gadget: "Elektronik cihaz", spa: "Spa hediye çeki", watch: "Saat",
      trip: "Seyahat", handmade: "El yapımı hediye", tickets: "Konser biletleri", money: "Zarfta para" }],
    pet: ["Evcil hayvan", "Hangi evcil hayvanı edinirsin?", "{name} hangi evcil hayvanı edinir?", {
      dog: "Köpek", cat: "Kedi", parrot: "Papağan", rabbit: "Tavşan", hamster: "Hamster", turtle: "Kaplumbağa", fish: "Akvaryum balıkları",
      horse: "At", ferret: "Gelincik", none: "Kimse, sadece ikimiz" }],
    drink: ["Sabah", "Sabaha neyle başlarsın?", "{name} sabaha neyle başlar?", {
      coffee: "Kahve", tea: "Çay", cocoa: "Sıcak kakao", smoothie: "Smoothie", juice: "Taze sıkılmış meyve suyu", matcha: "Matcha",
      water: "Limonlu bir bardak su", workout: "Sabah egzersizi", breakfast: "Doyurucu kahvaltı", sleep: "Biraz daha uyumak" }],
    dessert: ["Tatlı", "Hangi tatlıyı seçersin?", "{name} hangi tatlıyı seçer?", {
      tiramisu: "Tiramisu", cheesecake: "Cheesecake", icecream: "Dondurma", macarons: "Makaron", napoleon: "Napolyon pastası",
      eclair: "Ekler", donut: "Donut", chocolate: "Çikolata", fruit: "Meyve", pancakes: "Yoğunlaştırılmış sütlü krep" }],
  },
  ka: {
    car: ["ავტომობილი", "რომელ ავტომობილს აირჩევ?", "რომელ ავტომობილს აირჩევს {name}?", {
      ...CARS, bmw: "BMW 5 სერია", mercedes: "Mercedes-Benz E-კლასი" }],
    kitchen: ["სამზარეულო", "როგორ სამზარეულოს აირჩევ?", "როგორ სამზარეულოს აირჩევს {name}?", {
      classic: "კლასიკური, ხის ფასადებით", scandi: "ნათელი სკანდინავიური", loft: "ლოფტი აგურის კედლით", modern: "თანამედროვე მინიმალიზმი",
      provence: "პროვანსი", island: "დიდი, კუნძულით", dark: "მუქი, ჰაი-ტეკის სტილში", retro: "60-იანების რეტრო", japandi: "იაპონური სტილი",
      openair: "საზაფხულო სამზარეულო ეზოში" }],
    home: ["ოცნების სახლი", "სად გინდა ცხოვრება?", "სად იცხოვრებდა სიამოვნებით {name}?", {
      penthouse: "პენტჰაუსი ცენტრში", country: "საგარეუბნო სახლი", seaside: "ვილა ზღვასთან", chalet: "შალე მთებში", townhouse: "თაუნჰაუსი",
      cabin: "სახლი ტყეში", castle: "ძველებური სასახლე", boat: "სახლი წყალზე", farm: "ფერმა ბაღით", studio: "მყუდრო სტუდიო ძველ ქალაქში" }],
    trip: ["შვებულება", "სად წახვალ შვებულებაში?", "სად წავა შვებულებაში {name}?", {
      maldives: "მალდივები", paris: "პარიზი", alps: "ალპები", tokyo: "ტოკიო", dubai: "დუბაი", baikal: "ბაიკალი", newyork: "ნიუ-იორკი",
      bali: "ბალი", rome: "რომი", sochi: "სოჭი" }],
    food: ["ვახშამი", "რომელ სამზარეულოს აირჩევ ვახშმად?", "რას აირჩევს ვახშმად {name}?", {
      italian: "იტალიური: პასტა და პიცა", japanese: "იაპონური: სუში და როლები", georgian: "ქართული: ხინკალი", steak: "სტეიკჰაუსი",
      burger: "ბურგერები", thai: "ტაილანდური: ტომ იამი", russian: "რუსული საშინაო კერძები", mexican: "მექსიკური: ტაკო",
      seafood: "ზღვის პროდუქტები", uzbek: "უზბეკური: ფლავი" }],
    date: ["პაემანი", "როგორ პაემანს აირჩევ?", "როგორ პაემანს აირჩევს {name}?", {
      cinema: "კინო", restaurant: "ვახშამი რესტორანში", picnic: "პიკნიკი", concert: "კონცერტი", skating: "ციგურაობა", bowling: "ბოულინგი",
      walk: "გასეირნება ქალაქში", home: "ფილმი სახლში, პლედის ქვეშ", quest: "ქვესთ-ოთახი", balloon: "ფრენა საჰაერო ბურთით" }],
    gift: ["საჩუქარი", "რა საჩუქარი გინდა მიიღო?", "რა საჩუქარს ისურვებდა {name}?", {
      flowers: "ყვავილების თაიგული", jewelry: "სამკაული", perfume: "სუნამო", gadget: "გაჯეტი", spa: "სპა-სერტიფიკატი", watch: "საათი",
      trip: "მოგზაურობა", handmade: "ხელნაკეთი საჩუქარი", tickets: "კონცერტის ბილეთები", money: "ფული კონვერტში" }],
    pet: ["შინაური ცხოველი", "რომელ შინაურ ცხოველს იყოლიებ?", "რომელ შინაურ ცხოველს იყოლიებს {name}?", {
      dog: "ძაღლი", cat: "კატა", parrot: "თუთიყუში", rabbit: "კურდღელი", hamster: "ზაზუნა", turtle: "კუ", fish: "აკვარიუმის თევზები",
      horse: "ცხენი", ferret: "ფერეტი", none: "არავინ, მხოლოდ ჩვენ ორნი" }],
    drink: ["დილა", "რით დაიწყებ დილას?", "რით დაიწყებს დილას {name}?", {
      coffee: "ყავა", tea: "ჩაი", cocoa: "კაკაო", smoothie: "სმუზი", juice: "ახალგამოწურული წვენი", matcha: "მაჩა",
      water: "ჭიქა წყალი ლიმონით", workout: "დილის ვარჯიში", breakfast: "ნოყიერი საუზმე", sleep: "კიდევ ცოტა ძილი" }],
    dessert: ["დესერტი", "რომელ დესერტს აირჩევ?", "რომელ დესერტს აირჩევს {name}?", {
      tiramisu: "ტირამისუ", cheesecake: "ჩიზქეიქი", icecream: "ნაყინი", macarons: "მაკარონი", napoleon: "ნაპოლეონი", eclair: "ეკლერები",
      donut: "პონჩიკები", chocolate: "შოკოლადი", fruit: "ხილი", pancakes: "ბლინები შესქელებული რძით" }],
  },
};

// Набор 2 — пока заглушка (как и в packs.js): переводим только названия тем.
const PACK2 = {
  en: { titles: ["Season", "Sport", "Movie", "Music", "Fruit", "Color", "Transport", "Day off", "Flowers", "Snack"],
        self: "{title}: what would you choose? (placeholder)", guess: "{title}: what would {name} choose? (placeholder)",
        number: ["How many minutes are you ready to wait for your partner if they're late? (placeholder)", "How many minutes is {name} ready to wait if you're late? (placeholder)"] },
  tr: { titles: ["Mevsim", "Spor", "Film", "Müzik", "Meyve", "Renk", "Ulaşım", "Tatil günü", "Çiçekler", "Atıştırmalık"],
        self: "{title}: ne seçersin? (taslak)", guess: "{title}: {name} ne seçer? (taslak)",
        number: ["Partnerin geç kalırsa kaç dakika beklemeye hazırsın? (taslak)", "Geç kalırsan {name} kaç dakika beklemeye hazır? (taslak)"] },
  ka: { titles: ["სეზონი", "სპორტი", "ფილმი", "მუსიკა", "ხილი", "ფერი", "ტრანსპორტი", "დასვენების დღე", "ყვავილები", "წასახემსებელი"],
        self: "{title}: რას აირჩევ? (დროებითი)", guess: "{title}: რას აირჩევს {name}? (დროებითი)",
        number: ["რამდენ წუთს დაელოდები პარტნიორს, თუ დააგვიანებს? (დროებითი)", "რამდენ წუთს დაგელოდება {name}, თუ დააგვიანებ? (დროებითი)"] },
};

export const TEXTS = {
  ru: { partner: "партнёр" },
  en: { partner: "your partner", title: "Know Me", description: "10 “what would you choose” questions. First each of you answers about yourself, then guesses your partner's choice.",
        packs: { base: "Base set", pack2: "Set 2" },
        number: ["How many countries would you like to visit in your life?", "How many countries would {name} like to visit in their life?"] },
  tr: { partner: "partnerin", title: "Beni Tanı", description: "10 “hangisini seçersin” sorusu. Önce her biriniz kendinizle ilgili cevap verir, sonra partnerinizin seçimini tahmin eder.",
        packs: { base: "Temel set", pack2: "Set 2" },
        number: ["Hayatın boyunca kaç ülke gezmek istersin?", "{name} hayatı boyunca kaç ülke gezmek ister?"] },
  ka: { partner: "პარტნიორი", title: "გამიცანი", description: "10 კითხვა „რას აირჩევდი“. ჯერ თითოეული პასუხობს საკუთარ თავზე, შემდეგ კი გამოიცნობს პარტნიორის არჩევანს.",
        packs: { base: "საბაზისო ნაკრები", pack2: "ნაკრები 2" },
        number: ["რამდენი ქვეყნის მონახულება გინდა ცხოვრებაში?", "რამდენ ქვეყანას მოინახულებდა ცხოვრებაში {name}?"] },
};

// Перевод темы: { title, self, guess, options: { id: label } } или null.
export function questionText(lang, packId, q, index) {
  if (packId === "base") {
    const row = BASE[lang] && BASE[lang][q.id];
    return row ? { title: row[0], self: row[1], guess: row[2], options: row[3] } : null;
  }
  if (packId === "pack2" && PACK2[lang]) {
    const p = PACK2[lang], title = p.titles[index];
    if (!title) return null;
    const options = Object.fromEntries(q.options.map((o, j) => [o.id, `${title} ${j + 1}`]));
    return { title, self: p.self.replace("{title}", title), guess: p.guess.replace("{title}", title), options };
  }
  return null;
}

export function numberText(lang, packId) {
  if (packId === "pack2" && PACK2[lang]) return PACK2[lang].number;
  if (packId === "base" && TEXTS[lang] && TEXTS[lang].number) return TEXTS[lang].number;
  return null;
}
