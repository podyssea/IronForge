# Spec for Functional and Core Work

Module: `functional-work` · [Capability map](CAPABILITY_MAP.md)

## Objective

Add the PDF’s functional and core prescriptions to the user’s existing lifting sessions from Week 1. A set takes one tap to mark complete, and all added work is optional. Sets, reps, holds, and distance are shown as prescribed.

## Prescriptions

| Lifting slot | Placement | Exercise | Prescription |
|---|---|---|---|
| Monday | After warm-up, before lifting | Landmine push press, or light dumbbell push press | 3 × 5 reps |
| Tuesday | After warm-up, before lifting | Low box jump | 3 × 3 reps |
| Tuesday | After lifting | Lateral lunge | 2 × 6 reps per side |
| Thursday | After lifting | Pallof press | 2 × 10 reps per side |
| Thursday | After lifting | Short-lever Copenhagen plank | 2 × 20 sec per side |
| Friday | After lifting | Cable woodchop | 2 × 10 reps per side |
| Friday | After lifting | Farmer’s carry | 3 × 30 m |
| Friday | After lifting | Hanging knee raise | 2 × 10 reps |

Show brief source cues with the relevant prescription. The PDF specifies light, controlled functional work, 60–120 seconds of rest between explosive sets, a low box with a step down, and a controlled, pain-free range for lateral lunges. Show the Monday alternative in the prescription as one movement choice and one group of set checks.

## Logging and lifting integration

- Keep before-lifting and after-lifting blocks in their prescribed order around the current routine. Use one check per prescribed set. For per-side work, that check represents both sides. A tap can undo an accidental check while the workout is active. The log needs no weight, duration, distance, or side entry.
- Snapshot the prescription and its checks as separate metadata on the live workout. Starting or resuming a session preserves the existing lifting ID and routing. Active checkoffs survive suspension and relaunch. Finishing saves the checks with the lifting record and cancellation follows existing confirmation and discard behavior.
- The lifting exercise editor, supersets, exercise-focus flow, warm-ups, deload, and progression keep their current behavior. Added work is optional and cannot trigger the incomplete-lifting warning, contribute to the lifting set total or volume, reset the workout’s focus, or feed personal records, load recommendations, or progression.
- Show completed accessory work in the existing workout’s History detail with its saved prescription. Completed records stay stable across later changes to the plan text or routine. Repeating a historical workout starts with fresh checks only if it resolves to an active plan slot.

## Implementation and verification

Keep typed prescription data and checkoff rules in `src/domain/`. Compose small before- and after-lifting sections in the existing `WorkoutScreen` and render the saved summary in `HistoryScreen`. Reuse catalog movements where the names match. Keep prescription-specific variants as plan metadata. Use the existing lifting completion and progression functions on the original lifting entries.

```ts
type AccessoryTarget =
  | { kind: "reps"; count: number; perSide?: true }
  | { kind: "hold"; seconds: number; perSide?: true }
  | { kind: "carry"; metres: number };
```

Acceptance checks:

- Each mapped day matches the sets, units, side labels, and placement in the prescription table. A carry or plank is checkable in one tap without entering a lifting weight. Check one set, relaunch, undo it, and finish with the remaining checks blank.
- Compare the same lifting inputs with and without the add-ons. Strength history, progression, lifting completion, volume, and personal-record results match. Workout History separately displays the optional work actually checked off.
- Run module tests alongside the domain logic, plus the shared [verification commands](SPEC-hybrid-plan.md#implementation-and-verification), and verify the flows on the signed iPhone build.

Boundary: Changes to core lifting prescription or exercise log formats require a separate scope decision.
