// Tonight's check-in from the Lock Screen (mockup 7). A tap is kept in App Group
// storage and the app saves it on the next open (src/widgets/phone/checkins.ts);
// the widget never reaches the server. The first answer for an evening stands.

import AppIntents
import WidgetKit

/// A check-in tap waiting for the app (must match modules/holo-widget-sync).
struct PendingCheckin: Codable {
    let day: String
    let outcome: String
    let owner: String
    let timestamp: Date
}

enum PendingCheckins {
    static let key = "holo.widget.pendingCheckins"

    static func read() -> [PendingCheckin] {
        guard let defaults = UserDefaults(suiteName: HoloSnapshot.appGroup),
              let data = defaults.data(forKey: key) else { return [] }
        return (try? JSONDecoder().decode([PendingCheckin].self, from: data)) ?? []
    }

    static func waiting(owner: String, day: String, in taps: [PendingCheckin]) -> Bool {
        taps.contains { $0.owner == owner && $0.day == day }
    }

    /// Keeps the first tap for an evening; a second one changes nothing.
    static func add(_ tap: PendingCheckin) {
        var taps = read()
        guard !waiting(owner: tap.owner, day: tap.day, in: taps) else { return }
        taps.append(tap)
        guard let defaults = UserDefaults(suiteName: HoloSnapshot.appGroup),
              let data = try? JSONEncoder().encode(taps) else { return }
        defaults.set(data, forKey: key)
    }
}

/// Cooked / Ate out / Skipped for one evening, for the account the widget shows.
struct CheckinIntent: AppIntent {
    static var title: LocalizedStringResource = "Answer tonight's check-in"
    static var description = IntentDescription("Tell Holo how tonight went.")
    static var isDiscoverable: Bool = false

    static let outcomes: Set<String> = ["cooked", "ate_out", "skipped"]
    static let kinds = ["HoloCheckin", "HoloMood", "HoloRituals"]

    @Parameter(title: "Outcome")
    var outcome: String

    @Parameter(title: "Day")
    var day: String

    @Parameter(title: "Account")
    var owner: String

    init() {}

    init(outcome: String, day: String, owner: String) {
        self.outcome = outcome
        self.day = day
        self.owner = owner
    }

    func perform() async throws -> some IntentResult {
        guard Self.outcomes.contains(outcome), !day.isEmpty, !owner.isEmpty else { return .result() }
        PendingCheckins.add(PendingCheckin(day: day, outcome: outcome, owner: owner, timestamp: Date()))
        for kind in Self.kinds { WidgetCenter.shared.reloadTimelines(ofKind: kind) }
        return .result()
    }
}
