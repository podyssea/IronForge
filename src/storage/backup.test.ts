import { describe, expect, it } from "vitest";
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
});
