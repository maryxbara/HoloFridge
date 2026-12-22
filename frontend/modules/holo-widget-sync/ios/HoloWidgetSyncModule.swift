// Holo Widget Sync native module (13 Oct).
// Reads the shopping ticks and check-in taps the widgets saved in the App Group,
// and drops them once JS has them on the server.

import ExpoModulesCore
import Foundation

public class HoloWidgetSyncModule: Module {
    static let appGroup = "group.com.holofridge.app.shared"
    static let pendingTogglesKey = "holo.widget.pendingToggles"

    public func definition() -> ModuleDefinition {
        Name("HoloWidgetSync")

        /// The shopping widget's ticks, left in place until the app has them on the server.
        /// Returns { itemId, listId, checked, owner ("" before the widget knew it), timestamp } objects.
        Function("peekPendingToggles") { () -> [[String: Any]] in
            Self.readToggles().map { toggle in
                [
                    "itemId": toggle.itemId,
                    "listId": toggle.listId,
                    "checked": toggle.checked,
                    "owner": toggle.owner ?? "",
                    "timestamp": Double(Self.millis(toggle.timestamp)) // JS epoch, whole milliseconds
                ]
            }
        }

        /// Drops the ticks the app has handled, named "owner|itemId|timestamp".
        Function("removePendingToggles") { (keys: [String]) in
            let done = Set(keys)
            let left = Self.readToggles().filter { !done.contains(Self.toggleKey($0)) }
            guard let defaults = UserDefaults(suiteName: Self.appGroup) else { return }
            if left.isEmpty {
                defaults.removeObject(forKey: Self.pendingTogglesKey)
            } else if let data = try? JSONEncoder().encode(left) {
                defaults.set(data, forKey: Self.pendingTogglesKey)
            }
        }

        /// Check if there are any pending toggles without consuming them.
        Function("hasPendingToggles") { () -> Bool in
            guard let defaults = UserDefaults(suiteName: Self.appGroup),
                  let data = defaults.data(forKey: Self.pendingTogglesKey),
                  let toggles = try? JSONDecoder().decode([PendingToggle].self, from: data) else {
                return false
            }
            return !toggles.isEmpty
        }

        /// Tonight's check-in taps from the Lock Screen widget, left in place until the
        /// app has them on the server. Returns { day, outcome, owner, timestamp } objects.
        Function("peekPendingCheckins") { () -> [[String: Any]] in
            Self.readCheckins().map { tap in
                [
                    "day": tap.day,
                    "outcome": tap.outcome,
                    "owner": tap.owner,
                    "timestamp": tap.timestamp.timeIntervalSince1970 * 1000
                ]
            }
        }

        /// Drops the taps the app has handled, named "owner|day".
        Function("removePendingCheckins") { (keys: [String]) in
            let done = Set(keys)
            let left = Self.readCheckins().filter { !done.contains("\($0.owner)|\($0.day)") }
            guard let defaults = UserDefaults(suiteName: Self.appGroup) else { return }
            if left.isEmpty {
                defaults.removeObject(forKey: Self.pendingCheckinsKey)
            } else if let data = try? JSONEncoder().encode(left) {
                defaults.set(data, forKey: Self.pendingCheckinsKey)
            }
        }
    }

    static let pendingCheckinsKey = "holo.widget.pendingCheckins"

    static func readToggles() -> [PendingToggle] {
        guard let defaults = UserDefaults(suiteName: appGroup),
              let data = defaults.data(forKey: pendingTogglesKey) else { return [] }
        return (try? JSONDecoder().decode([PendingToggle].self, from: data)) ?? []
    }

    static func millis(_ date: Date) -> Int64 {
        Int64((date.timeIntervalSince1970 * 1000).rounded())
    }

    /// Must match tickKey in shoppingTicks.ts.
    static func toggleKey(_ toggle: PendingToggle) -> String {
        "\(toggle.owner ?? "")|\(toggle.itemId)|\(millis(toggle.timestamp))"
    }

    static func readCheckins() -> [PendingCheckin] {
        guard let defaults = UserDefaults(suiteName: appGroup),
              let data = defaults.data(forKey: pendingCheckinsKey) else { return [] }
        return (try? JSONDecoder().decode([PendingCheckin].self, from: data)) ?? []
    }
}

/// A check-in tap waiting for the app (must match CheckinIntents.swift).
struct PendingCheckin: Codable {
    let day: String
    let outcome: String
    let owner: String
    let timestamp: Date
}

/// A toggle action waiting to be synced to the server (must match ShoppingIntents.swift).
struct PendingToggle: Codable {
    let itemId: String
    let listId: String
    let checked: Bool
    let owner: String?
    let timestamp: Date
}
