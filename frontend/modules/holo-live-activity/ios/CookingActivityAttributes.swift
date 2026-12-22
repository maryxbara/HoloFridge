// Shared with targets/widgets/LiveActivity.swift — ActivityKit matches on
// the type name and fields, so both copies must stay identical.

import ActivityKit
import Foundation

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
