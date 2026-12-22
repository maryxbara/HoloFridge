// Holo Fridge App Clip: "how to keep it". Dark lux, one search field, Holo's answer in a glass card,
// and the full app one tap away. Text and figures come only from Storage.json.
import SwiftUI
import StoreKit

struct ClipItem: Decodable, Identifiable, Hashable {
  let key: String
  let name: String
  let sentence: String
  let row: String
  var id: String { key }
}

struct ClipLanguage: Decodable {
  let prompt: String
  let unknown: String
  let source: String
  let items: [ClipItem]
}

enum ClipData {
  static let all: [String: ClipLanguage] = {
    guard let url = Bundle.main.url(forResource: "Storage", withExtension: "json"),
          let data = try? Data(contentsOf: url),
          let decoded = try? JSONDecoder().decode([String: ClipLanguage].self, from: data) else { return [:] }
    return decoded
  }()

  static var code: String {
    let preferred = Locale.preferredLanguages.first ?? "en"
    let lang = String(preferred.prefix(2))
    return all[lang] != nil ? lang : "en"
  }

  static var current: ClipLanguage? { all[code] ?? all["en"] }
}

enum ClipCopy {
  static let get: [String: String] = [
    "en": "Get Holo Fridge", "uk": "Отримати Holo Fridge", "ru": "Скачать Holo Fridge", "lt": "Gauti Holo Fridge",
    "pl": "Pobierz Holo Fridge", "de": "Holo Fridge laden", "fr": "Obtenir Holo Fridge", "es": "Obtener Holo Fridge",
    "it": "Scarica Holo Fridge", "pt": "Obter o Holo Fridge", "nl": "Holo Fridge downloaden", "sv": "Hämta Holo Fridge",
    "da": "Hent Holo Fridge", "fi": "Lataa Holo Fridge", "ro": "Descarcă Holo Fridge",
  ]
  static let search: [String: String] = [
    "en": "Milk, bread, avocado…", "uk": "Молоко, хліб, авокадо…", "ru": "Молоко, хлеб, авокадо…", "lt": "Pienas, duona, avokadas…",
    "pl": "Mleko, chleb, awokado…", "de": "Milch, Brot, Avocado…", "fr": "Lait, pain, avocat…", "es": "Leche, pan, aguacate…",
    "it": "Latte, pane, avocado…", "pt": "Leite, pão, abacate…", "nl": "Melk, brood, avocado…", "sv": "Mjölk, bröd, avokado…",
    "da": "Mælk, brød, avocado…", "fi": "Maito, leipä, avokado…", "ro": "Lapte, pâine, avocado…",
  ]
  static func t(_ table: [String: String]) -> String { table[ClipData.code] ?? table["en"]! }
}

private let ink = Color(red: 0.96, green: 0.95, blue: 0.92)
private let muted = Color(red: 0.60, green: 0.58, blue: 0.55)
private let gold = Color(red: 0.85, green: 0.75, blue: 0.54)
private let teal = Color(red: 0.18, green: 0.77, blue: 0.71)

@main
struct HoloClipApp: App {
  var body: some Scene {
    WindowGroup { ClipView().preferredColorScheme(.dark) }
  }
}

struct ClipView: View {
  @State private var query = ""
  @State private var picked: ClipItem?
  @State private var showOverlay = false
  private let lang = ClipData.current

  private var matches: [ClipItem] {
    let items = lang?.items ?? []
    let q = query.trimmingCharacters(in: .whitespaces).lowercased()
    if q.isEmpty { return items }
    return items.filter { $0.name.lowercased().contains(q) || $0.key.contains(q) }
  }

  var body: some View {
    ZStack {
      LinearGradient(colors: [Color(red: 0.07, green: 0.08, blue: 0.08), Color(red: 0.035, green: 0.04, blue: 0.04)], startPoint: .top, endPoint: .bottom)
        .ignoresSafeArea()
      RadialGradient(colors: [teal.opacity(0.18), .clear], center: .topTrailing, startRadius: 10, endRadius: 360)
        .ignoresSafeArea()

      VStack(alignment: .leading, spacing: 0) {
        HStack(spacing: 12) {
          ZStack {
            Circle().fill(RadialGradient(colors: [Color(red: 0.6, green: 0.91, blue: 0.87), teal, Color(red: 0.1, green: 0.43, blue: 0.4)], center: .init(x: 0.4, y: 0.35), startRadius: 2, endRadius: 34))
            Image("HoloMascot").resizable().scaledToFit().padding(9)
          }
          .frame(width: 56, height: 56)
          .shadow(color: teal.opacity(0.45), radius: 18)
          VStack(alignment: .leading, spacing: 3) {
            Text("HOLO FRIDGE").font(.system(size: 10.5, weight: .semibold)).tracking(3.2).foregroundStyle(gold)
            Text(lang?.prompt ?? "").font(.system(size: 17, weight: .semibold)).foregroundStyle(ink).fixedSize(horizontal: false, vertical: true)
          }
        }
        .padding(.top, 18)

        HStack(spacing: 10) {
          Image(systemName: "magnifyingglass").foregroundStyle(muted)
          TextField("", text: $query, prompt: Text(ClipCopy.t(ClipCopy.search)).foregroundColor(muted))
            .foregroundStyle(ink)
            .autocorrectionDisabled()
            .onChange(of: query) { _, _ in picked = nil }
        }
        .padding(.horizontal, 18).frame(height: 52)
        .background(RoundedRectangle(cornerRadius: 26).fill(Color.white.opacity(0.05)))
        .overlay(RoundedRectangle(cornerRadius: 26).stroke(Color.white.opacity(0.09), lineWidth: 1))
        .padding(.top, 22)

        if let item = picked ?? (matches.count == 1 ? matches.first : nil) {
          AnswerCard(item: item, source: lang?.source ?? "").padding(.top, 18)
        } else if matches.isEmpty {
          Text(lang?.unknown ?? "").font(.system(size: 14)).foregroundStyle(muted).padding(.top, 18)
        }

        ScrollView(showsIndicators: false) {
          FlowChips(items: matches) { picked = $0 }
            .padding(.top, 16).padding(.bottom, 110)
        }
      }
      .padding(.horizontal, 22)

      VStack {
        Spacer()
        Button { showOverlay = true } label: {
          Text(ClipCopy.t(ClipCopy.get)).font(.system(size: 16, weight: .semibold)).foregroundStyle(Color(red: 0.02, green: 0.07, blue: 0.06))
            .frame(maxWidth: .infinity).frame(height: 54)
            .background(Capsule().fill(LinearGradient(colors: [Color(red: 0.37, green: 0.88, blue: 0.83), teal], startPoint: .top, endPoint: .bottom)))
            .shadow(color: teal.opacity(0.5), radius: 16, y: 8)
        }
        .padding(.horizontal, 22).padding(.bottom, 12)
      }
    }
    .appStoreOverlay(isPresented: $showOverlay) { SKOverlay.AppClipConfiguration(position: .bottom) }
  }
}

struct AnswerCard: View {
  let item: ClipItem
  let source: String
  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      Text(item.name.uppercased()).font(.system(size: 10, weight: .semibold)).tracking(2.6).foregroundStyle(teal)
      Text(item.sentence).font(.system(size: 16)).foregroundStyle(ink).fixedSize(horizontal: false, vertical: true)
      Divider().overlay(Color.white.opacity(0.08)).padding(.vertical, 4)
      Text(item.row).font(.system(size: 13)).foregroundStyle(muted)
      Text(source).font(.system(size: 11)).foregroundStyle(muted.opacity(0.7)).padding(.top, 2)
    }
    .padding(18)
    .background(RoundedRectangle(cornerRadius: 24).fill(LinearGradient(colors: [Color(red: 0.24, green: 0.25, blue: 0.25), Color(red: 0.11, green: 0.12, blue: 0.11)], startPoint: .topLeading, endPoint: .bottomTrailing)))
    .overlay(RoundedRectangle(cornerRadius: 24).stroke(Color.white.opacity(0.12), lineWidth: 1))
  }
}

struct FlowChips: View {
  let items: [ClipItem]
  let onPick: (ClipItem) -> Void
  var body: some View {
    LazyVGrid(columns: [GridItem(.adaptive(minimum: 104), spacing: 8)], alignment: .leading, spacing: 8) {
      ForEach(items) { item in
        Button { onPick(item) } label: {
          Text(item.name).font(.system(size: 13, weight: .medium)).foregroundStyle(ink).lineLimit(1)
            .padding(.horizontal, 12).frame(maxWidth: .infinity, minHeight: 36)
            .background(Capsule().fill(Color.white.opacity(0.04)))
            .overlay(Capsule().stroke(Color.white.opacity(0.10), lineWidth: 1))
        }
      }
    }
  }
}
