// Holo phone widgets (S12, B5.15; v2 13 Oct): snapshot models and the App Group reader.
// Widgets read these documents only. No network, no AI, no health values.
// Fields added in v2 are optional so a v1 document written by an older app still decodes.

import Foundation
import UIKit

enum HoloSnapshot {
    static let appGroup = "group.com.holofridge.app.shared"
    static let fridgeKey = "holo.widget.fridge"
    static let shoppingKey = "holo.widget.shopping"
    static let kcalKey = "holo.widget.kcal"
    static let mealsKey = "holo.widget.meals"
    static let weekKey = "holo.widget.week"
    static let profileKey = "holo.widget.profile"
    static let appearanceKey = "holo.widget.appearance"
    static let rhythmKey = "holo.widget.rhythm"
    static let tonightKey = "holo.widget.tonight"

    static let staleAfter: TimeInterval = 6 * 60 * 60
    static let dimAfter: TimeInterval = 24 * 60 * 60

    static func read<T: Decodable>(_ key: String, as type: T.Type) -> T? {
        guard let defaults = UserDefaults(suiteName: appGroup),
              let raw = defaults.string(forKey: key),
              let data = raw.data(using: .utf8) else { return nil }
        let decoder = JSONDecoder()
        return try? decoder.decode(T.self, from: data)
    }

    static func date(_ iso: String) -> Date? {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = f.date(from: iso) { return d }
        f.formatOptions = [.withInternetDateTime]
        return f.date(from: iso)
    }

    /// Small JPEG carried in the meals snapshot (≈ 200 px, base64 without a data prefix).
    static func image(_ base64: String?) -> UIImage? {
        guard let b = base64, !b.isEmpty, let data = Data(base64Encoded: b) else { return nil }
        return UIImage(data: data)
    }
}

enum Freshness {
    case fresh, stale, dim

    static func of(updatedAt: String, now: Date = Date()) -> Freshness {
        guard let d = HoloSnapshot.date(updatedAt) else { return .dim }
        let age = now.timeIntervalSince(d)
        if age >= HoloSnapshot.dimAfter { return .dim }
        return age >= HoloSnapshot.staleAfter ? .stale : .fresh
    }

    static func hoursAgo(updatedAt: String, now: Date = Date()) -> Int {
        guard let d = HoloSnapshot.date(updatedAt) else { return 24 }
        return max(1, Int(now.timeIntervalSince(d) / 3600))
    }
}

struct FridgeSnapshot: Decodable {
    struct Item: Decodable {
        let name: String
        let daysLeft: Int
        let emoji: String
    }
    let v: Int
    let updatedAt: String
    let locale: String
    let expiring3d: Int
    let total: Int?
    let top: [Item]
    let showDetails: Bool
    let signedOut: Bool
}

struct ShoppingSnapshot: Decodable {
    struct Item: Decodable {
        let id: String?
        let name: String
        let checked: Bool?
    }
    let v: Int
    let updatedAt: String
    let locale: String
    let itemsLeft: Int
    let first: [Item]
    let showDetails: Bool
    let signedOut: Bool
    /// The list ID for intent targeting; nil in v1 snapshots.
    let listId: String?
    /// The account the list belongs to, carried by each tick; nil in older snapshots.
    let owner: String?
}

struct KcalSnapshot: Decodable {
    let v: Int
    let updatedAt: String
    let locale: String
    let eaten: Int?
    let target: Int?
    let remaining: Int?
    let protein: Int?
    let carbs: Int?
    let fat: Int?
    let tier: String
    let signedOut: Bool
}

struct MealsSnapshot: Decodable {
    struct Slot: Decodable {
        let slot: String
        let title: String
        let kcal: Int?
        let photo: String?
        let active: Bool
    }
    let v: Int
    let updatedAt: String
    let locale: String
    let slots: [Slot]
    let tier: String
    let signedOut: Bool
}

struct WeekSnapshot: Decodable {
    let v: Int
    let updatedAt: String
    let locale: String
    let usedPct: Int?
    let bars: [Int]
    let signedOut: Bool
}

struct ProfileSnapshot: Decodable {
    let v: Int
    let updatedAt: String
    let locale: String
    let firstName: String
    let tier: String
    let signedOut: Bool
}

/// The app's Appearance setting: "light" / "dark" hold regardless of the phone, "system" follows it.
struct AppearanceSnapshot: Decodable {
    let appearance: String
}

/// Holo's mood, today's rituals and tonight's check-in (mockup 7). The app writes every
/// moment ahead (check-in time, midnight) with the text already in its language; the
/// widget picks the moment for the clock.
struct RhythmSnapshot: Decodable {
    struct Step: Decodable {
        let done: Bool
        let label: String
    }
    struct State: Decodable {
        /// glowing / calm / watchful / sleepy; nil shows Holo only.
        let mood: String?
        let word: String?
        let line: String?
        let done: Int
        let count: String
        let status: String
        let steps: [Step]
    }
    struct Moment: Decodable {
        let at: String
        let day: String
        /// later / open / answered
        let checkin: String
        let checkinAt: String?
        let state: State
        /// The same moment once tonight is answered; nil unless the check-in is open.
        let answered: State?
    }
    struct Copy: Decodable {
        let title: String
        let question: String
        let cooked: String
        let ateOut: String
        let skipped: String
        let noted: String
    }
    let v: Int
    let updatedAt: String
    let locale: String
    let owner: String
    let copy: Copy
    let entries: [Moment]
    let showDetails: Bool
    let signedOut: Bool
}

/// Tonight (14 Dec 2026): Cook now's first dish. The app sends the words already translated.
struct TonightSnapshot: Decodable {
    let v: Int
    let updatedAt: String
    let locale: String
    let eyebrow: String
    let title: String?
    let meta: String
    let empty: String
    let by: String?
    let signedOut: Bool
}
