import { describe, expect, it } from "vitest";
import { assignPlanWorkout, createEnrollment, setPlanRunCompleted, scheduleRunning, toggleAccessorySet } from "../domain/hybridPlan";
import { completeActiveSession, startExerciseSummarySession } from "../domain/training";
import { createWorkoutBackfillDraft, finalizeWorkoutBackfill, parsePastCalendarDate } from "../domain/workoutBackfill";
import { createDefaultAppState } from "./appStorage";
import { createBackupJson, restoreBackupJson } from "./backup";

describe("offline backup", () => {
  it("round-trips the complete app state", () => {
    const state = createDefaultAppState();
    state.workouts[0].exercises[0].loadingType = "plate-loaded";
    state.previousRoutine = {
      workouts: state.workouts,
      routineStartedAt: "2026-06-01T08:00:00.000Z",
      routineChangeDeferred: true,
    };
    const json = createBackupJson(state, new Date("2026-07-29T12:00:00.000Z"));
    const restored = restoreBackupJson(json);
    expect(restored.state).toEqual(JSON.parse(createBackupJson(restored.state)).state);
    expect(restored.summary).toEqual({ exportedAt: "2026-07-29T12:00:00.000Z", workouts: 4, sessions: 2 });
  });

  it("rejects malformed and unrelated files", () => {
    expect(() => restoreBackupJson("not json")).toThrow("valid JSON");
    expect(() => restoreBackupJson(JSON.stringify({ format: "other" }))).toThrow("not a valid GymJournal backup");
  });

  it("preserves an empty routine day and the workout history", () => {
    const state = createDefaultAppState();
    state.workouts[0] = { ...state.workouts[0], exercises: [] };

    const { state: restored } = restoreBackupJson(createBackupJson(state));

    expect(restored.workouts[0]).toEqual(state.workouts[0]);
    expect(restored.records).toEqual(restoreBackupJson(createBackupJson(createDefaultAppState())).state.records);
  });

  it("round-trips the exact performed date for a backfilled workout", () => {
    const state = createDefaultAppState();
    const parsed = parsePastCalendarDate("2026-07-10", new Date("2026-07-29T12:00:00.000Z"));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const draft = createWorkoutBackfillDraft({ performedOn: parsed.value, source: { type: "planned", workout: state.workouts[0] } }, "backfill:backup");
    const finalized = finalizeWorkoutBackfill(draft, new Date("2026-07-29T12:00:00.000Z"));
    expect(finalized.ok).toBe(true);
    if (!finalized.ok) return;
    state.records = [finalized.value, ...state.records];

    const restored = restoreBackupJson(createBackupJson(state));

    expect(restored.state.records[0]).toMatchObject({ id: "backfill:backup", entryMode: "backfill", performedOn: "2026-07-10" });
  });

  it("rejects damaged state without replacing current data", () => {
    const value = JSON.parse(createBackupJson(createDefaultAppState())) as { state: { workouts: unknown[] } };
    value.state.workouts = [];
    expect(() => restoreBackupJson(JSON.stringify(value))).toThrow("damaged");
  });

  it("restores plan progress and accessory snapshots without risking valid lifting data", () => {
    const state = createDefaultAppState();
    const now = new Date(2026, 11, 12, 12);
    const enrollment = createEnrollment(state.workouts.map((workout) => workout.id), now);
    if (!enrollment) throw new Error("Missing enrollment");
    const plan = assignPlanWorkout(enrollment, state.workouts[0].id, now);
    const running = scheduleRunning(enrollment, "2026-12-12", now);
    if (!running) throw new Error("Missing running start");
    const runs = setPlanRunCompleted(running, [], 1, true, now);
    if (!plan || !runs) throw new Error("Missing plan activity");
    state.activeSession = { ...startExerciseSummarySession(state.workouts[0], state.records, now), plan: toggleAccessorySet(plan, "landmine-push-press", 0) };
    state.records = [...state.records, completeActiveSession(state.activeSession, now)];
    state.hybridPlan = { enrollments: [running], runs };
    const restored = restoreBackupJson(createBackupJson(state)).state;
    expect(restored.hybridPlan).toEqual(state.hybridPlan);
    expect(restored.activeSession?.plan).toEqual(state.activeSession.plan);
    expect(restored.records.at(-1)?.plan).toEqual(state.activeSession.plan);

    const damaged = JSON.parse(createBackupJson(state));
    damaged.state.hybridPlan.runs.push({ id: "broken" });
    damaged.state.activeSession.plan.items = null;
    const recovered = restoreBackupJson(JSON.stringify(damaged)).state;
    expect(recovered.hybridPlan).toEqual(state.hybridPlan);
    expect(recovered.activeSession?.plan).toBeUndefined();
    expect(recovered.activeSession?.exercises).toEqual(restored.activeSession?.exercises);
    expect(recovered.records).toEqual(restored.records);

    const legacy = JSON.parse(createBackupJson(createDefaultAppState()));
    legacy.schemaVersion = 16;
    expect(restoreBackupJson(JSON.stringify(legacy)).state.hybridPlan).toBeUndefined();

    const priorPlanBackup = JSON.parse(createBackupJson(state));
    priorPlanBackup.schemaVersion = 17;
    delete priorPlanBackup.state.hybridPlan.runs[0].completed;
    Object.assign(priorPlanBackup.state.hybridPlan.runs[0], { seconds: 1800, metres: 3200, notes: "Easy" });
    expect(restoreBackupJson(JSON.stringify(priorPlanBackup)).state.hybridPlan?.runs[0])
      .toEqual({ ...runs[0], seconds: 1800, metres: 3200, notes: "Easy" });
    const uncheckedRuns = setPlanRunCompleted(running, runs, 1, false, now);
    if (!uncheckedRuns) throw new Error("Missing unchecked run");
    state.hybridPlan.runs = uncheckedRuns;
    expect(restoreBackupJson(createBackupJson(state)).state.hybridPlan?.runs).toEqual(uncheckedRuns);
  });

  it("credits older missed workouts on upgrade while preserving their journal entries", () => {
    const state = createDefaultAppState();
    const enrolledOn = new Date(2026, 11, 9, 12);
    const today = new Date(2026, 11, 14, 12);
    const enrollment = createEnrollment(state.workouts.map((workout) => workout.id), enrolledOn);
    const parsed = parsePastCalendarDate("2026-12-13", today);
    if (!enrollment || !parsed.ok) throw new Error("Missing test enrollment or date.");
    const draft = createWorkoutBackfillDraft({ performedOn: parsed.value, source: { type: "planned", workout: state.workouts[3] } });
    const finalized = finalizeWorkoutBackfill({ ...draft, notes: "Saved before upgrading." }, today);
    if (!finalized.ok) throw new Error(finalized.error.message);
    state.records = [...state.records, finalized.value];
    state.hybridPlan = { enrollments: [enrollment], runs: [] };
    const legacy = JSON.parse(createBackupJson(state));
    legacy.schemaVersion = 18;

    const upgraded = restoreBackupJson(JSON.stringify(legacy)).state;
    const migrated = upgraded.records.at(-1);
    expect(migrated).toMatchObject({
      id: finalized.value.id, performedOn: "2026-12-13", notes: "Saved before upgrading.",
      plan: { enrollmentId: enrollment.id, week: 1, slot: "friday-lift", items: [] },
    });
    expect(migrated?.exercises).toEqual(finalized.value.exercises);
    expect(restoreBackupJson(createBackupJson(upgraded)).state.records.at(-1)).toEqual(migrated);
  });
});
