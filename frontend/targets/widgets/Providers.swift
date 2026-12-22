// Timeline providers (S12, B5.15): one entry now, one at updatedAt + 6 h marked
// stale. Reloads come from the app after each snapshot write (coalesced 60 s);
// the stale entry covers a phone that was not opened. The "Today with Holo"
// card reads four snapshots at once, so its entry carries all of them.

import WidgetKit

struct FridgeEntry: TimelineEntry {
    let date: Date
    let snapshot: FridgeSnapshot?
    let stale: Bool
}

struct ShoppingEntry: TimelineEntry {
    let date: Date
    let snapshot: ShoppingSnapshot?
    let stale: Bool
}

struct KcalEntry: TimelineEntry {
    let date: Date
    let snapshot: KcalSnapshot?
    let stale: Bool
}

struct MealsEntry: TimelineEntry {
    let date: Date
    let snapshot: MealsSnapshot?
    let stale: Bool
}

struct WeekEntry: TimelineEntry {
    let date: Date
    let snapshot: WeekSnapshot?
    let stale: Bool
}

struct ProfileEntry: TimelineEntry {
    let date: Date
    let snapshot: ProfileSnapshot?
    let stale: Bool
}

struct TodayEntry: TimelineEntry {
    let date: Date
    let profile: ProfileSnapshot?
    let kcal: KcalSnapshot?
    let fridge: FridgeSnapshot?
    let meals: MealsSnapshot?
    let stale: Bool
}

private func staleDate(_ updatedAt: String?) -> Date {
    if let s = updatedAt, let d = HoloSnapshot.date(s) { return d.addingTimeInterval(HoloSnapshot.staleAfter) }
    return Date().addingTimeInterval(HoloSnapshot.staleAfter)
}

/// Two entries: now, and the stale flip. Every single-snapshot provider is this.
private func twoEntries<E>(_ updatedAt: String?, _ make: (Date, Bool) -> E) -> Timeline<E> {
    let now = Date()
    let later = max(staleDate(updatedAt), now.addingTimeInterval(60))
    return Timeline(entries: [make(now, false), make(later, true)], policy: .atEnd)
}

// MARK: Sample data for the gallery (placeholder / preview), never shown to a signed-in person.

enum Sample {
    static let fridge = FridgeSnapshot(v: 2, updatedAt: "", locale: "en", expiring3d: 4, total: 46, top: [
        .init(name: "Feta", daysLeft: 0, emoji: "🧀"), .init(name: "Milk", daysLeft: 1, emoji: "🥛"), .init(name: "Spinach", daysLeft: 2, emoji: "🥬"),
    ], showDetails: true, signedOut: false)
    static let shopping = ShoppingSnapshot(v: 2, updatedAt: "", locale: "en", itemsLeft: 3, first: [
        .init(id: nil, name: "Salmon", checked: false), .init(id: nil, name: "Spinach", checked: false), .init(id: nil, name: "Lemons", checked: true), .init(id: nil, name: "Greek yogurt", checked: false),
    ], showDetails: true, signedOut: false, listId: nil, owner: nil)
    static let kcal = KcalSnapshot(v: 2, updatedAt: "", locale: "en", eaten: 500, target: 1400, remaining: 900, protein: 13, carbs: 93, fat: 9, tier: "standard", signedOut: false)
    static let meals = MealsSnapshot(v: 2, updatedAt: "", locale: "en", slots: [
        .init(slot: "breakfast", title: "Spinach eggs", kcal: 449, photo: nil, active: false),
        .init(slot: "lunch", title: "Warm potato salad", kcal: 244, photo: nil, active: false),
        .init(slot: "dinner", title: "Chinese cabbage stir-fry", kcal: 400, photo: nil, active: true),
    ], tier: "premium", signedOut: false)
    static let week = WeekSnapshot(v: 2, updatedAt: "", locale: "en", usedPct: 82, bars: [3, 5, 2, 6, 4, 7, 3], signedOut: false)
    static let profile = ProfileSnapshot(v: 2, updatedAt: "", locale: "en", firstName: "Mariia", tier: "premium", signedOut: false)
    static let rhythmState = RhythmSnapshot.State(
        mood: "calm", word: "Calm", line: "One item ends soon. Holo has an idea.", done: 2, count: "2 of 3",
        status: "One more and Holo glows.",
        steps: [.init(done: true, label: "Look inside, Done"), .init(done: true, label: "Rescue one item, Done"), .init(done: false, label: "Evening check-in")]
    )
    static let rhythm = RhythmSnapshot(
        v: 2, updatedAt: "", locale: "en", owner: "",
        copy: .init(title: "Today", question: "How did tonight go?", cooked: "Cooked", ateOut: "Ate out", skipped: "Skipped", noted: "Noted."),
        entries: [.init(at: "", day: "", checkin: "open", checkinAt: nil, state: rhythmState, answered: nil)],
        showDetails: true, signedOut: false
    )
}

// MARK: Holo's mood, today's rituals, tonight's check-in

struct RhythmEntry: TimelineEntry {
    let date: Date
    let snapshot: RhythmSnapshot?
    let moment: RhythmSnapshot.Moment?
    /// Tonight was answered from the widget and the app has not picked it up yet.
    let tapped: Bool
    let stale: Bool
    let dim: Bool

    var state: RhythmSnapshot.State? { moment.map { tapped ? ($0.answered ?? $0.state) : $0.state } }
    var checkin: String? { moment.map { tapped ? "answered" : $0.checkin } }
}

/// One entry for every moment the app wrote ahead, plus the stale and dim flips.
struct RhythmProvider: TimelineProvider {
    static func entry(at date: Date, _ snap: RhythmSnapshot?, _ taps: [PendingCheckin], preview: Bool = false) -> RhythmEntry {
        let moment = preview ? snap?.entries.first : snap?.entries.last(where: { (HoloSnapshot.date($0.at) ?? .distantPast) <= date }) ?? snap?.entries.first
        let tapped = moment.map { m in PendingCheckins.waiting(owner: snap?.owner ?? "", day: m.day, in: taps) } ?? false
        let age = snap.flatMap { HoloSnapshot.date($0.updatedAt) }.map { date.timeIntervalSince($0) } ?? 0
        return RhythmEntry(date: date, snapshot: snap, moment: moment, tapped: tapped,
                           stale: age >= HoloSnapshot.staleAfter, dim: age >= HoloSnapshot.dimAfter)
    }

    func placeholder(in context: Context) -> RhythmEntry { Self.entry(at: Date(), Sample.rhythm, [], preview: true) }
    func getSnapshot(in context: Context, completion: @escaping (RhythmEntry) -> Void) {
        if context.isPreview { return completion(Self.entry(at: Date(), Sample.rhythm, [], preview: true)) }
        completion(Self.entry(at: Date(), HoloSnapshot.read(HoloSnapshot.rhythmKey, as: RhythmSnapshot.self), PendingCheckins.read()))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<RhythmEntry>) -> Void) {
        let now = Date()
        let snap = HoloSnapshot.read(HoloSnapshot.rhythmKey, as: RhythmSnapshot.self)
        let taps = PendingCheckins.read()
        var dates: Set<Date> = [now]
        for m in snap?.entries ?? [] {
            if let d = HoloSnapshot.date(m.at), d > now { dates.insert(d) }
        }
        if let updated = snap.flatMap({ HoloSnapshot.date($0.updatedAt) }) {
            for d in [updated.addingTimeInterval(HoloSnapshot.staleAfter), updated.addingTimeInterval(HoloSnapshot.dimAfter)] where d > now { dates.insert(d) }
        }
        completion(Timeline(entries: dates.sorted().map { Self.entry(at: $0, snap, taps) }, policy: .atEnd))
    }
}

// MARK: Providers

struct FridgeProvider: TimelineProvider {
    func placeholder(in context: Context) -> FridgeEntry { FridgeEntry(date: Date(), snapshot: Sample.fridge, stale: false) }
    func getSnapshot(in context: Context, completion: @escaping (FridgeEntry) -> Void) {
        let snap = context.isPreview ? Sample.fridge : HoloSnapshot.read(HoloSnapshot.fridgeKey, as: FridgeSnapshot.self)
        completion(FridgeEntry(date: Date(), snapshot: snap, stale: false))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<FridgeEntry>) -> Void) {
        let snap = HoloSnapshot.read(HoloSnapshot.fridgeKey, as: FridgeSnapshot.self)
        completion(twoEntries(snap?.updatedAt) { FridgeEntry(date: $0, snapshot: snap, stale: $1) })
    }
}

struct ShoppingProvider: TimelineProvider {
    func placeholder(in context: Context) -> ShoppingEntry { ShoppingEntry(date: Date(), snapshot: Sample.shopping, stale: false) }
    func getSnapshot(in context: Context, completion: @escaping (ShoppingEntry) -> Void) {
        let snap = context.isPreview ? Sample.shopping : HoloSnapshot.read(HoloSnapshot.shoppingKey, as: ShoppingSnapshot.self)
        completion(ShoppingEntry(date: Date(), snapshot: snap, stale: false))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<ShoppingEntry>) -> Void) {
        let snap = HoloSnapshot.read(HoloSnapshot.shoppingKey, as: ShoppingSnapshot.self)
        completion(twoEntries(snap?.updatedAt) { ShoppingEntry(date: $0, snapshot: snap, stale: $1) })
    }
}

struct KcalProvider: TimelineProvider {
    func placeholder(in context: Context) -> KcalEntry { KcalEntry(date: Date(), snapshot: Sample.kcal, stale: false) }
    func getSnapshot(in context: Context, completion: @escaping (KcalEntry) -> Void) {
        let snap = context.isPreview ? Sample.kcal : HoloSnapshot.read(HoloSnapshot.kcalKey, as: KcalSnapshot.self)
        completion(KcalEntry(date: Date(), snapshot: snap, stale: false))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<KcalEntry>) -> Void) {
        let snap = HoloSnapshot.read(HoloSnapshot.kcalKey, as: KcalSnapshot.self)
        completion(twoEntries(snap?.updatedAt) { KcalEntry(date: $0, snapshot: snap, stale: $1) })
    }
}

struct MealsProvider: TimelineProvider {
    func placeholder(in context: Context) -> MealsEntry { MealsEntry(date: Date(), snapshot: Sample.meals, stale: false) }
    func getSnapshot(in context: Context, completion: @escaping (MealsEntry) -> Void) {
        let snap = context.isPreview ? Sample.meals : HoloSnapshot.read(HoloSnapshot.mealsKey, as: MealsSnapshot.self)
        completion(MealsEntry(date: Date(), snapshot: snap, stale: false))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<MealsEntry>) -> Void) {
        let snap = HoloSnapshot.read(HoloSnapshot.mealsKey, as: MealsSnapshot.self)
        completion(twoEntries(snap?.updatedAt) { MealsEntry(date: $0, snapshot: snap, stale: $1) })
    }
}

struct WeekProvider: TimelineProvider {
    func placeholder(in context: Context) -> WeekEntry { WeekEntry(date: Date(), snapshot: Sample.week, stale: false) }
    func getSnapshot(in context: Context, completion: @escaping (WeekEntry) -> Void) {
        let snap = context.isPreview ? Sample.week : HoloSnapshot.read(HoloSnapshot.weekKey, as: WeekSnapshot.self)
        completion(WeekEntry(date: Date(), snapshot: snap, stale: false))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<WeekEntry>) -> Void) {
        let snap = HoloSnapshot.read(HoloSnapshot.weekKey, as: WeekSnapshot.self)
        completion(twoEntries(snap?.updatedAt) { WeekEntry(date: $0, snapshot: snap, stale: $1) })
    }
}

/// Quick add only needs the locale; the profile snapshot carries it.
struct ProfileProvider: TimelineProvider {
    func placeholder(in context: Context) -> ProfileEntry { ProfileEntry(date: Date(), snapshot: Sample.profile, stale: false) }
    func getSnapshot(in context: Context, completion: @escaping (ProfileEntry) -> Void) {
        let snap = context.isPreview ? Sample.profile : HoloSnapshot.read(HoloSnapshot.profileKey, as: ProfileSnapshot.self)
        completion(ProfileEntry(date: Date(), snapshot: snap, stale: false))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<ProfileEntry>) -> Void) {
        let snap = HoloSnapshot.read(HoloSnapshot.profileKey, as: ProfileSnapshot.self)
        completion(Timeline(entries: [ProfileEntry(date: Date(), snapshot: snap, stale: false)], policy: .never))
    }
}

struct TodayProvider: TimelineProvider {
    private func sample() -> TodayEntry {
        TodayEntry(date: Date(), profile: Sample.profile, kcal: Sample.kcal, fridge: Sample.fridge, meals: Sample.meals, stale: false)
    }
    private func current(_ date: Date, stale: Bool) -> TodayEntry {
        TodayEntry(
            date: date,
            profile: HoloSnapshot.read(HoloSnapshot.profileKey, as: ProfileSnapshot.self),
            kcal: HoloSnapshot.read(HoloSnapshot.kcalKey, as: KcalSnapshot.self),
            fridge: HoloSnapshot.read(HoloSnapshot.fridgeKey, as: FridgeSnapshot.self),
            meals: HoloSnapshot.read(HoloSnapshot.mealsKey, as: MealsSnapshot.self),
            stale: stale
        )
    }
    func placeholder(in context: Context) -> TodayEntry { sample() }
    func getSnapshot(in context: Context, completion: @escaping (TodayEntry) -> Void) {
        completion(context.isPreview ? sample() : current(Date(), stale: false))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<TodayEntry>) -> Void) {
        let now = current(Date(), stale: false)
        // The greeting changes with the hour, so the timeline also turns at noon and 18:00 when they are still ahead.
        var dates: [Date] = [staleDate(now.kcal?.updatedAt ?? now.fridge?.updatedAt)]
        let cal = Calendar.current
        for hour in [12, 18] {
            if let d = cal.date(bySettingHour: hour, minute: 0, second: 0, of: now.date), d > now.date { dates.append(d) }
        }
        let entries = [now] + dates.sorted().map { current($0, stale: $0 >= dates[0]) }
        completion(Timeline(entries: entries, policy: .atEnd))
    }
}

// MARK: Tonight (14 Dec 2026)

struct TonightEntry: TimelineEntry {
    let date: Date
    let snapshot: TonightSnapshot?
    let stale: Bool
}

private let tonightSample = TonightSnapshot(v: 2, updatedAt: "", locale: "en", eyebrow: "Tonight", title: "Egg fried rice", meta: "12 min · all in your fridge", empty: "", by: nil, signedOut: false)

struct TonightProvider: TimelineProvider {
    func placeholder(in context: Context) -> TonightEntry { TonightEntry(date: Date(), snapshot: tonightSample, stale: false) }
    func getSnapshot(in context: Context, completion: @escaping (TonightEntry) -> Void) {
        let snap = context.isPreview ? tonightSample : HoloSnapshot.read(HoloSnapshot.tonightKey, as: TonightSnapshot.self)
        completion(TonightEntry(date: Date(), snapshot: snap, stale: false))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<TonightEntry>) -> Void) {
        let snap = HoloSnapshot.read(HoloSnapshot.tonightKey, as: TonightSnapshot.self)
        completion(twoEntries(snap?.updatedAt) { TonightEntry(date: $0, snapshot: snap, stale: $1) })
    }
}
