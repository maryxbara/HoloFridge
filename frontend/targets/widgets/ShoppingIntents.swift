// Holo Shopping List AppIntents (13 Oct).
// Allows toggling items directly from the widget without opening the app.
// Changes are stored in App Group storage and synced when the app opens; a tick
// stays queued until the server has answered for it (shoppingTicks.ts).

import AppIntents
import WidgetKit

// MARK: - Pending Actions Storage

/// A toggle action waiting to be synced to the server.
struct PendingToggle: Codable {
    let itemId: String
    let listId: String
    let checked: Bool
    /// The account the widget showed; nil for ticks queued before the widget knew it.
    let owner: String?
    let timestamp: Date
}

enum PendingActions {
    static let key = "holo.widget.pendingToggles"
    static let appGroup = "group.com.holofridge.app.shared"

    static func read() -> [PendingToggle] {
        guard let defaults = UserDefaults(suiteName: appGroup),
              let data = defaults.data(forKey: key) else { return [] }
        return (try? JSONDecoder().decode([PendingToggle].self, from: data)) ?? []
    }

    static func write(_ actions: [PendingToggle]) {
        guard let defaults = UserDefaults(suiteName: appGroup),
              let data = try? JSONEncoder().encode(actions) else { return }
        defaults.set(data, forKey: key)
    }

    static func add(_ action: PendingToggle) {
        var current = read()
        // Replace any existing toggle for the same item (only the latest matters)
        current.removeAll { $0.itemId == action.itemId && $0.listId == action.listId }
        current.append(action)
        write(current)
    }

    static func clear() {
        guard let defaults = UserDefaults(suiteName: appGroup) else { return }
        defaults.removeObject(forKey: key)
    }
}

// MARK: - Toggle Intent

/// Toggle a shopping list item's checked state.
@available(iOS 16.0, *)
struct ToggleShoppingItemIntent: AppIntent {
    static var title: LocalizedStringResource = "Toggle Shopping Item"
    static var description = IntentDescription("Mark a shopping list item as bought or not bought")

    @Parameter(title: "Item ID")
    var itemId: String

    @Parameter(title: "List ID")
    var listId: String

    @Parameter(title: "Item Name")
    var itemName: String

    @Parameter(title: "Currently Checked")
    var currentlyChecked: Bool

    @Parameter(title: "Owner")
    var owner: String?

    init() {}

    init(itemId: String, listId: String, itemName: String, currentlyChecked: Bool, owner: String?) {
        self.itemId = itemId
        self.listId = listId
        self.itemName = itemName
        self.currentlyChecked = currentlyChecked
        self.owner = owner
    }

    func perform() async throws -> some IntentResult {
        let newChecked = !currentlyChecked

        // Store the pending action for sync
        PendingActions.add(PendingToggle(
            itemId: itemId,
            listId: listId,
            checked: newChecked,
            owner: owner,
            timestamp: Date()
        ))

        // Update the local snapshot optimistically
        updateLocalSnapshot(itemId: itemId, checked: newChecked)

        // Reload the widget to show the change
        WidgetCenter.shared.reloadTimelines(ofKind: "HoloShopping")

        return .result()
    }

    private func updateLocalSnapshot(itemId: String, checked: Bool) {
        guard let defaults = UserDefaults(suiteName: PendingActions.appGroup),
              let raw = defaults.string(forKey: "holo.widget.shopping"),
              let data = raw.data(using: .utf8),
              var snapshot = try? JSONDecoder().decode(ShoppingSnapshotMutable.self, from: data) else { return }

        // Update the item's checked state
        for i in snapshot.first.indices {
            if snapshot.first[i].id == itemId {
                snapshot.first[i].checked = checked
                break
            }
        }

        // Recalculate itemsLeft
        snapshot.itemsLeft = snapshot.first.filter { !($0.checked ?? false) }.count

        // Write back
        if let encoded = try? JSONEncoder().encode(snapshot),
           let json = String(data: encoded, encoding: .utf8) {
            defaults.set(json, forKey: "holo.widget.shopping")
        }
    }
}

/// Mutable shopping snapshot for local updates.
private struct ShoppingSnapshotMutable: Codable {
    struct Item: Codable {
        var id: String?
        var name: String
        var checked: Bool?
    }
    var v: Int
    var updatedAt: String
    var locale: String
    var itemsLeft: Int
    var first: [Item]
    var showDetails: Bool
    var signedOut: Bool
    // Kept on the rewrite: without them the next tick would have no list or account.
    var listId: String?
    var owner: String?
}

