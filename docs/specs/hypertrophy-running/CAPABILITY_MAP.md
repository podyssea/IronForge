# Capability Map for IronForge’s 16-Week Hypertrophy and Running Plan

The plan adds functional and core work to the user’s existing four-day lifting routine and guides a beginner treadmill progression. A single Plan view shows what to do and what has been completed. The user controls progression and can finish a workout with accessory sets unchecked. The current routine and existing workout history remain the source of truth for lifting.

Source: [16-week plan PDF](../../ideas/hypertrophy_running_16_week_plan_updated.pdf)

| Module | Responsibility | Depends on |
|---|---|---|
| [`hybrid-plan`](SPEC-hybrid-plan.md) | Enrollment, routine-day mapping, weekly view, persistence and history integrity | Existing routine and storage |
| [`functional-work`](SPEC-functional-work.md) | Before- and after-lifting prescriptions, set checkoffs, and completed-workout display | `hybrid-plan` for the enrollment and mapped workout day |
| [`treadmill-progression`](SPEC-treadmill-progression.md) | Run prescriptions, quick logging, and manual stage progression | `hybrid-plan` for the enrollment and plan week |

Build order: enrollment and plan data first, then functional work and treadmill progression, then verify both flows together. The app composes the Plan view using completion data from both flows. The two logging flows have no dependency on each other.

The specs are ready for review as a set. [Proposed defaults](SPEC-hybrid-plan.md#defaults-for-review) lists decisions made where the confirmed intent left room for interpretation.
