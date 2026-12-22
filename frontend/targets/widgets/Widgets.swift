// Holo WidgetKit extension (S12, B5.15; redesigned 13 Oct to the approved
// mockups in docs/widgets for phone). Ten kinds:
//   Use soon (small, medium, lock circular + rectangular), Kcal (small, lock
//   circular + inline), Today's meals (medium, lock inline), Shopping list
//   (small, medium), Today with Holo (large), This week (small), Quick add
//   (small, medium); mockup 7: Holo's mood (small), Today's rituals (small),
//   Tonight's check-in (lock rectangular).
// Everything renders from the App Group snapshots: no network, no AI, no
// health values. One turquoise accent for rings and primary actions, amber
// only for "today" expiry, system typography, light and dark.
// Deep links through widgetURL / Link; the scheme is the app's `holo-fridge://`.

import SwiftUI
import WidgetKit

private enum Links {
    static let inventory = URL(string: "holo-fridge://inventory")!
    static let shopping = URL(string: "holo-fridge://shopping")!
    static let kcal = URL(string: "holo-fridge://kcal")!
    static let scan = URL(string: "holo-fridge://scan")!
    static let mealPlan = URL(string: "holo-fridge://meal-plan")!
    static let analytics = URL(string: "holo-fridge://analytics")!
    static let pricing = URL(string: "holo-fridge://pricing")!
    static let cookNow = URL(string: "holo-fridge://cook-now")!
    static let quickFridge = URL(string: "holo-fridge://quick-fridge")!
}

private let accent = Color("$accent")
private let ink = Color("ink")
private let muted = Color("muted")
private let warm = Color("warm")
private let tile = Color("tile")

private func isDim(_ updatedAt: String?, signedOut: Bool) -> Bool {
    guard let u = updatedAt, !signedOut else { return false }
    return Freshness.of(updatedAt: u) == .dim
}

private func isStale(_ updatedAt: String, entryStale: Bool) -> Bool {
    entryStale || Freshness.of(updatedAt: updatedAt) != .fresh
}

// MARK: Building blocks

/// Small-caps section label: "USE SOON", "TODAY'S MEALS".
private struct Eyebrow: View {
    let text: String
    var body: some View {
        Text(text.uppercased())
            .font(.caption2).fontWeight(.semibold)
            .tracking(0.8)
            .foregroundStyle(muted)
            .lineLimit(1)
            .minimumScaleFactor(0.8)
    }
}

/// Holo (the app's mascot, `HoloMascot` from src/assets/holo/holo.png) on its
/// turquoise disc in the corner of a card, as in the approved mockups.
private struct HoloMark: View {
    var size: CGFloat = 30
    var body: some View {
        ZStack {
            Circle().fill(accent.opacity(0.18))
            Circle().fill(Color("holoDisc")).padding(size * 0.1)
            Image("HoloMascot").resizable().scaledToFit().frame(width: size * 0.6, height: size * 0.6)
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

/// Catalog keys (`emoji_0389`) are not glyphs — skip them.
private func productGlyph(_ emoji: String) -> String? {
    guard !emoji.isEmpty, !emoji.hasPrefix("emoji_") else { return nil }
    return emoji
}

private struct Headline: View {
    let text: String
    var size: CGFloat = 32
    var body: some View {
        Text(text)
            .font(.system(size: size, weight: .bold, design: .rounded))
            .foregroundStyle(ink)
            .lineLimit(1)
            .minimumScaleFactor(0.6)
    }
}

private struct Line: View {
    let text: String
    var color: Color = ink
    var weight: Font.Weight = .regular
    var body: some View {
        Text(text).font(.footnote).fontWeight(weight).foregroundStyle(color).lineLimit(1)
    }
}

private struct Note: View {
    let text: String
    var body: some View {
        Text(text).font(.caption2).foregroundStyle(muted).lineLimit(2).minimumScaleFactor(0.8)
    }
}

private struct StaleNote: View {
    let updatedAt: String
    let locale: String
    var body: some View {
        Note(text: WidgetCopy.for(locale).updatedAgo(Freshness.hoursAgo(updatedAt: updatedAt)))
    }
}

private struct Ring: View {
    let progress: CGFloat
    var lineWidth: CGFloat = 8
    var body: some View {
        ZStack {
            Circle().stroke(muted.opacity(0.22), lineWidth: lineWidth)
            Circle()
                .trim(from: 0, to: max(0, min(1, progress)))
                .stroke(accent, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
                .rotationEffect(.degrees(-90))
        }
    }
}

private struct Chip: View {
    let text: String
    let color: Color
    var body: some View {
        Text(text)
            .font(.caption2).fontWeight(.semibold)
            .foregroundStyle(color)
            .lineLimit(1)
            .padding(.horizontal, 8).padding(.vertical, 4)
            .background(Capsule().fill(color.opacity(0.14)))
    }
}

/// "Photo meal" / "Scan" / "Say it": filled when primary.
private struct ActionButton: View {
    let text: String
    let systemImage: String
    var filled = false
    var body: some View {
        HStack(spacing: 5) {
            Image(systemName: systemImage).font(.system(size: 11, weight: .semibold))
            Text(text).font(.caption).fontWeight(.semibold).lineLimit(1).minimumScaleFactor(0.8)
        }
        .foregroundStyle(filled ? Color.black.opacity(0.85) : ink)
        .frame(maxWidth: .infinity)
        .padding(.vertical, 8)
        .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(filled ? accent : tile))
    }
}

/// Icon-on-top tile for Quick add (camera / scan / say it / list).
private struct QuickTile: View {
    let label: String
    let systemImage: String
    var filled = false
    var body: some View {
        VStack(spacing: 6) {
            ZStack {
                RoundedRectangle(cornerRadius: 14, style: .continuous).fill(filled ? accent : tile)
                Image(systemName: systemImage)
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(filled ? Color.black.opacity(0.85) : ink)
            }
            .frame(maxWidth: .infinity)
            .aspectRatio(1, contentMode: .fit)
            Text(label).font(.caption2).fontWeight(.semibold).foregroundStyle(ink).lineLimit(1).minimumScaleFactor(0.8)
        }
        .frame(maxWidth: .infinity)
    }
}

/// One of the three dish cards: picture, slot, title, kcal; the active slot is outlined.
private struct MealCard: View {
    let slot: MealsSnapshot.Slot
    let extra: WidgetExtra
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            ZStack {
                RoundedRectangle(cornerRadius: 10, style: .continuous).fill(tile)
                if let img = HoloSnapshot.image(slot.photo) {
                    Image(uiImage: img).resizable().scaledToFill()
                } else {
                    Image(systemName: "fork.knife").font(.system(size: 14)).foregroundStyle(muted)
                }
            }
            .frame(height: 44)
            .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
            Eyebrow(text: extra.slot(slot.slot))
            Text(slot.title.isEmpty ? "·" : slot.title)
                .font(.caption).fontWeight(.semibold).foregroundStyle(ink)
                .lineLimit(2).minimumScaleFactor(0.85)
                .frame(maxWidth: .infinity, alignment: .leading)
            if let k = slot.kcal { Note(text: "\(WidgetExtra.number(k)) \(extra.kcal)") }
        }
        .padding(6)
        .frame(maxWidth: .infinity, alignment: .topLeading)
        .background(
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .stroke(slot.active ? accent : Color.clear, lineWidth: 1.5)
        )
    }
}

private extension View {
    func holoFrame(_ url: URL?, dim: Bool) -> some View {
        let scheme = HoloAppearance.chosen()
        return self.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .opacity(dim ? 0.6 : 1)
            .widgetURL(url)
            .holoColorScheme(scheme)
            .containerBackground(HoloAppearance.background(scheme), for: .widget)
    }

    @ViewBuilder func holoColorScheme(_ scheme: ColorScheme?) -> some View {
        if let scheme { self.environment(\.colorScheme, scheme) } else { self }
    }
}

/// The app's Appearance setting; nil follows the phone.
private enum HoloAppearance {
    static func chosen() -> ColorScheme? {
        switch HoloSnapshot.read(HoloSnapshot.appearanceKey, as: AppearanceSnapshot.self)?.appearance {
        case "light": return .light
        case "dark": return .dark
        default: return nil
        }
    }

    /// The container background does not inherit the view's environment, so it is resolved here.
    static func background(_ scheme: ColorScheme?) -> Color {
        let color = Color("$widgetBackground")
        guard let scheme else { return color }
        var env = EnvironmentValues()
        env.colorScheme = scheme
        return Color(color.resolve(in: env))
    }
}

/// Signed-out / nothing-yet body shared by every card.
private struct SignedOutBody: View {
    let locale: String
    let title: String
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack { Eyebrow(text: title); Spacer(); HoloMark() }
            Spacer(minLength: 0)
            Line(text: WidgetCopy.for(locale).signedOut, color: muted)
            Spacer(minLength: 0)
        }
    }
}

// MARK: Use soon (fridge)

struct FridgeView: View {
    @Environment(\.widgetFamily) private var family
    let entry: FridgeEntry

    var body: some View {
        let locale = entry.snapshot?.locale ?? "en"
        let copy = WidgetCopy.for(locale)
        let extra = WidgetExtra.for(locale)
        switch family {
        case .accessoryCircular:
            circular(copy)
        case .accessoryRectangular:
            rectangular(copy, extra)
        default:
            home(copy, extra)
        }
    }

    private func home(_ copy: WidgetCopy, _ extra: WidgetExtra) -> some View {
        Group {
            if let s = entry.snapshot, !s.signedOut {
                VStack(alignment: .leading, spacing: 4) {
                    HStack { Eyebrow(text: extra.titleUseSoon); Spacer(); HoloMark() }
                    if s.expiring3d == 0 {
                        Spacer(minLength: 0)
                        Line(text: copy.fridgeEmpty, weight: .semibold)
                        if let t = s.total, t > 0 { Note(text: extra.ofProducts(t)) }
                    } else {
                        HStack(alignment: .firstTextBaseline, spacing: 6) {
                            Headline(text: "\(s.expiring3d)")
                            if let t = s.total, t > 0 { Note(text: extra.ofProducts(t)) }
                        }
                        if s.showDetails {
                            ForEach(Array(s.top.prefix(family == .systemMedium ? 3 : 2).enumerated()), id: \.offset) { _, item in
                                HStack(spacing: 6) {
                                    if let glyph = productGlyph(item.emoji) { Text(glyph).font(.footnote) }
                                    Line(text: item.name)
                                    Spacer(minLength: 4)
                                    Line(text: copy.days(item.daysLeft), color: warm, weight: .semibold)
                                }
                            }
                        }
                    }
                    Spacer(minLength: 0)
                    if isStale(s.updatedAt, entryStale: entry.stale) { StaleNote(updatedAt: s.updatedAt, locale: s.locale) }
                }
            } else {
                SignedOutBody(locale: entry.snapshot?.locale ?? "en", title: extra.titleUseSoon)
            }
        }
        .holoFrame(Links.inventory, dim: isDim(entry.snapshot?.updatedAt, signedOut: entry.snapshot?.signedOut ?? true))
    }

    private func circular(_ copy: WidgetCopy) -> some View {
        ZStack {
            AccessoryWidgetBackground()
            VStack(spacing: 0) {
                Image(systemName: "snowflake").font(.system(size: 12, weight: .semibold))
                Text(entry.snapshot.map { $0.signedOut ? "–" : "\($0.expiring3d)" } ?? "–")
                    .font(.system(size: 20, weight: .bold, design: .rounded))
            }
        }
        .widgetAccentable()
        .widgetURL(Links.inventory)
        .containerBackground(.clear, for: .widget)
    }

    private func rectangular(_ copy: WidgetCopy, _ extra: WidgetExtra) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(extra.titleUseSoon.uppercased()).font(.caption2).fontWeight(.semibold).widgetAccentable()
            if let s = entry.snapshot, !s.signedOut {
                if s.expiring3d == 0 {
                    Text(copy.fridgeEmpty).font(.footnote).fontWeight(.semibold)
                } else {
                    let shown = Array(s.top.prefix(2))
                    if shown.isEmpty {
                        Text(copy.fridgeCount(s.expiring3d)).font(.footnote).fontWeight(.semibold)
                    } else {
                        Text(shown.map { "\($0.name) \(copy.days($0.daysLeft))" }.joined(separator: " · ")).font(.footnote).fontWeight(.semibold).lineLimit(1)
                        if s.expiring3d > shown.count { Text(extra.moreThisWeek(s.expiring3d - shown.count)).font(.caption2) }
                    }
                }
            } else {
                Text(copy.signedOut).font(.caption2)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .widgetURL(Links.inventory)
        .containerBackground(.clear, for: .widget)
    }
}

struct HoloFridgeWidget: Widget {
    let kind = "HoloFridge"
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: FridgeProvider()) { entry in FridgeView(entry: entry) }
            .configurationDisplayName("Use soon")
            .description("Products to use first.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular])
    }
}

// MARK: Kcal

struct KcalView: View {
    @Environment(\.widgetFamily) private var family
    let entry: KcalEntry

    var body: some View {
        let locale = entry.snapshot?.locale ?? "en"
        let copy = WidgetCopy.for(locale)
        let extra = WidgetExtra.for(locale)
        switch family {
        case .accessoryCircular: circular()
        case .accessoryInline: inline(copy, extra)
        default: home(copy, extra)
        }
    }

    private func progress(_ s: KcalSnapshot) -> CGFloat {
        guard let t = s.target, t > 0, let e = s.eaten else { return 0 }
        return CGFloat(e) / CGFloat(t)
    }

    private func home(_ copy: WidgetCopy, _ extra: WidgetExtra) -> some View {
        Group {
            if let s = entry.snapshot, !s.signedOut {
                VStack(alignment: .leading, spacing: 4) {
                    HStack { Eyebrow(text: extra.kcal); Spacer(); HoloMark() }
                    if s.tier == "free" {
                        Spacer(minLength: 0)
                        Line(text: copy.kcalLocked, color: muted)
                        Spacer(minLength: 0)
                    } else if let target = s.target {
                        Spacer(minLength: 0)
                        HStack {
                            Spacer(minLength: 0)
                            ZStack {
                                Ring(progress: progress(s), lineWidth: 9)
                                VStack(spacing: 0) {
                                    Text(s.eaten.map { WidgetExtra.number($0) } ?? "—")
                                        .font(.system(size: 22, weight: .bold, design: .rounded)).foregroundStyle(ink).minimumScaleFactor(0.6)
                                    Text(extra.ofTarget(target))
                                        .font(.caption2).foregroundStyle(muted).lineLimit(1).minimumScaleFactor(0.7)
                                }
                                .padding(12)
                            }
                            .frame(width: 92, height: 92)
                            .accessibilityLabel(s.eaten.map { extra.kcalOf($0, target) } ?? copy.titleKcal)
                            Spacer(minLength: 0)
                        }
                        Spacer(minLength: 0)
                        if let p = s.protein, let c = s.carbs, let f = s.fat {
                            Note(text: extra.macros(p, c, f)).frame(maxWidth: .infinity, alignment: .center)
                        }
                    } else {
                        Spacer(minLength: 0)
                        Line(text: copy.kcalSetTarget, weight: .semibold)
                        Spacer(minLength: 0)
                    }
                    if s.tier != "free", isStale(s.updatedAt, entryStale: entry.stale) { StaleNote(updatedAt: s.updatedAt, locale: s.locale) }
                }
            } else {
                SignedOutBody(locale: entry.snapshot?.locale ?? "en", title: extra.kcal)
            }
        }
        .holoFrame(entry.snapshot?.tier == "free" ? Links.pricing : Links.kcal,
                   dim: entry.snapshot?.tier != "free" && isDim(entry.snapshot?.updatedAt, signedOut: entry.snapshot?.signedOut ?? true))
    }

    private func circular() -> some View {
        ZStack {
            AccessoryWidgetBackground()
            if let s = entry.snapshot, !s.signedOut, s.tier != "free", s.target != nil {
                Ring(progress: progress(s), lineWidth: 5)
                    .padding(4)
                Text(s.eaten.map { WidgetExtra.number($0) } ?? "—")
                    .font(.system(size: 14, weight: .bold, design: .rounded))
                    .minimumScaleFactor(0.5)
            } else {
                Ring(progress: 0, lineWidth: 5).padding(4)
            }
        }
        .widgetAccentable()
        .widgetURL(entry.snapshot?.tier == "free" ? Links.pricing : Links.kcal)
        .containerBackground(.clear, for: .widget)
    }

    private func inline(_ copy: WidgetCopy, _ extra: WidgetExtra) -> some View {
        Group {
            if let s = entry.snapshot, !s.signedOut, s.tier != "free", let r = s.remaining {
                Text("\(Image(systemName: "flame.fill")) \(copy.kcalLeft(r))")
            } else if let s = entry.snapshot, !s.signedOut, s.tier != "free" {
                Text("\(Image(systemName: "flame")) \(copy.kcalSetTarget)")
            } else {
                Text("\(Image(systemName: "flame")) Holo")
            }
        }
        .widgetURL(Links.kcal)
        .containerBackground(.clear, for: .widget)
    }
}

struct HoloKcalWidget: Widget {
    let kind = "HoloKcal"
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: KcalProvider()) { entry in KcalView(entry: entry) }
            .configurationDisplayName("Kcal")
            .description("Today's kcal ring with protein, carbs and fat.")
            .supportedFamilies([.systemSmall, .accessoryCircular, .accessoryInline])
    }
}

// MARK: Today's meals

struct MealsView: View {
    @Environment(\.widgetFamily) private var family
    let entry: MealsEntry

    var body: some View {
        let locale = entry.snapshot?.locale ?? "en"
        let copy = WidgetCopy.for(locale)
        let extra = WidgetExtra.for(locale)
        if family == .accessoryInline {
            inline(extra)
        } else {
            home(copy, extra)
        }
    }

    private func home(_ copy: WidgetCopy, _ extra: WidgetExtra) -> some View {
        Group {
            if let s = entry.snapshot, !s.signedOut {
                VStack(alignment: .leading, spacing: 6) {
                    HStack { Eyebrow(text: extra.titleMeals); Spacer(); HoloMark() }
                    if s.tier != "premium" {
                        Spacer(minLength: 0)
                        Line(text: extra.planLocked, color: muted)
                        Spacer(minLength: 0)
                    } else if s.slots.isEmpty {
                        Spacer(minLength: 0)
                        Line(text: extra.noPlan, color: muted)
                        Spacer(minLength: 0)
                    } else {
                        HStack(alignment: .top, spacing: 6) {
                            ForEach(Array(s.slots.prefix(3).enumerated()), id: \.offset) { _, slot in
                                MealCard(slot: slot, extra: extra)
                            }
                        }
                        Spacer(minLength: 0)
                    }
                    if s.tier == "premium", isStale(s.updatedAt, entryStale: entry.stale) { StaleNote(updatedAt: s.updatedAt, locale: s.locale) }
                }
            } else {
                SignedOutBody(locale: entry.snapshot?.locale ?? "en", title: extra.titleMeals)
            }
        }
        .holoFrame(entry.snapshot?.tier == "premium" ? Links.mealPlan : Links.pricing,
                   dim: entry.snapshot?.tier == "premium" && isDim(entry.snapshot?.updatedAt, signedOut: entry.snapshot?.signedOut ?? true))
    }

    private func inline(_ extra: WidgetExtra) -> some View {
        Group {
            if let s = entry.snapshot, !s.signedOut, s.tier == "premium", let slot = s.slots.first(where: { $0.active }) ?? s.slots.last {
                let kcal = slot.kcal.map { " · \(WidgetExtra.number($0)) \(extra.kcal)" } ?? ""
                Text("\(Image(systemName: "fork.knife")) \(extra.slot(slot.slot)) · \(slot.title)\(kcal)")
            } else {
                Text("\(Image(systemName: "fork.knife")) Holo")
            }
        }
        .widgetURL(Links.mealPlan)
        .containerBackground(.clear, for: .widget)
    }
}

struct HoloMealsWidget: Widget {
    let kind = "HoloMeals"
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: MealsProvider()) { entry in MealsView(entry: entry) }
            .configurationDisplayName("Today's meals")
            .description("Breakfast, lunch and dinner from your plan.")
            .supportedFamilies([.systemMedium, .accessoryInline])
    }
}

// MARK: Shopping list

struct ShoppingView: View {
    @Environment(\.widgetFamily) private var family
    let entry: ShoppingEntry

    var body: some View {
        let locale = entry.snapshot?.locale ?? "en"
        let copy = WidgetCopy.for(locale)
        let extra = WidgetExtra.for(locale)
        Group {
            if let s = entry.snapshot, !s.signedOut {
                VStack(alignment: .leading, spacing: 5) {
                    HStack { Eyebrow(text: extra.titleShoppingList); Spacer(); HoloMark() }
                    if s.itemsLeft == 0 && s.first.isEmpty {
                        Spacer(minLength: 0)
                        Line(text: copy.shoppingEmpty, weight: .semibold)
                        Spacer(minLength: 0)
                    } else {
                        if s.showDetails {
                            ForEach(Array(s.first.prefix(family == .systemMedium ? 4 : 3).enumerated()), id: \.offset) { _, item in
                                row(item, listId: s.listId, owner: s.owner)
                            }
                        } else {
                            Headline(text: "\(s.itemsLeft)", size: 28)
                        }
                        Spacer(minLength: 0)
                        HStack(alignment: .center) {
                            Note(text: extra.leftToBuy(s.itemsLeft))
                            Spacer()
                            if family == .systemMedium {
                                Link(destination: Links.shopping) {
                                    Text("+ \(extra.add)")
                                        .font(.caption).fontWeight(.bold)
                                        .foregroundStyle(Color.black.opacity(0.85))
                                        .padding(.horizontal, 12).padding(.vertical, 6)
                                        .background(Capsule().fill(accent))
                                }
                            }
                        }
                    }
                    if isStale(s.updatedAt, entryStale: entry.stale) { StaleNote(updatedAt: s.updatedAt, locale: s.locale) }
                }
            } else {
                SignedOutBody(locale: locale, title: extra.titleShoppingList)
            }
        }
        .holoFrame(Links.shopping, dim: isDim(entry.snapshot?.updatedAt, signedOut: entry.snapshot?.signedOut ?? true))
    }

    /// Ticked rows are struck through. On iOS 17+ users can toggle directly; older versions open the app.
    @ViewBuilder
    private func row(_ item: ShoppingSnapshot.Item, listId: String?, owner: String?) -> some View {
        let checked = item.checked ?? false
        if #available(iOS 17.0, *), let lid = listId {
            // Interactive: toggle directly from the widget
            Button(intent: ToggleShoppingItemIntent(
                itemId: item.id ?? item.name,
                listId: lid,
                itemName: item.name,
                currentlyChecked: checked,
                owner: owner
            )) {
                rowContent(item)
            }
            .buttonStyle(.plain)
        } else {
            // Non-interactive: just display
            rowContent(item)
        }
    }

    private func rowContent(_ item: ShoppingSnapshot.Item) -> some View {
        let checked = item.checked ?? false
        return HStack(spacing: 8) {
            ZStack {
                Circle()
                    .stroke(checked ? accent : muted.opacity(0.6), lineWidth: 1.5)
                    .background(Circle().fill(checked ? accent : Color.clear))
                if checked { Image(systemName: "checkmark").font(.system(size: 9, weight: .bold)).foregroundStyle(Color.black.opacity(0.85)) }
            }
            .frame(width: 16, height: 16)
            Text(item.name)
                .font(.footnote)
                .strikethrough(checked, color: muted)
                .foregroundStyle(checked ? muted : ink)
                .lineLimit(1)
            Spacer(minLength: 0)
        }
    }
}

struct HoloShoppingWidget: Widget {
    let kind = "HoloShopping"
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: ShoppingProvider()) { entry in ShoppingView(entry: entry) }
            .configurationDisplayName("Shopping list")
            .description("What is left to buy.")
            .supportedFamilies([.systemSmall, .systemMedium])
    }
}

// MARK: Today with Holo (large)

struct TodayView: View {
    let entry: TodayEntry

    var body: some View {
        let locale = entry.profile?.locale ?? entry.kcal?.locale ?? entry.fridge?.locale ?? "en"
        let copy = WidgetCopy.for(locale)
        let extra = WidgetExtra.for(locale)
        let signedOut = (entry.profile?.signedOut ?? true) && (entry.fridge?.signedOut ?? true)
        Group {
            if signedOut {
                SignedOutBody(locale: locale, title: extra.titleToday)
            } else {
                VStack(alignment: .leading, spacing: 10) {
                    HStack(alignment: .top) {
                        VStack(alignment: .leading, spacing: 10) {
                            Eyebrow(text: extra.titleToday)
                            Text(extra.greeting(hour: Calendar.current.component(.hour, from: entry.date), firstName: entry.profile?.firstName ?? ""))
                                .font(.title3).fontWeight(.bold).foregroundStyle(ink).lineLimit(1).minimumScaleFactor(0.7)
                        }
                        Spacer(minLength: 8)
                        HoloMark(size: 40)
                    }

                    HStack(alignment: .center, spacing: 14) {
                        kcalBlock(copy, extra)
                        VStack(alignment: .leading, spacing: 6) {
                            if let k = entry.kcal, k.tier != "free", let r = k.remaining {
                                Text(copy.kcalLeft(r)).font(.headline).foregroundStyle(ink).lineLimit(1).minimumScaleFactor(0.8)
                            }
                            if let k = entry.kcal, k.tier != "free", let p = k.protein, let c = k.carbs, let f = k.fat {
                                Note(text: extra.macros(p, c, f))
                            }
                            if let fr = entry.fridge, !fr.signedOut {
                                // Longer locales ("2 використати скоро") do not fit side by side.
                                ViewThatFits(in: .horizontal) {
                                    HStack(spacing: 6) { fridgeChips(fr, extra) }
                                    VStack(alignment: .leading, spacing: 6) { fridgeChips(fr, extra) }
                                }
                            }
                        }
                        Spacer(minLength: 0)
                    }

                    dinnerCard(extra)

                    HStack(spacing: 8) {
                        Link(destination: Links.kcal) { ActionButton(text: extra.photoMeal, systemImage: "camera.fill", filled: true) }
                        Link(destination: Links.scan) { ActionButton(text: extra.scan, systemImage: "barcode.viewfinder") }
                        Link(destination: Links.kcal) { ActionButton(text: extra.sayIt, systemImage: "mic.fill") }
                    }

                    Spacer(minLength: 0)
                    holoLine(copy, extra)
                }
            }
        }
        .holoFrame(nil, dim: isDim(entry.kcal?.updatedAt ?? entry.fridge?.updatedAt, signedOut: signedOut))
    }

    @ViewBuilder
    private func fridgeChips(_ fr: FridgeSnapshot, _ extra: WidgetExtra) -> some View {
        if fr.expiring3d > 0 { Chip(text: extra.useSoonChip(fr.expiring3d), color: warm).fixedSize() }
        if let t = fr.total, t > 0 { Chip(text: extra.inFridge(t), color: accent).fixedSize() }
    }

    private func kcalBlock(_ copy: WidgetCopy, _ extra: WidgetExtra) -> some View {
        ZStack {
            if let k = entry.kcal, !k.signedOut, k.tier != "free", let target = k.target {
                let progress = CGFloat(k.eaten ?? 0) / CGFloat(max(target, 1))
                Ring(progress: progress, lineWidth: 9)
                VStack(spacing: 0) {
                    Text(k.eaten.map { WidgetExtra.number($0) } ?? "—")
                        .font(.system(size: 22, weight: .bold, design: .rounded)).foregroundStyle(ink).minimumScaleFactor(0.6)
                    Text(WidgetExtra.number(target)).font(.caption2).foregroundStyle(muted)
                }
                .padding(12)
            } else {
                Ring(progress: 0, lineWidth: 9)
                Link(destination: entry.kcal?.tier == "free" ? Links.pricing : Links.kcal) {
                    Text(entry.kcal?.tier == "free" ? copy.kcalLocked : copy.kcalSetTarget)
                        .font(.caption2).fontWeight(.semibold).foregroundStyle(muted).multilineTextAlignment(.center).padding(12)
                }
            }
        }
        .frame(width: 96, height: 96)
    }

    @ViewBuilder
    private func dinnerCard(_ extra: WidgetExtra) -> some View {
        if let m = entry.meals, !m.signedOut, m.tier == "premium", let slot = m.slots.first(where: { $0.active }) ?? m.slots.last {
            Link(destination: Links.mealPlan) {
                HStack(spacing: 10) {
                    ZStack {
                        RoundedRectangle(cornerRadius: 12, style: .continuous).fill(tile)
                        if let img = HoloSnapshot.image(slot.photo) {
                            Image(uiImage: img).resizable().scaledToFill()
                        } else {
                            Image(systemName: "fork.knife").foregroundStyle(muted)
                        }
                    }
                    .frame(width: 56, height: 56)
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    VStack(alignment: .leading, spacing: 2) {
                        Eyebrow(text: extra.slot(slot.slot))
                        Text(slot.title).font(.footnote).fontWeight(.semibold).foregroundStyle(ink).lineLimit(2).minimumScaleFactor(0.85)
                        if let k = slot.kcal { Note(text: "\(WidgetExtra.number(k)) \(extra.kcal)") }
                    }
                    Spacer(minLength: 0)
                }
                .padding(8)
                .background(RoundedRectangle(cornerRadius: 16, style: .continuous).fill(tile.opacity(0.6)))
            }
        } else if let m = entry.meals, !m.signedOut, m.tier == "premium" {
            Link(destination: Links.mealPlan) {
                HStack { Line(text: extra.noPlan, color: muted); Spacer(); Image(systemName: "chevron.right").font(.caption).foregroundStyle(muted) }
                    .padding(10)
                    .background(RoundedRectangle(cornerRadius: 16, style: .continuous).fill(tile.opacity(0.6)))
            }
        }
    }

    /// Holo's one line: the product to use first, or the calm empty sentence.
    private func holoLine(_ copy: WidgetCopy, _ extra: WidgetExtra) -> some View {
        let text: String = {
            guard let fr = entry.fridge, !fr.signedOut else { return "" }
            if fr.expiring3d == 0 { return copy.fridgeEmpty }
            if let first = fr.top.first { return extra.holoFirst(first.name) }
            return copy.fridgeCount(fr.expiring3d)
        }()
        return HStack(alignment: .center, spacing: 8) {
            HoloMark(size: 26)
            Text(text).font(.footnote).foregroundStyle(ink).lineLimit(2).minimumScaleFactor(0.85)
            Spacer(minLength: 0)
        }
        .opacity(text.isEmpty ? 0 : 1)
    }
}

struct HoloTodayWidget: Widget {
    let kind = "HoloToday"
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: TodayProvider()) { entry in TodayView(entry: entry) }
            .configurationDisplayName("Today with Holo")
            .description("Your day in one card: kcal, fridge, next meal, quick actions.")
            .supportedFamilies([.systemLarge])
    }
}

// MARK: This week

struct WeekView: View {
    let entry: WeekEntry

    var body: some View {
        let locale = entry.snapshot?.locale ?? "en"
        let extra = WidgetExtra.for(locale)
        Group {
            if let s = entry.snapshot, !s.signedOut {
                VStack(alignment: .leading, spacing: 4) {
                    HStack { Eyebrow(text: extra.titleWeek); Spacer(); HoloMark() }
                    if let pct = s.usedPct {
                        HStack(alignment: .firstTextBaseline, spacing: 4) {
                            Headline(text: "\(pct)%", size: 30)
                        }
                        Note(text: extra.usedInTime)
                    } else {
                        Spacer(minLength: 0)
                        Note(text: extra.weekEmpty)
                    }
                    Spacer(minLength: 0)
                    bars(s.bars)
                    if isStale(s.updatedAt, entryStale: entry.stale) { StaleNote(updatedAt: s.updatedAt, locale: s.locale) }
                }
            } else {
                SignedOutBody(locale: locale, title: extra.titleWeek)
            }
        }
        .holoFrame(Links.analytics, dim: isDim(entry.snapshot?.updatedAt, signedOut: entry.snapshot?.signedOut ?? true))
    }

    private func bars(_ values: [Int]) -> some View {
        let maxV = CGFloat(max(1, values.max() ?? 1))
        let weekday = Calendar.current.component(.weekday, from: entry.date) // 1 = Sunday
        let todayIndex = (weekday + 5) % 7 // Monday first
        return HStack(alignment: .bottom, spacing: 4) {
            ForEach(Array(values.prefix(7).enumerated()), id: \.offset) { i, v in
                RoundedRectangle(cornerRadius: 2, style: .continuous)
                    .fill(i == todayIndex ? accent : accent.opacity(0.35))
                    .frame(height: max(3, 22 * CGFloat(v) / maxV))
                    .frame(maxWidth: .infinity)
            }
        }
        .frame(height: 22)
        .accessibilityHidden(true)
    }
}

struct HoloWeekWidget: Widget {
    let kind = "HoloWeek"
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: WeekProvider()) { entry in WeekView(entry: entry) }
            .configurationDisplayName("This week")
            .description("Products used in time this week.")
            .supportedFamilies([.systemSmall])
    }
}

// MARK: Quick add

struct QuickAddView: View {
    @Environment(\.widgetFamily) private var family
    let entry: ProfileEntry

    var body: some View {
        let extra = WidgetExtra.for(entry.snapshot?.locale ?? "en")
        VStack(alignment: .leading, spacing: 6) {
            HStack { Eyebrow(text: extra.titleQuick); Spacer(); HoloMark() }
            Spacer(minLength: 0)
            if family == .systemSmall {
                // One tap target on a small widget (widgetURL); tiles match the mockup icon grid.
                VStack(spacing: 8) {
                    HStack(spacing: 8) {
                        QuickTile(label: extra.meal, systemImage: "camera.fill", filled: true)
                        QuickTile(label: extra.scan, systemImage: "barcode.viewfinder")
                    }
                    HStack(spacing: 8) {
                        QuickTile(label: extra.sayIt, systemImage: "mic.fill")
                        QuickTile(label: extra.list, systemImage: "cart")
                    }
                }
            } else {
                HStack(spacing: 8) {
                    Link(destination: Links.kcal) { QuickTile(label: extra.meal, systemImage: "camera.fill", filled: true) }
                    Link(destination: Links.scan) { QuickTile(label: extra.scan, systemImage: "barcode.viewfinder") }
                    Link(destination: Links.kcal) { QuickTile(label: extra.sayIt, systemImage: "mic.fill") }
                    Link(destination: Links.shopping) { QuickTile(label: extra.list, systemImage: "cart") }
                }
            }
            Spacer(minLength: 0)
        }
        .holoFrame(family == .systemSmall ? Links.kcal : nil, dim: false)
    }
}

struct HoloQuickAddWidget: Widget {
    let kind = "HoloQuickAdd"
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: ProfileProvider()) { entry in QuickAddView(entry: entry) }
            .configurationDisplayName("Quick add")
            .description("Log a meal, scan, say it, open the list.")
            .supportedFamilies([.systemSmall, .systemMedium])
    }
}

// MARK: Holo's mood, today's rituals, tonight's check-in (mockup 7)

/// Holo on his disc with the mood's glow: mint, amber when watchful, dimmed when sleepy.
private struct MoodDisc: View {
    let mood: String?
    var size: CGFloat = 64

    var body: some View {
        let glow: Color = mood == "watchful" ? warm : mood == "sleepy" ? muted : accent
        let strength: Double = mood == "glowing" ? 0.55 : mood == "sleepy" ? 0.15 : 0.4
        ZStack {
            Circle()
                .fill(RadialGradient(colors: [glow.opacity(strength), glow.opacity(0)], center: .center, startRadius: size * 0.3, endRadius: size))
                .frame(width: size * 2, height: size * 2)
            Circle().fill(Color("holoDisc")).frame(width: size, height: size)
            Image("HoloMascot").resizable().scaledToFit()
                .frame(width: size * 0.62, height: size * 0.62)
                .saturation(mood == "sleepy" ? 0 : 1)
                .opacity(mood == "sleepy" ? 0.7 : 1)
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

private func moodColor(_ mood: String?) -> Color {
    mood == "watchful" ? warm : mood == "sleepy" ? muted : accent
}

struct MoodView: View {
    let entry: RhythmEntry

    var body: some View {
        let locale = entry.snapshot?.locale ?? "en"
        Group {
            if let s = entry.snapshot, !s.signedOut, let state = entry.state {
                VStack(alignment: .leading, spacing: 4) {
                    HStack { Spacer(); MoodDisc(mood: state.mood) }
                    Spacer(minLength: 0)
                    if let word = state.word {
                        Text(word.uppercased())
                            .font(.caption2).fontWeight(.semibold).tracking(0.8)
                            .foregroundStyle(moodColor(state.mood))
                            .lineLimit(1).minimumScaleFactor(0.8)
                    }
                    if let line = state.line {
                        Text(line).font(.footnote).fontWeight(.semibold).foregroundStyle(ink)
                            .lineLimit(3).minimumScaleFactor(0.8)
                    }
                    if entry.stale { StaleNote(updatedAt: s.updatedAt, locale: s.locale) }
                }
            } else {
                SignedOutBody(locale: locale, title: "Holo")
            }
        }
        .holoFrame(Links.inventory, dim: entry.dim && !(entry.snapshot?.signedOut ?? true))
    }
}

struct HoloMoodWidget: Widget {
    let kind = "HoloMood"
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: RhythmProvider()) { entry in MoodView(entry: entry) }
            .configurationDisplayName("Holo's mood")
            .description("How Holo feels about your fridge today.")
            .supportedFamilies([.systemSmall])
    }
}

/// A ritual's circle: a turquoise check once done, a dashed ring with its icon until then.
private struct StepCircle: View {
    let done: Bool
    let systemImage: String
    var size: CGFloat = 36

    var body: some View {
        ZStack {
            if done {
                Circle().fill(accent)
                Image(systemName: "checkmark").font(.system(size: size * 0.36, weight: .bold)).foregroundStyle(Color.black.opacity(0.85))
            } else {
                Circle().stroke(muted.opacity(0.7), style: StrokeStyle(lineWidth: 1.5, dash: [3, 3]))
                Image(systemName: systemImage).font(.system(size: size * 0.4, weight: .semibold)).foregroundStyle(muted)
            }
        }
        .frame(width: size, height: size)
    }
}

struct RitualsView: View {
    let entry: RhythmEntry
    /// Look inside, Rescue one item, Evening check-in.
    private let icons = ["refrigerator", "checkmark", "fork.knife"]

    var body: some View {
        let locale = entry.snapshot?.locale ?? "en"
        Group {
            if let s = entry.snapshot, !s.signedOut, let state = entry.state {
                VStack(alignment: .leading, spacing: 6) {
                    HStack {
                        Eyebrow(text: s.copy.title)
                        Spacer()
                        Text(state.count).font(.footnote).fontWeight(.bold).foregroundStyle(accent).lineLimit(1)
                    }
                    Spacer(minLength: 0)
                    HStack(spacing: 10) {
                        ForEach(Array(state.steps.prefix(icons.count).enumerated()), id: \.offset) { i, step in
                            StepCircle(done: step.done, systemImage: icons[i]).accessibilityLabel(step.label)
                        }
                        Spacer(minLength: 0)
                    }
                    Spacer(minLength: 0)
                    Text(state.status).font(.footnote).foregroundStyle(ink).lineLimit(2).minimumScaleFactor(0.8)
                    if entry.stale { StaleNote(updatedAt: s.updatedAt, locale: s.locale) }
                }
            } else {
                SignedOutBody(locale: locale, title: entry.snapshot?.copy.title ?? "")
            }
        }
        .holoFrame(Links.inventory, dim: entry.dim && !(entry.snapshot?.signedOut ?? true))
    }
}

struct HoloRitualsWidget: Widget {
    let kind = "HoloRituals"
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: RhythmProvider()) { entry in RitualsView(entry: entry) }
            .configurationDisplayName("Today's rituals")
            .description("Look inside, rescue one item, tell Holo how tonight went.")
            .supportedFamilies([.systemSmall])
    }
}

/// Lock Screen: "How did tonight go?" with three answers; before the check-in time "At 19:30",
/// once answered "Noted." and Holo's line. iOS tints the Lock Screen in one colour.
struct CheckinView: View {
    let entry: RhythmEntry

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            if let s = entry.snapshot, !s.signedOut, let moment = entry.moment {
                let answered = entry.checkin == "answered"
                HStack(spacing: 6) {
                    ZStack {
                        AccessoryWidgetBackground().clipShape(Circle())
                        Image("HoloMascot").resizable().scaledToFit().padding(2)
                    }
                    .frame(width: 18, height: 18)
                    .accessibilityHidden(true)
                    Text(answered ? s.copy.noted : s.copy.question)
                        .font(.headline).lineLimit(1).minimumScaleFactor(0.7)
                        .widgetAccentable()
                }
                switch entry.checkin {
                case "open":
                    HStack(spacing: 4) {
                        answer(s.copy.cooked, "cooked", moment, s, filled: true)
                        answer(s.copy.ateOut, "ate_out", moment, s)
                        answer(s.copy.skipped, "skipped", moment, s)
                    }
                case "later":
                    if let at = moment.checkinAt { Text(at).font(.caption) }
                default:
                    if let line = entry.state?.line { Text(line).font(.caption2).lineLimit(2).minimumScaleFactor(0.8) }
                }
            } else {
                Text(WidgetCopy.for(entry.snapshot?.locale ?? "en").signedOut).font(.caption2)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .widgetURL(Links.inventory)
        .containerBackground(.clear, for: .widget)
    }

    private func answer(_ label: String, _ outcome: String, _ moment: RhythmSnapshot.Moment, _ s: RhythmSnapshot, filled: Bool = false) -> some View {
        Button(intent: CheckinIntent(outcome: outcome, day: moment.day, owner: s.owner)) {
            Text(label)
                .font(.caption2).fontWeight(.semibold)
                .lineLimit(1).minimumScaleFactor(0.6)
                .foregroundStyle(filled ? Color.black : Color.white)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 5)
                .background(Capsule().fill(filled ? Color.white : Color.white.opacity(0.22)))
        }
        .buttonStyle(.plain)
    }
}

struct HoloCheckinWidget: Widget {
    let kind = "HoloCheckin"
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: RhythmProvider()) { entry in CheckinView(entry: entry) }
            .configurationDisplayName("Tonight's check-in")
            .description("Tell Holo how tonight went from the Lock Screen.")
            .supportedFamilies([.accessoryRectangular])
    }
}

// MARK: Tonight (14 Dec 2026)

struct TonightView: View {
    @Environment(\.widgetFamily) private var family
    let entry: TonightEntry

    var body: some View {
        switch family {
        case .accessoryRectangular:
            rectangular
        default:
            home
        }
    }

    private var home: some View {
        Group {
            if let s = entry.snapshot, !s.signedOut {
                VStack(alignment: .leading, spacing: 4) {
                    HStack { Eyebrow(text: s.eyebrow); Spacer(); HoloMark() }
                    Spacer(minLength: 0)
                    if let title = s.title {
                        Text(title)
                            .font(.system(size: 16, weight: .semibold, design: .rounded))
                            .foregroundStyle(ink)
                            .lineLimit(family == .systemSmall ? 3 : 2)
                            .minimumScaleFactor(0.8)
                        if !s.meta.isEmpty { Note(text: s.meta) }
                    } else {
                        Line(text: s.empty, color: muted)
                    }
                    Spacer(minLength: 0)
                    if isStale(s.updatedAt, entryStale: entry.stale) { StaleNote(updatedAt: s.updatedAt, locale: s.locale) }
                }
            } else {
                SignedOutBody(locale: entry.snapshot?.locale ?? "en", title: entry.snapshot?.eyebrow ?? "Tonight")
            }
        }
        .holoFrame(link, dim: isDim(entry.snapshot?.updatedAt, signedOut: entry.snapshot?.signedOut ?? true))
    }

    private var rectangular: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text((entry.snapshot?.eyebrow ?? "Tonight").uppercased()).font(.caption2).fontWeight(.semibold).widgetAccentable()
            if let s = entry.snapshot, !s.signedOut {
                if let title = s.title {
                    Text(title).font(.footnote).fontWeight(.semibold).lineLimit(1)
                    if !s.meta.isEmpty { Text(s.meta).font(.caption2).lineLimit(1) }
                } else {
                    Text(s.empty).font(.caption2).lineLimit(2)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .widgetURL(link)
        .containerBackground(.clear, for: .widget)
    }

    /// Without a dish the card opens the quick fridge fill: products first, then dinner.
    private var link: URL {
        if let s = entry.snapshot, !s.signedOut, s.title == nil { return Links.quickFridge }
        return Links.cookNow
    }
}

struct HoloTonightWidget: Widget {
    let kind = "HoloTonight"
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: TonightProvider()) { entry in TonightView(entry: entry) }
            .configurationDisplayName("Tonight")
            .description("One dish from your fridge for tonight.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular])
    }
}

// MARK: Bundle

@main
struct HoloWidgetsBundle: WidgetBundle {
    var body: some Widget {
        HoloTodayWidget()
        HoloFridgeWidget()
        HoloTonightWidget()
        HoloKcalWidget()
        HoloMealsWidget()
        HoloShoppingWidget()
        HoloWeekWidget()
        HoloQuickAddWidget()
        HoloMoodWidget()
        HoloRitualsWidget()
        HoloCheckinWidget()
        if #available(iOS 16.1, *) {
            CookingLiveActivity()
        }
    }
}
