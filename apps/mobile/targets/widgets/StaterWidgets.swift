import WidgetKit
import SwiftUI

struct UpsideWidgetSnapshot: Codable {
    let currency: String
    let netWorthMinor: String
    let monthlyExpenseMinor: String
    let monthlySubscriptionsMinor: String
    let activeSubscriptionsCount: Int
    let upcomingSubscriptions: [UpcomingSub]
    let updatedAt: String

    struct UpcomingSub: Codable, Identifiable {
        let id: String
        let name: String
        let nextRenewalDate: String
        let brandColor: String
        let amountMinor: String
        let currency: String
    }
}

struct UpsideWidgetEntry: TimelineEntry {
    let date: Date
    let snapshot: UpsideWidgetSnapshot?
}

struct UpsideWidgetProvider: TimelineProvider {
    private let suiteName = "group.app.upside.finance"
    private let key = "Upside_widget_snapshot_v1"

    func placeholder(in context: Context) -> UpsideWidgetEntry {
        UpsideWidgetEntry(date: Date(), snapshot: nil)
    }

    func getSnapshot(in context: Context, completion: @escaping (UpsideWidgetEntry) -> Void) {
        completion(UpsideWidgetEntry(date: Date(), snapshot: loadSnapshot()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<UpsideWidgetEntry>) -> Void) {
        let entry = UpsideWidgetEntry(date: Date(), snapshot: loadSnapshot())
        let nextUpdate = Calendar.current.date(byAdding: .minute, value: 30, to: Date()) ?? Date()
        completion(Timeline(entries: [entry], policy: .after(nextUpdate)))
    }

    private func loadSnapshot() -> UpsideWidgetSnapshot? {
        guard let defaults = UserDefaults(suiteName: suiteName),
              let raw = defaults.string(forKey: key),
              let data = raw.data(using: .utf8) else {
            return nil
        }
        return try? JSONDecoder().decode(UpsideWidgetSnapshot.self, from: data)
    }
}

func formatMinor(_ minorStr: String, currency: String) -> String {
    let minor = Double(minorStr) ?? 0
    let value = minor / 100.0
    let formatter = NumberFormatter()
    formatter.numberStyle = .currency
    formatter.currencyCode = currency
    formatter.locale = Locale(identifier: "pt_BR")
    return formatter.string(from: NSNumber(value: value)) ?? "\(currency) \(value)"
}

struct UpsideWidgetView: View {
    var entry: UpsideWidgetEntry

    var body: some View {
        ZStack {
            Color(red: 0.07, green: 0.07, blue: 0.07)
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Text("Upside")
                        .font(.caption2.bold())
                        .foregroundColor(Color(red: 0.95, green: 0.42, blue: 0.13))
                    Spacer()
                    if let snap = entry.snapshot {
                        Text("\(snap.activeSubscriptionsCount) assin.")
                            .font(.caption2)
                            .foregroundColor(.gray)
                    }
                }

                if let snap = entry.snapshot {
                    Text(formatMinor(snap.netWorthMinor, currency: snap.currency))
                        .font(.title3.bold())
                        .foregroundColor(.white)
                        .monospacedDigit()
                        .minimumScaleFactor(0.75)

                    Divider().background(Color.white.opacity(0.1))

                    ForEach(snap.upcomingSubscriptions.prefix(2)) { sub in
                        HStack {
                            Text(sub.name)
                                .font(.caption)
                                .foregroundColor(.white)
                                .lineLimit(1)
                            Spacer()
                            Text(formatMinor(sub.amountMinor, currency: sub.currency))
                                .font(.caption.bold())
                                .foregroundColor(.gray)
                                .monospacedDigit()
                        }
                    }
                } else {
                    Text("Abra o Upside para sincronizar")
                        .font(.caption)
                        .foregroundColor(.gray)
                }
            }
            .padding(14)
        }
    }
}

@main
struct UpsideWidgets: Widget {
    let kind: String = "UpsideWidgets"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: UpsideWidgetProvider()) { entry in
            UpsideWidgetView(entry: entry)
        }
        .configurationDisplayName("Upside · Patrimônio & Assinaturas")
        .description("Acompanhe seu patrimônio líquido e próximas renovações.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}
