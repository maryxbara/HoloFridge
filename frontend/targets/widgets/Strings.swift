// Widget copy (S12). Mirrors src/widgets/phone/copy.ts: one table per app
// locale, unknown locales fall back to EN. One sentence, no exclamation marks.

import Foundation

struct WidgetCopy {
    let fridgeEmpty: String
    let fridgeCount: (Int) -> String
    let shoppingEmpty: String
    let shoppingLeft: (Int) -> String
    let kcalSetTarget: String
    let kcalLeft: (Int) -> String
    let kcalEaten: (Int) -> String
    let kcalLocked: String
    let signedOut: String
    let updatedAgo: (Int) -> String
    let days: (Int) -> String
    let titleFridge: String
    let titleShopping: String
    let titleKcal: String

    /// East Slavic (uk/ru): 1, 21, 31… → one; 2–4, 22–24… → few; rest → many.
    static func uaPlural(_ n: Int, _ one: String, _ few: String, _ many: String) -> String {
        let m10 = n % 10, m100 = n % 100
        if m10 == 1 && m100 != 11 { return one }
        if (2...4).contains(m10) && !(12...14).contains(m100) { return few }
        return many
    }

    /// Lithuanian: 1, 21, 31… → one; 2–9, 22–29… → few; 10–20, 30, 40… → many.
    static func ltPlural(_ n: Int, _ one: String, _ few: String, _ many: String) -> String {
        let m10 = n % 10, m100 = n % 100
        if m10 == 1 && !(11...19).contains(m100) { return one }
        if m10 >= 2 && !(11...19).contains(m100) { return few }
        return many
    }

    /// Polish: only 1 → one; 2–4, 22–24… → few; rest (incl. 21) → many.
    static func plPlural(_ n: Int, _ one: String, _ few: String, _ many: String) -> String {
        let m10 = n % 10, m100 = n % 100
        if n == 1 { return one }
        if (2...4).contains(m10) && !(12...14).contains(m100) { return few }
        return many
    }

    /// Romanian: 1 → one; 0, 2–19, 101–119… → few; 20+ → many (takes "de").
    static func roPlural(_ n: Int, _ one: String, _ few: String, _ many: String) -> String {
        let m100 = n % 100
        if n == 1 { return one }
        if n == 0 || (1...19).contains(m100) { return few }
        return many
    }

    static let en = WidgetCopy(
        fridgeEmpty: "Nothing expiring. Enjoy.",
        fridgeCount: { "\($0) expiring soon" },
        shoppingEmpty: "List is empty.",
        shoppingLeft: { $0 == 1 ? "1 item left" : "\($0) items left" },
        kcalSetTarget: "Set a target",
        kcalLeft: { "\($0) kcal left" },
        kcalEaten: { "\($0) kcal eaten" },
        kcalLocked: "Part of Standard",
        signedOut: "Sign in to see your fridge.",
        updatedAgo: { "updated \($0) h ago" },
        days: { d in d < 0 ? "expired" : d == 0 ? "today" : d == 1 ? "1 day" : "\(d) days" },
        titleFridge: "Fridge",
        titleShopping: "Shopping",
        titleKcal: "Today"
    )

    static let ua = WidgetCopy(
        fridgeEmpty: "Нічого не псується. Смакуйте.",
        fridgeCount: { "\($0) скоро зіпсується" },
        shoppingEmpty: "Список порожній.",
        shoppingLeft: { "\($0) \(uaPlural($0, "позиція", "позиції", "позицій")) залишилось" },
        kcalSetTarget: "Задайте ціль",
        kcalLeft: { "Залишилось \($0) ккал" },
        kcalEaten: { "З'їдено \($0) ккал" },
        kcalLocked: "Частина плану Standard",
        signedOut: "Увійдіть, щоб побачити холодильник.",
        updatedAgo: { "оновлено \($0) год тому" },
        days: { d in d < 0 ? "прострочено" : d == 0 ? "сьогодні" : d == 1 ? "завтра" : "\(d) \(uaPlural(d, "день", "дні", "днів"))" },
        titleFridge: "Холодильник",
        titleShopping: "Покупки",
        titleKcal: "Сьогодні"
    )

    static let ru = WidgetCopy(
        fridgeEmpty: "Ничего не портится. Наслаждайтесь.",
        fridgeCount: { "Скоро испортится: \($0)" },
        shoppingEmpty: "Список пуст.",
        shoppingLeft: { "Осталось \($0) \(uaPlural($0, "позиция", "позиции", "позиций"))" },
        kcalSetTarget: "Задайте цель",
        kcalLeft: { "Осталось \($0) ккал" },
        kcalEaten: { "Съедено \($0) ккал" },
        kcalLocked: "Часть плана Standard",
        signedOut: "Войдите, чтобы увидеть холодильник.",
        updatedAgo: { "обновлено \($0) ч назад" },
        days: { d in d < 0 ? "просрочено" : d == 0 ? "сегодня" : d == 1 ? "завтра" : "\(d) \(uaPlural(d, "день", "дня", "дней"))" },
        titleFridge: "Холодильник",
        titleShopping: "Покупки",
        titleKcal: "Сегодня"
    )

    static let lt = WidgetCopy(
        fridgeEmpty: "Niekas negenda. Skanaus.",
        fridgeCount: { "\($0) netrukus suges" },
        shoppingEmpty: "Sąrašas tuščias.",
        shoppingLeft: { "Liko \($0) \(ltPlural($0, "prekė", "prekės", "prekių"))" },
        kcalSetTarget: "Nustatykite tikslą",
        kcalLeft: { "Liko \($0) kcal" },
        kcalEaten: { "Suvalgyta \($0) kcal" },
        kcalLocked: "Dalis plano Standard",
        signedOut: "Prisijunkite, kad matytumėte šaldytuvą.",
        updatedAgo: { "atnaujinta prieš \($0) val." },
        days: { d in d < 0 ? "pasibaigė" : d == 0 ? "šiandien" : d == 1 ? "rytoj" : "\(d) \(ltPlural(d, "diena", "dienos", "dienų"))" },
        titleFridge: "Šaldytuvas",
        titleShopping: "Pirkiniai",
        titleKcal: "Šiandien"
    )

    static let pl = WidgetCopy(
        fridgeEmpty: "Nic się nie psuje. Smacznego.",
        fridgeCount: { "Wkrótce się zepsuje: \($0)" },
        shoppingEmpty: "Lista jest pusta.",
        shoppingLeft: { "\($0) \(plPlural($0, "pozycja", "pozycje", "pozycji")) do kupienia" },
        kcalSetTarget: "Ustaw cel",
        kcalLeft: { "Zostało \($0) kcal" },
        kcalEaten: { "Zjedzono \($0) kcal" },
        kcalLocked: "Część planu Standard",
        signedOut: "Zaloguj się, aby zobaczyć lodówkę.",
        updatedAgo: { "zaktualizowano \($0) godz. temu" },
        days: { d in d < 0 ? "po terminie" : d == 0 ? "dziś" : d == 1 ? "jutro" : "\(d) \(plPlural(d, "dzień", "dni", "dni"))" },
        titleFridge: "Lodówka",
        titleShopping: "Zakupy",
        titleKcal: "Dziś"
    )

    static let de = WidgetCopy(
        fridgeEmpty: "Nichts läuft ab. Guten Appetit.",
        fridgeCount: { $0 == 1 ? "1 läuft bald ab" : "\($0) laufen bald ab" },
        shoppingEmpty: "Liste ist leer.",
        shoppingLeft: { "Noch \($0) Artikel" },
        kcalSetTarget: "Ziel festlegen",
        kcalLeft: { "Noch \($0) kcal" },
        kcalEaten: { "\($0) kcal gegessen" },
        kcalLocked: "Teil von Standard",
        signedOut: "Melde dich an, um deinen Kühlschrank zu sehen.",
        updatedAgo: { "vor \($0) Std. aktualisiert" },
        days: { d in d < 0 ? "abgelaufen" : d == 0 ? "heute" : d == 1 ? "morgen" : "\(d) Tage" },
        titleFridge: "Kühlschrank",
        titleShopping: "Einkauf",
        titleKcal: "Heute"
    )

    static let fr = WidgetCopy(
        fridgeEmpty: "Rien ne périme. Régale-toi.",
        fridgeCount: { $0 == 1 ? "1 périme bientôt" : "\($0) périment bientôt" },
        shoppingEmpty: "La liste est vide.",
        shoppingLeft: { $0 == 1 ? "1 article restant" : "\($0) articles restants" },
        kcalSetTarget: "Définir un objectif",
        kcalLeft: { "\($0) kcal restantes" },
        kcalEaten: { "\($0) kcal consommées" },
        kcalLocked: "Inclus dans Standard",
        signedOut: "Connecte-toi pour voir ton frigo.",
        updatedAgo: { "mis à jour il y a \($0) h" },
        days: { d in d < 0 ? "périmé" : d == 0 ? "aujourd'hui" : d == 1 ? "demain" : "\(d) jours" },
        titleFridge: "Frigo",
        titleShopping: "Courses",
        titleKcal: "Aujourd'hui"
    )

    static let es = WidgetCopy(
        fridgeEmpty: "Nada por caducar, disfruta.",
        fridgeCount: { "\($0) por caducar" },
        shoppingEmpty: "La lista está vacía.",
        shoppingLeft: { $0 == 1 ? "Queda 1" : "Quedan \($0)" },
        kcalSetTarget: "Fija un objetivo",
        kcalLeft: { "Quedan \($0) kcal" },
        kcalEaten: { "\($0) kcal comidas" },
        kcalLocked: "Incluido en Estándar",
        signedOut: "Inicia sesión para ver tu nevera.",
        updatedAgo: { "hace \($0) h" },
        days: { d in d < 0 ? "caducado" : d == 0 ? "hoy" : d == 1 ? "mañana" : "\(d) días" },
        titleFridge: "Nevera",
        titleShopping: "Compra",
        titleKcal: "Hoy"
    )

    static let it = WidgetCopy(
        fridgeEmpty: "Niente in scadenza. Buon appetito.",
        fridgeCount: { "\($0) in scadenza" },
        shoppingEmpty: "La lista è vuota.",
        shoppingLeft: { $0 == 1 ? "Manca 1 articolo" : "Mancano \($0) articoli" },
        kcalSetTarget: "Imposta un obiettivo",
        kcalLeft: { "\($0) kcal rimaste" },
        kcalEaten: { "\($0) kcal mangiate" },
        kcalLocked: "Incluso in Standard",
        signedOut: "Accedi per vedere il tuo frigo.",
        updatedAgo: { "aggiornato \($0) h fa" },
        days: { d in d < 0 ? "scaduto" : d == 0 ? "oggi" : d == 1 ? "domani" : "\(d) giorni" },
        titleFridge: "Frigo",
        titleShopping: "Spesa",
        titleKcal: "Oggi"
    )

    // European Portuguese, matching the app's pt.json ("frigorífico", "iniciar sessão").
    static let pt = WidgetCopy(
        fridgeEmpty: "Nada a expirar. Bom apetite.",
        fridgeCount: { $0 == 1 ? "1 a expirar em breve" : "\($0) a expirar em breve" },
        shoppingEmpty: "A lista está vazia.",
        shoppingLeft: { $0 == 1 ? "Falta 1 item" : "Faltam \($0) itens" },
        kcalSetTarget: "Define um objetivo",
        kcalLeft: { "Restam \($0) kcal" },
        kcalEaten: { "\($0) kcal consumidas" },
        kcalLocked: "Incluído no Standard",
        signedOut: "Inicia sessão para ver o teu frigorífico.",
        updatedAgo: { "atualizado há \($0) h" },
        days: { d in d < 0 ? "expirado" : d == 0 ? "hoje" : d == 1 ? "amanhã" : "\(d) dias" },
        titleFridge: "Frigorífico",
        titleShopping: "Compras",
        titleKcal: "Hoje"
    )

    static let nl = WidgetCopy(
        fridgeEmpty: "Niets verloopt. Eet smakelijk.",
        fridgeCount: { $0 == 1 ? "1 verloopt binnenkort" : "\($0) verlopen binnenkort" },
        shoppingEmpty: "Lijst is leeg.",
        shoppingLeft: { $0 == 1 ? "Nog 1 artikel" : "Nog \($0) artikelen" },
        kcalSetTarget: "Stel een doel in",
        kcalLeft: { "Nog \($0) kcal" },
        kcalEaten: { "\($0) kcal gegeten" },
        kcalLocked: "Onderdeel van Standard",
        signedOut: "Log in om je koelkast te zien.",
        updatedAgo: { "\($0) u geleden bijgewerkt" },
        days: { d in d < 0 ? "verlopen" : d == 0 ? "vandaag" : d == 1 ? "morgen" : "\(d) dagen" },
        titleFridge: "Koelkast",
        titleShopping: "Boodschappen",
        titleKcal: "Vandaag"
    )

    static let sv = WidgetCopy(
        fridgeEmpty: "Inget går ut. Smaklig måltid.",
        fridgeCount: { "\($0) går snart ut" },
        shoppingEmpty: "Listan är tom.",
        shoppingLeft: { $0 == 1 ? "1 vara kvar" : "\($0) varor kvar" },
        kcalSetTarget: "Sätt ett mål",
        kcalLeft: { "\($0) kcal kvar" },
        kcalEaten: { "\($0) kcal ätna" },
        kcalLocked: "Ingår i Standard",
        signedOut: "Logga in för att se ditt kylskåp.",
        updatedAgo: { "uppdaterad för \($0) h sedan" },
        days: { d in d < 0 ? "utgången" : d == 0 ? "i dag" : d == 1 ? "i morgon" : "\(d) dagar" },
        titleFridge: "Kylskåp",
        titleShopping: "Inköp",
        titleKcal: "I dag"
    )

    static let da = WidgetCopy(
        fridgeEmpty: "Intet udløber. Velbekomme.",
        fridgeCount: { "\($0) udløber snart" },
        shoppingEmpty: "Listen er tom.",
        shoppingLeft: { $0 == 1 ? "1 vare tilbage" : "\($0) varer tilbage" },
        kcalSetTarget: "Sæt et mål",
        kcalLeft: { "\($0) kcal tilbage" },
        kcalEaten: { "\($0) kcal spist" },
        kcalLocked: "Del af Standard",
        signedOut: "Log ind for at se dit køleskab.",
        updatedAgo: { "opdateret for \($0) t siden" },
        days: { d in d < 0 ? "udløbet" : d == 0 ? "i dag" : d == 1 ? "i morgen" : "\(d) dage" },
        titleFridge: "Køleskab",
        titleShopping: "Indkøb",
        titleKcal: "I dag"
    )

    static let fi = WidgetCopy(
        fridgeEmpty: "Mikään ei vanhene. Hyvää ruokahalua.",
        fridgeCount: { "\($0) vanhenee pian" },
        shoppingEmpty: "Lista on tyhjä.",
        shoppingLeft: { $0 == 1 ? "1 tuote jäljellä" : "\($0) tuotetta jäljellä" },
        kcalSetTarget: "Aseta tavoite",
        kcalLeft: { "\($0) kcal jäljellä" },
        kcalEaten: { "\($0) kcal syöty" },
        kcalLocked: "Sisältyy Standardiin",
        signedOut: "Kirjaudu sisään nähdäksesi jääkaappisi.",
        updatedAgo: { "päivitetty \($0) h sitten" },
        days: { d in d < 0 ? "vanhentunut" : d == 0 ? "tänään" : d == 1 ? "huomenna" : "\(d) päivää" },
        titleFridge: "Jääkaappi",
        titleShopping: "Ostokset",
        titleKcal: "Tänään"
    )

    static let ro = WidgetCopy(
        fridgeEmpty: "Nimic nu expiră. Poftă bună.",
        fridgeCount: { "\($0) expiră curând" },
        shoppingEmpty: "Lista este goală.",
        shoppingLeft: { n in roPlural(n, "Mai e 1 articol", "Mai sunt \(n) articole", "Mai sunt \(n) de articole") },
        kcalSetTarget: "Setează un obiectiv",
        kcalLeft: { "\($0) kcal rămase" },
        kcalEaten: { "\($0) kcal consumate" },
        kcalLocked: "Inclus în Standard",
        signedOut: "Autentifică-te ca să-ți vezi frigiderul.",
        updatedAgo: { "actualizat acum \($0) h" },
        days: { d in d < 0 ? "expirat" : d == 0 ? "azi" : d == 1 ? "mâine" : roPlural(d, "1 zi", "\(d) zile", "\(d) de zile") },
        titleFridge: "Frigider",
        titleShopping: "Cumpărături",
        titleKcal: "Azi"
    )

    static func `for`(_ locale: String) -> WidgetCopy {
        let lower = locale.lowercased()
        let base = lower.split(whereSeparator: { $0 == "-" || $0 == "_" }).first.map(String.init) ?? lower
        switch base {
        case "ua", "uk": return ua
        case "ru": return ru
        case "lt": return lt
        case "pl": return pl
        case "de": return de
        case "fr": return fr
        case "es": return es
        case "it": return it
        case "pt": return pt
        case "nl": return nl
        case "sv": return sv
        case "da": return da
        case "fi": return fi
        case "ro": return ro
        default: return en
        }
    }
}

// MARK: Strings added for the mockup widgets (13 Oct, docs/widgets for phone).
// Mirrors `ExtraTable` in src/widgets/phone/copy.ts. EN and UA are written;
// every other locale falls back to EN until translated (needs_translation).

struct WidgetExtra {
    let titleUseSoon: String
    let ofProducts: (Int) -> String
    let titleMeals: String
    let slotBreakfast: String
    let slotLunch: String
    let slotDinner: String
    let noPlan: String
    let planLocked: String
    let titleShoppingList: String
    let leftToBuy: (Int) -> String
    let add: String
    let titleToday: String
    let greetingMorning: String
    let greetingAfternoon: String
    let greetingEvening: String
    let kcalOf: (Int, Int) -> String
    let ofTarget: (Int) -> String
    let macros: (Int, Int, Int) -> String
    let inFridge: (Int) -> String
    let useSoonChip: (Int) -> String
    let holoFirst: (String) -> String
    let photoMeal: String
    let meal: String
    let scan: String
    let sayIt: String
    let list: String
    let titleWeek: String
    let usedInTime: String
    let weekEmpty: String
    let titleQuick: String
    let moreThisWeek: (Int) -> String
    let kcal: String

    /// 1400 → "1 400" with a narrow no-break space, as the mockups write it.
    static func number(_ n: Int) -> String {
        let f = NumberFormatter()
        f.numberStyle = .decimal
        f.groupingSeparator = "\u{202F}"
        f.usesGroupingSeparator = true
        return f.string(from: NSNumber(value: n)) ?? "\(n)"
    }

    static let en = WidgetExtra(
        titleUseSoon: "Use soon",
        ofProducts: { $0 == 1 ? "of 1 product" : "of \($0) products" },
        titleMeals: "Today's meals",
        slotBreakfast: "Breakfast",
        slotLunch: "Lunch",
        slotDinner: "Dinner",
        noPlan: "No plan for today yet.",
        planLocked: "Part of Premium",
        titleShoppingList: "Shopping list",
        leftToBuy: { $0 == 1 ? "1 left to buy" : "\($0) left to buy" },
        add: "Add",
        titleToday: "Today with Holo",
        greetingMorning: "Good morning",
        greetingAfternoon: "Good afternoon",
        greetingEvening: "Good evening",
        kcalOf: { "\(number($0)) of \(number($1))" },
        ofTarget: { "of \(number($0))" },
        macros: { "P \($0) · C \($1) · F \($2)" },
        inFridge: { "\($0) in fridge" },
        useSoonChip: { "\($0) use soon" },
        holoFirst: { "\($0) first today." },
        photoMeal: "Photo meal",
        meal: "Meal",
        scan: "Scan",
        sayIt: "Say it",
        list: "List",
        titleWeek: "This week",
        usedInTime: "used in time",
        weekEmpty: "Nothing handled yet this week.",
        titleQuick: "Quick add",
        moreThisWeek: { "+\($0) more this week" },
        kcal: "kcal"
    )

    static let ua = WidgetExtra(
        titleUseSoon: "Використати скоро",
        ofProducts: { "з \($0) \(WidgetCopy.uaPlural($0, "продукту", "продуктів", "продуктів"))" },
        titleMeals: "Страви на сьогодні",
        slotBreakfast: "Сніданок",
        slotLunch: "Обід",
        slotDinner: "Вечеря",
        noPlan: "Плану на сьогодні ще немає.",
        planLocked: "Частина плану Premium",
        titleShoppingList: "Список покупок",
        leftToBuy: { "Залишилось купити \($0) \(WidgetCopy.uaPlural($0, "позиція", "позиції", "позицій"))" },
        add: "Додати",
        titleToday: "Сьогодні з Holo",
        greetingMorning: "Доброго ранку",
        greetingAfternoon: "Доброго дня",
        greetingEvening: "Доброго вечора",
        kcalOf: { "\(number($0)) з \(number($1))" },
        ofTarget: { "з \(number($0))" },
        macros: { "Б \($0) · В \($1) · Ж \($2)" },
        inFridge: { "\($0) у холодильнику" },
        useSoonChip: { "\($0) використати скоро" },
        holoFirst: { "Сьогодні спочатку \($0)." },
        photoMeal: "Фото страви",
        meal: "Страва",
        scan: "Сканувати",
        sayIt: "Сказати",
        list: "Список",
        titleWeek: "Цей тиждень",
        usedInTime: "використано вчасно",
        weekEmpty: "Цього тижня ще нічого не оброблено.",
        titleQuick: "Швидко додати",
        moreThisWeek: { "+\($0) ще цього тижня" },
        kcal: "ккал"
    )

    static func `for`(_ locale: String) -> WidgetExtra {
        let lower = locale.lowercased()
        let base = lower.split(whereSeparator: { $0 == "-" || $0 == "_" }).first.map(String.init) ?? lower
        switch base {
        case "ua", "uk": return ua
        default: return en
        }
    }

    /// Morning until 12, afternoon until 18, evening after; the name is optional.
    func greeting(hour: Int, firstName: String) -> String {
        let base = hour < 12 ? greetingMorning : hour < 18 ? greetingAfternoon : greetingEvening
        return firstName.isEmpty ? base : "\(base), \(firstName)"
    }

    func slot(_ key: String) -> String {
        switch key {
        case "breakfast": return slotBreakfast
        case "lunch": return slotLunch
        default: return slotDinner
        }
    }
}
