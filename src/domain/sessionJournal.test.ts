import { describe, expect, it } from "vitest";
import { compareSessionExercises, deleteSessionRecord, formatDuration, groupRecordsByWeek, recentSixWeekRecords, renameSessionExercise } from "./sessionJournal";
import { completeActiveSession, initialFourDaySplit, startActiveSession } from "./training";

function completedRecord(weight: number, reps: number, start: string, finish: string, notes = "") {
  const session = startActiveSession(initialFourDaySplit()[0], new Date(start));
  session.notes = notes;
  session.exercises[0].sets[0] = { weight, reps, completed: true };
  return completeActiveSession(session, new Date(finish));
}

describe("workout journal", () => {
  it("captures duration, source workout, and notes on completion", () => {
    const record = completedRecord(40, 8, "2026-01-01T10:00:00.000Z", "2026-01-01T11:05:30.000Z", "Strong session");
    expect(record.sourceWorkoutId).toBe("upper-a");
    expect(record.durationSeconds).toBe(3930);
    expect(record.notes).toBe("Strong session");
    expect(formatDuration(record.durationSeconds)).toBe("65m 30s");
  });

  it("compares weight without a rep count when reps were not tracked", () => {
    const exercise = initialFourDaySplit()[0].exercises[0];
    const current = { ...exercise, sets: Array.from({ length: 3 }, () => ({ weight: 80, reps: null, completed: true })) };
    const previous = { ...exercise, sets: Array.from({ length: 3 }, () => ({ weight: 75, reps: null, completed: true })) };
    const newer = { id: "newer-summary", completedAt: "2026-01-08T10:00:00.000Z", workoutTitle: "Upper", exerciseLogFormat: "exercise-summary-v1" as const, exercises: [current], volume: null };
    const older = { id: "older-summary", completedAt: "2026-01-01T10:00:00.000Z", workoutTitle: "Upper", exerciseLogFormat: "exercise-summary-v1" as const, exercises: [previous], volume: null };

    expect(compareSessionExercises(newer, [newer, older]).get(exercise.id)).toEqual({ exerciseId: exercise.id, previousFound: true, weightChange: 5, repChange: null });
  });

  it("compares completed weights and reps with the preceding matching session", () => {
    const older = completedRecord(40, 8, "2026-01-01T10:00:00.000Z", "2026-01-01T11:00:00.000Z");
    const newer = completedRecord(42.5, 9, "2026-01-08T10:00:00.000Z", "2026-01-08T11:00:00.000Z");
    newer.exercises[0].sets[1] = { weight: 100, reps: 10, completed: false };
    const comparison = compareSessionExercises(newer, [newer, older]).get("incline-smith");
    expect(comparison).toEqual({ exerciseId: "incline-smith", previousFound: true, weightChange: 2.5, repChange: 1 });
  });

  it("compares with the chronological predecessor when input is shuffled", () => {
    const oldest = completedRecord(35, 8, "2026-01-01T10:00:00.000Z", "2026-01-01T11:00:00.000Z");
    const middle = completedRecord(40, 8, "2026-01-08T10:00:00.000Z", "2026-01-08T11:00:00.000Z");
    const newest = completedRecord(45, 8, "2026-01-15T10:00:00.000Z", "2026-01-15T11:00:00.000Z");
    const comparison = compareSessionExercises(newest, [oldest, newest, middle]).get("incline-smith");
    expect(comparison?.weightChange).toBe(5);
  });

  it("marks the first recorded exercise performance", () => {
    const record = completedRecord(40, 8, "2026-01-01T10:00:00.000Z", "2026-01-01T11:00:00.000Z");
    expect(compareSessionExercises(record, [record]).get("incline-smith")?.previousFound).toBe(false);
  });

  it("deletes only the requested journal entry", () => {
    const first = completedRecord(40, 8, "2026-01-01T10:00:00.000Z", "2026-01-01T11:00:00.000Z");
    const second = completedRecord(42.5, 8, "2026-01-08T10:00:00.000Z", "2026-01-08T11:00:00.000Z");
    expect(deleteSessionRecord([second, first], first.id)).toEqual([second]);
  });

  it("renames an exercise only in the selected journal entry", () => {
    const first = completedRecord(40, 8, "2026-01-01T10:00:00.000Z", "2026-01-01T11:00:00.000Z");
    const second = completedRecord(42.5, 8, "2026-01-08T10:00:00.000Z", "2026-01-08T11:00:00.000Z");
    const renamed = renameSessionExercise([second, first], first.id, "incline-smith", "  Corrected Press  ");
    expect(renamed[1].exercises[0].name).toBe("Corrected Press");
    expect(renamed[0].exercises[0].name).toBe("Incline Smith Press");
  });

  it("formats unavailable legacy duration", () => {
    expect(formatDuration()).toBe("Duration unavailable");
  });

  it("keeps the current and previous five calendar weeks", () => {
    const current = completedRecord(50, 8, "2026-01-14T10:00:00.000Z", "2026-01-14T11:00:00.000Z");
    const previous = completedRecord(45, 8, "2026-01-07T10:00:00.000Z", "2026-01-07T11:00:00.000Z");
    const fifthPrevious = completedRecord(42.5, 8, "2025-12-10T10:00:00.000Z", "2025-12-10T11:00:00.000Z");
    const expired = completedRecord(40, 8, "2025-12-03T10:00:00.000Z", "2025-12-03T11:00:00.000Z");
    const now = new Date("2026-01-14T18:00:00.000Z");

    expect(recentSixWeekRecords([current, previous, fifthPrevious, expired], now)).toEqual([current, previous, fifthPrevious]);
    expect(groupRecordsByWeek([current, previous, fifthPrevious, expired], now).map((group) => group.label)).toEqual(["THIS WEEK", "LAST WEEK", "5 WEEKS AGO", "6 WEEKS AGO"]);
  });

  it("keeps every workout when multiple records share a calendar week", () => {
    const monday = completedRecord(40, 8, "2026-01-12T10:00:00.000Z", "2026-01-12T11:00:00.000Z");
    const wednesday = completedRecord(45, 8, "2026-01-14T10:00:00.000Z", "2026-01-14T11:00:00.000Z");

    const groups = groupRecordsByWeek([monday, wednesday], new Date("2026-01-14T18:00:00.000Z"));

    expect(groups).toHaveLength(1);
    expect(groups[0].records).toEqual([wednesday, monday]);
  });
});
