// Holo Live Activity native module (13 Oct).
// Exposes ActivityKit controls to JavaScript for cooking timers.

import ExpoModulesCore
import ActivityKit
import Foundation

public class HoloLiveActivityModule: Module {
    public func definition() -> ModuleDefinition {
        Name("HoloLiveActivity")

        // Check if Live Activities are available (iOS 16.1+, device support, user enabled)
        Function("isAvailable") { () -> Bool in
            if #available(iOS 16.1, *) {
                return ActivityAuthorizationInfo().areActivitiesEnabled
            }
            return false
        }

        // Start a cooking timer Live Activity
        AsyncFunction("startCookingActivity") { (params: CookingParams) -> String? in
            guard #available(iOS 16.1, *) else { return nil }
            guard ActivityAuthorizationInfo().areActivitiesEnabled else { return nil }

            let attributes = CookingActivityAttributes(
                recipeTitle: params.recipeTitle,
                totalSteps: params.totalSteps,
                currentStep: params.currentStep,
                recipeId: params.recipeId
            )

            let initialState = CookingActivityAttributes.ContentState(
                step: params.step,
                secondsRemaining: params.secondsRemaining,
                endsAt: params.endsAt,
                paused: params.paused ?? false
            )

            do {
                let activity = try Activity.request(
                    attributes: attributes,
                    contentState: initialState,
                    pushType: nil
                )
                return activity.id
            } catch {
                print("[HoloLiveActivity] Failed to start: \(error)")
                return nil
            }
        }

        // Update an existing activity's state (new step, time remaining, etc.)
        AsyncFunction("updateCookingActivity") { (activityId: String, state: StateParams) -> Bool in
            guard #available(iOS 16.1, *) else { return false }

            let newState = CookingActivityAttributes.ContentState(
                step: state.step,
                secondsRemaining: state.secondsRemaining,
                endsAt: state.endsAt,
                paused: state.paused ?? false
            )

            Task {
                for activity in Activity<CookingActivityAttributes>.activities {
                    if activity.id == activityId {
                        await activity.update(using: newState)
                        return
                    }
                }
            }
            return true
        }

        // End the activity (cooking complete or cancelled)
        AsyncFunction("endCookingActivity") { (activityId: String, dismissalPolicy: String?) -> Bool in
            guard #available(iOS 16.1, *) else { return false }

            Task {
                for activity in Activity<CookingActivityAttributes>.activities {
                    if activity.id == activityId {
                        let finalState = CookingActivityAttributes.ContentState(
                            step: "Done",
                            secondsRemaining: nil,
                            endsAt: nil,
                            paused: false
                        )
                        let policy: ActivityUIDismissalPolicy = dismissalPolicy == "immediate" ? .immediate : .default
                        await activity.end(using: finalState, dismissalPolicy: policy)
                        return
                    }
                }
            }
            return true
        }

        // Get all active cooking activities
        Function("getActiveCookingActivities") { () -> [[String: Any]] in
            guard #available(iOS 16.1, *) else { return [] }

            return Activity<CookingActivityAttributes>.activities.map { activity in
                [
                    "id": activity.id,
                    "recipeId": activity.attributes.recipeId,
                    "recipeTitle": activity.attributes.recipeTitle,
                    "currentStep": activity.attributes.currentStep,
                    "totalSteps": activity.attributes.totalSteps,
                    "step": activity.contentState.step,
                    "secondsRemaining": activity.contentState.secondsRemaining as Any,
                    "paused": activity.contentState.paused
                ]
            }
        }
    }
}

// MARK: - Parameter structs

struct CookingParams: Record {
    @Field var recipeId: String
    @Field var recipeTitle: String
    @Field var totalSteps: Int
    @Field var currentStep: Int
    @Field var step: String
    @Field var secondsRemaining: Int?
    @Field var endsAt: String?
    @Field var paused: Bool?
}

struct StateParams: Record {
    @Field var step: String
    @Field var secondsRemaining: Int?
    @Field var endsAt: String?
    @Field var paused: Bool?
}
