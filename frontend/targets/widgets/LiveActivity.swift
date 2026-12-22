// Holo Live Activity for cooking timers (13 Oct; lock-screen layout matches
// the approved mockup: robot, step + minutes left, countdown, progress).

import ActivityKit
import SwiftUI
import WidgetKit

// MARK: - Activity Attributes

/// Must stay identical to modules/holo-live-activity/ios/CookingActivityAttributes.swift.
public struct CookingActivityAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        public var step: String
        public var secondsRemaining: Int?
        public var endsAt: String?
        public var paused: Bool
    }

    public var recipeTitle: String
    public var totalSteps: Int
    public var currentStep: Int
    public var recipeId: String
}

// MARK: - Live Activity Views

@available(iOS 16.1, *)
struct CookingLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: CookingActivityAttributes.self) { context in
            LockScreenView(context: context)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    HStack(spacing: 6) {
                        LiveHoloMark(size: 22)
                        Text("Holo")
                            .font(.caption)
                            .fontWeight(.semibold)
                    }
                }
                DynamicIslandExpandedRegion(.trailing) {
                    countdown(context)
                        .font(.title3)
                        .fontWeight(.bold)
                        .monospacedDigit()
                        .foregroundStyle(Color("$accent"))
                }
                DynamicIslandExpandedRegion(.center) {
                    VStack(spacing: 2) {
                        Text(stepLine(context))
                            .font(.subheadline)
                            .fontWeight(.semibold)
                            .lineLimit(2)
                            .multilineTextAlignment(.center)
                        Text(context.attributes.recipeTitle)
                            .font(.caption)
                            .foregroundStyle(Color("muted"))
                            .lineLimit(1)
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    ProgressView(value: Double(context.attributes.currentStep), total: Double(max(context.attributes.totalSteps, 1)))
                        .tint(Color("$accent"))
                }
            } compactLeading: {
                LiveHoloMark(size: 18)
            } compactTrailing: {
                countdown(context)
                    .monospacedDigit()
                    .frame(minWidth: 40)
            } minimal: {
                LiveHoloMark(size: 16)
            }
            .widgetURL(URL(string: "holo-fridge://recipe/\(context.attributes.recipeId)"))
        }
    }
}

@available(iOS 16.1, *)
private func minutesLeft(_ state: CookingActivityAttributes.ContentState) -> Int? {
    if let s = state.secondsRemaining { return max(0, s / 60) }
    if let endsAt = state.endsAt, let date = ISO8601DateFormatter().date(from: endsAt) {
        return max(0, Int(date.timeIntervalSinceNow / 60))
    }
    return nil
}

@available(iOS 16.1, *)
private func stepLine(_ context: ActivityViewContext<CookingActivityAttributes>) -> String {
    if context.state.paused { return context.state.step }
    if let m = minutesLeft(context.state) {
        return "\(context.state.step), \(m) min left"
    }
    return context.state.step
}

@available(iOS 16.1, *)
@ViewBuilder
private func countdown(_ context: ActivityViewContext<CookingActivityAttributes>) -> some View {
    if let endsAt = context.state.endsAt, let date = ISO8601DateFormatter().date(from: endsAt), !context.state.paused {
        Text(timerInterval: Date()...date, countsDown: true)
    } else if context.state.paused {
        Text("Paused").foregroundStyle(Color("muted"))
    } else {
        Text("--:--").foregroundStyle(Color("muted"))
    }
}

/// Holo on its disc, the same mark the widgets carry.
private struct LiveHoloMark: View {
    var size: CGFloat = 36
    var body: some View {
        ZStack {
            Circle().fill(Color("$accent").opacity(0.18))
            Circle().fill(Color("holoDisc")).padding(size * 0.1)
            Image("HoloMascot").resizable().scaledToFit().frame(width: size * 0.6, height: size * 0.6)
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

@available(iOS 16.1, *)
private struct LockScreenView: View {
    let context: ActivityViewContext<CookingActivityAttributes>

    var body: some View {
        VStack(spacing: 10) {
            HStack(spacing: 12) {
                LiveHoloMark(size: 36)
                VStack(alignment: .leading, spacing: 2) {
                    Text("Holo Fridge · Cooking")
                        .font(.caption)
                        .foregroundStyle(Color("muted"))
                    Text(stepLine(context))
                        .font(.subheadline)
                        .fontWeight(.semibold)
                        .foregroundStyle(Color("ink"))
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                }
                Spacer(minLength: 8)
                countdown(context)
                    .font(.title2)
                    .fontWeight(.bold)
                    .monospacedDigit()
                    .foregroundStyle(Color("ink"))
            }
            ProgressView(value: Double(context.attributes.currentStep), total: Double(max(context.attributes.totalSteps, 1)))
                .tint(Color("$accent"))
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .activityBackgroundTint(Color("$widgetBackground"))
        .activitySystemActionForegroundColor(Color("ink"))
    }
}
