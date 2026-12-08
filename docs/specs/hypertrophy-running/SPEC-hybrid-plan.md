# Spec for Plan Enrollment and Weekly Tracking

Module: `hybrid-plan` · [Capability map](CAPABILITY_MAP.md)

## Objective

Let the user start the PDF’s 16-week programme from IronForge, keep logging their current routine, and see the week’s planned and completed sessions together. The plan is opt-in and uses the existing local app state. The current routine remains editable and its normal lifting progression continues during and after the programme.

## Enrollment and weekly view

- Add a Plan entry point from the existing Log flow. Before activation, show the four lifting slots and which current workouts they map to. Preselect visible Days 1–4 in order for Monday, Tuesday, Thursday, and Friday. Let the user correct the one-to-one mapping before activation. Store stable workout IDs and display the current titles. If a workout ID is later unavailable, flag that slot for explicit reassignment and preserve completed entries.
- Show Monday, Tuesday, Thursday, and Friday lifting, optional Wednesday recovery, Saturday primary run, and Sunday rest with an optional relaxed walk. Each planned session links to its relevant prescription or workout. Display planned and completed states clearly, and allow the user to review prior weeks. Wednesday and Sunday carry no completion requirement.
- Days are schedule labels. A live lifting workout credits its mapped slot for the week it started in. **Log Missed Workout** credits that slot for the week of the selected training date while the plan is active, including earlier weeks of the enrollment. Multiple completions can remain in history and count once per slot. Show the total out of four near the week heading. A primary run can likewise be logged on a different day.
- Use local Monday-start weeks. The week containing activation is Week 1. Capture the assigned week and slot when a lifting session starts and when a run is first saved, so crossing midnight, travelling, or later remapping keeps the credited week stable. The weekly view keeps tracking if repeats take the programme beyond Week 16. Show calendar week and running stage separately.
- Start plan workouts through the normal live Log flow. Keep the existing active-workout guard. Activation or ending the programme leaves any in-progress session available to resume with the prescription it began with. Ending an enrollment is explicit, disables plan prescriptions for newly begun sessions, and keeps its past activity readable. Preserve the existing standalone workout flow for users without an active plan.

## Persistence and history

- Store one active enrollment at a time with a stable enrollment ID, activation date, mapped workout IDs, and end state. Store completion against that ID, the assigned week and slot, and a stable workout record ID or run ID. Show completion from saved records rather than separately maintained checkmarks. Deleting a lifting record through the existing History action also removes its credit if it was the last qualifying record for the slot.
- Link plan lifting metadata to the existing `ActiveSession` and `SessionRecord`. Retain the original `sourceWorkoutId` and existing lifting fields. Keep run data separate from lifting records so cardio never enters lifting history calculations. Use the existing persistence queue and a consistent app-state write for each completion. Repeated Save or Finish actions must have one result. A failed save must be visible and allow retry with the same identity.
- Extend the existing state migration and backup round trip additively. Older installs and backups load with no enrollment or plan history, retaining their routine, lifting history, and active workout. Malformed plan data must be handled without losing valid lifting data. Preserve completed activity and snapshots on restore and relaunch.
- Keep the feature local. Scope exclusions are live interval timing, GPS, nutrition tracking, HealthKit, routine redesign, and automatic rescheduling.

## Defaults for review

- Activation happens within the current local Monday-start week. Default mapping follows the four visible days, is reviewed once, and can be corrected if a mapped workout disappears.
- Training can continue beyond Week 16 when the user repeats stages. The user explicitly ends the plan. The optional Wednesday prescription follows the current running stage.
- Check off a run in the current week. The 5 km cap stays in the prescription. See the [run logging rules](SPEC-treadmill-progression.md#run-logging).

## Implementation and verification

Use the existing TypeScript, React Native, and Expo app. Keep calendar and enrollment rules in `src/domain/`, state wiring in `App.tsx` and `src/storage/`, and the Plan view in `src/screens/`. Keep domain and storage tests beside their modules using Vitest. Pass a typed enrollment identity and planned slot to each logging flow. Derive the weekly view from saved data with pure selectors.

```ts
type PlanSlot = "monday-lift" | "tuesday-lift" | "thursday-lift" | "friday-lift"
  | "wednesday-optional" | "saturday-primary";

type PlannedSessionRef = { enrollmentId: string; week: number; slot: PlanSlot };
```

Acceptance checks:

- Activation leaves the saved routine and all existing records intact. Reordered display or edited workout titles retain the mapping by ID.
- A Tuesday workout completed Wednesday credits Tuesday. A started workout survives relaunch and its assigned week survives a midnight or week boundary. Removing the sole completed workout clears the slot.
- A Sunday workout entered Monday through **Log Missed Workout** credits the prior week. Multiple sessions linked to the same slot count once. Previously backfilled workouts in the active enrollment receive credit on upgrade when their workout IDs match.
- A skipped Wednesday or missed Saturday causes no automatic progression. Repeating beyond Week 16 remains possible.
- Existing state and backup fixtures load successfully. New state restores the enrollment, stage, planned workout snapshots, run logs, and completion indicators. Failed and repeated completion actions preserve data and prevent duplicates.
- On the iPhone, the Plan view and both logging flows are readable in portrait and support Dynamic Type, VoiceOver labels and checked states, and 44-point effective touch targets.

Run from the repo root after implementation:

```sh
npm test
npx tsc --noEmit
git diff --check
xcodebuild -workspace ios/GymJournal.xcworkspace -scheme GymJournal -configuration Release -destination 'generic/platform=iOS' -derivedDataPath /private/tmp/IronForgeHybridPlanBuild -allowProvisioningUpdates build
```

Use the existing Personal Team and automatic signing. Install over the existing iPhone app and verify launch and saved history according to `AGENTS.md`. Approval is required for changes to signing, deployment settings, or destructive persistence. Preserve the existing bundle identifier and device data.
