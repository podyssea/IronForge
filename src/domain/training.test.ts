import { describe, expect, it } from "vitest";
import { calculateDeadliftPlan, DEADLIFT_REP_SCHEMES, deadliftWarmup } from "./deadlift";
import { addExerciseToWorkoutDraft, addWorkoutExercise, applySessionPerformance, applyTrainingPhase, applyWarmupLoads, applyWorkingLoadPreservingWarmups, completeActiveSession, completeExerciseSummary, createCustomExercise, displayExerciseWeight, displayWeight, editWorkoutRoutine, exercisesMissingLoadingType, fillManualSplitDays, generateFromStyle, initialFourDaySplit, isExerciseSummarySessionComplete, isSessionComplete, MANUAL_SPLIT_DAY_COUNT, moveWorkoutExercise, performedExercise, progression, removeExerciseFromWorkoutDraft, removeWorkoutExercise, reopenExerciseSummary, repeatExerciseSummarySession, repeatSessionFromRecord, replaceExerciseInWorkoutDraft, replaceWorkoutExercise, resizeActiveExerciseSets, sessionVolume, setValidationError, startActiveSession, startDeloadExerciseSummarySession, startDeloadSession, startExerciseSummarySession, storedExerciseWeight, storedWeight, toggleWorkoutSuperset, updateExercisePrescription, updateExerciseSet, updateExerciseSummary, workingSets } from "./training";
import { getExerciseDefinition } from "./exerciseLibrary";

describe("manual workout split", () => {
  it("keeps existing workouts and adds empty days with unique IDs", () => {
    const existing = initialFourDaySplit().slice(0, 3);
    existing[0] = { ...existing[0], id: "manual-day-4" };

    const workouts = fillManualSplitDays(existing);

    expect(workouts).toHaveLength(MANUAL_SPLIT_DAY_COUNT);
    expect(workouts.slice(0, 3)).toEqual(existing);
    expect(workouts[3]).toMatchObject({ title: "Day 4", exercises: [] });
    expect(new Set(workouts.map((workout) => workout.id)).size).toBe(4);
    expect(fillManualSplitDays(workouts)).toBe(workouts);
  });

  it("keeps extra legacy workouts in storage when only four days are shown", () => {
    const existing = generateFromStyle(6, []);

    expect(fillManualSplitDays(existing)).toBe(existing);
  });

  it("can clear a day and then add a different exercise", () => {
    const [day, otherDay] = initialFourDaySplit();
    const single = { ...day, exercises: day.exercises.slice(0, 1) };
    const replacement = getExerciseDefinition("barbell-bench")!;

    const cleared = editWorkoutRoutine([single, otherDay], day.id, { type: "remove", exerciseId: single.exercises[0].id }, []);
    const rebuilt = editWorkoutRoutine(cleared, day.id, { type: "add", exercise: replacement }, []);

    expect(cleared[0].exercises).toEqual([]);
    expect(rebuilt[0].exercises.map((exercise) => exercise.id)).toEqual([replacement.id]);
    expect(rebuilt[1]).toBe(otherDay);
  });
});

describe("program generation", () => {
  it.each([2, 3, 4, 5])("builds a %i-day program", (days) => {
    const workouts = generateFromStyle(days, []);
    expect(workouts).toHaveLength(days);
    expect(new Set(workouts.map((workout) => workout.id)).size).toBe(days);
  });

  it("retains known loads when changing splits", () => {
    const existing = initialFourDaySplit();
    existing[0].exercises[0].lastWeight = 47.5;
    const generated = generateFromStyle(2, existing);
    const retained = generated.flatMap((workout) => workout.exercises).find((exercise) => exercise.id === "incline-smith");
    expect(retained?.lastWeight).toBe(47.5);
    expect(retained?.sets.every((set) => set.weight === 47.5)).toBe(true);
  });
});

describe("workout supersets", () => {
  it("pairs an exercise with the next exercise and toggles the pair off", () => {
    const workout = initialFourDaySplit()[0];
    const paired = toggleWorkoutSuperset(workout, workout.exercises[1].id);

    expect(paired.exercises[1].supersetId).toBeTruthy();
    expect(paired.exercises[2].supersetId).toBe(paired.exercises[1].supersetId);
    expect(paired.exercises[0].supersetId).toBeUndefined();

    const unpaired = toggleWorkoutSuperset(paired, paired.exercises[2].id);
    expect(unpaired.exercises.every((exercise) => exercise.supersetId === undefined)).toBe(true);
  });

  it("moves a pair as one block and clears an orphan after removal", () => {
    const workout = initialFourDaySplit()[0];
    const paired = toggleWorkoutSuperset(workout, workout.exercises[1].id);
    const moved = moveWorkoutExercise(paired, paired.exercises[2].id, 1);
    const movedIndexes = moved.exercises.reduce<number[]>((indexes, exercise, index) => exercise.supersetId ? [...indexes, index] : indexes, []);
    expect(movedIndexes).toHaveLength(2);
    expect(movedIndexes[1]).toBe(movedIndexes[0] + 1);

    const removed = removeWorkoutExercise([paired], paired.id, paired.exercises[1].id)[0];
    expect(removed.exercises.every((exercise) => exercise.supersetId === undefined)).toBe(true);
  });

  it("copies live superset edits back to the workout after completion", () => {
    const workout = initialFourDaySplit()[0];
    const session = startActiveSession(workout);
    session.exercises = toggleWorkoutSuperset({ ...workout, exercises: session.exercises }, session.exercises[0].id).exercises;

    const updated = applySessionPerformance([workout], session)[0];
    expect(updated.exercises[0].supersetId).toBeTruthy();
    expect(updated.exercises[1].supersetId).toBe(updated.exercises[0].supersetId);
  });
});

describe("training phases", () => {
  it("reduces reps and focused set counts for strength", () => {
    const source = initialFourDaySplit();
    const strength = applyTrainingPhase(source, "strength");
    expect(strength[0].exercises[0].targetSets).toBe(3);
    expect(strength[0].exercises[0].repRange).toEqual([3, 5]);
    expect(strength[0].exercises[0].sets).toHaveLength(3);
  });

  it("halves set volume and reduces weight for deload", () => {
    const source = initialFourDaySplit();
    const deload = applyTrainingPhase(source, "deload");
    expect(deload[0].exercises[0].targetSets).toBe(2);
    expect(deload[0].exercises[0].sets[0].weight).toBe(15);
    expect(deload[0].exercises[0].sets.every((set) => !set.completed)).toBe(true);
  });

  it("leaves exercise prescriptions intact for hypertrophy", () => {
    const source = initialFourDaySplit();
    const hypertrophy = applyTrainingPhase(source, "hypertrophy");
    expect(hypertrophy[0].exercises[0].targetSets).toBe(source[0].exercises[0].targetSets);
    expect(hypertrophy[0].exercises[0].repRange).toEqual(source[0].exercises[0].repRange);
  });
});

describe("set validation and session calculations", () => {
  it("accepts zero weight with positive whole reps", () => {
    expect(setValidationError({ weight: 0, reps: 8, completed: false })).toBeNull();
  });

  it("rejects negative weight, zero reps, and fractional reps", () => {
    expect(setValidationError({ weight: -1, reps: 8, completed: false })).toMatch(/Weight/);
    expect(setValidationError({ weight: 10, reps: 0, completed: false })).toMatch(/rep/);
    expect(setValidationError({ weight: 10, reps: 8.5, completed: false })).toMatch(/rep/);
  });

  it("counts only valid completed sets in volume", () => {
    const exercise = initialFourDaySplit()[0].exercises[0];
    exercise.sets = [
      { weight: 40, reps: 8, completed: true },
      { weight: 40, reps: 0, completed: true },
      { weight: 50, reps: 8, completed: false },
    ];
    expect(sessionVolume([exercise])).toBe(320);
    expect(isSessionComplete([exercise])).toBe(false);
  });
});

describe("exercise performance contract", () => {
  it("preserves measured legacy working sets and volume", () => {
    const exercise = initialFourDaySplit()[0].exercises[0];
    exercise.sets = [
      { weight: 20, reps: 6, completed: true },
      { weight: 30, reps: 6, completed: true },
      { weight: 40, reps: 8, completed: true },
      { weight: 40, reps: 7, completed: true },
    ];

    expect(performedExercise(exercise, "legacy-set-v1")).toEqual({
      kind: "legacy-sets",
      sets: exercise.sets.slice(2),
      volume: 600,
    });
  });

  it("keeps untracked summary reps distinct from zero and exposes no volume", () => {
    const exercise = initialFourDaySplit()[0].exercises[0];
    exercise.sets = Array.from({ length: 3 }, () => ({ weight: 80, reps: null, completed: true }));

    expect(performedExercise(exercise, "exercise-summary-v1")).toEqual({
      kind: "summary",
      workingWeight: 80,
      workingSetCount: 3,
      representativeReps: null,
    });
  });

  it("accepts a zero external load for a bodyweight summary", () => {
    const exercise = initialFourDaySplit()[0].exercises[0];
    exercise.sets = Array.from({ length: 4 }, () => ({ weight: 0, reps: null, completed: true }));

    expect(performedExercise(exercise, "exercise-summary-v1")).toMatchObject({
      kind: "summary",
      workingWeight: 0,
      workingSetCount: 4,
    });
  });

  it("rejects summary rows that disagree instead of guessing", () => {
    const exercise = initialFourDaySplit()[0].exercises[0];
    exercise.sets = [
      { weight: 80, reps: null, completed: true },
      { weight: 75, reps: null, completed: true },
      { weight: 80, reps: 8, completed: true },
    ];

    expect(performedExercise(exercise, "exercise-summary-v1")).toEqual({
      kind: "unavailable",
      reason: "inconsistent-summary",
    });
  });
});

describe("active session lifecycle", () => {
  const deadliftId = "conventional-deadlift";
  const deadliftWorkout = {
    id: "deadlift-day", title: "Deadlift day", focus: "Strength",
    exercises: [{
      id: deadliftId, name: "Conventional Deadlift", targetSets: 3, repRange: [3, 5] as [number, number],
      lastWeight: 165, lastReps: 3, sets: Array.from({ length: 3 }, () => ({ weight: 165, reps: 3, completed: false })),
    }],
  };

  it("rounds warm-ups to paired plates, adds a single on lower-rep days, and skips duplicate or working loads", () => {
    expect(deadliftWarmup(140, 5)).toEqual([
      { weight: 55, reps: 5 }, { weight: 85, reps: 3 }, { weight: 110, reps: 2 }, { weight: 125, reps: 1 },
    ]);
    expect(deadliftWarmup(100, 8)).toEqual([
      { weight: 40, reps: 5 }, { weight: 60, reps: 3 }, { weight: 80, reps: 2 },
    ]);
    expect(deadliftWarmup(25, 3)).toEqual([{ weight: 20, reps: 5 }]);
    expect(deadliftWarmup(20, 3)).toEqual([]);
  });

  it("calculates every working and warm-up set from a completed 160 kg triple", () => {
    expect(calculateDeadliftPlan("five-by-five", 160)?.workingSets)
      .toEqual(Array.from({ length: 5 }, () => ({ reps: 5, weight: 140 })));
    expect(calculateDeadliftPlan("three-by-three", 160)?.workingSets)
      .toEqual(Array.from({ length: 3 }, () => ({ reps: 3, weight: 150 })));
    expect(calculateDeadliftPlan("descending", 160)).toEqual({
      warmups: [{ weight: 55, reps: 5 }, { weight: 85, reps: 3 }, { weight: 110, reps: 2 }, { weight: 125, reps: 1 }],
      workingSets: [{ weight: 140, reps: 5 }, { weight: 145, reps: 4 }, { weight: 150, reps: 3 }, { weight: 155, reps: 2 }, { weight: 155, reps: 2 }],
    });
    expect(calculateDeadliftPlan("descending", 162.5)).toBeUndefined();
    expect(calculateDeadliftPlan("descending", 20)?.warmups).toEqual([]);
    expect(calculateDeadliftPlan("three-by-three", 160, true)?.workingSets[0].weight).toBe(110);
    expect(DEADLIFT_REP_SCHEMES.map(({ label }) => label)).toEqual(expect.arrayContaining(["5×5", "3×3", "5, 4, 3, 2, 2"]));
  });

  it("completes the exact deadlift ladder and excludes the warm-ups and reference triple from history", () => {
    const session = startExerciseSummarySession(deadliftWorkout, []);
    const chosen = updateExerciseSummary(session, deadliftId, { deadliftCalculator: { schemeId: "descending" } });
    const ladder = updateExerciseSummary(chosen, deadliftId, { deadliftCalculator: { referenceTripleKg: 160 } });
    expect(ladder.exercises[0].deadliftCalculator).toEqual({ schemeId: "descending", referenceTripleKg: 160 });
    expect(ladder.exercises[0].sets).toBe(session.exercises[0].sets);
    const complete = completeExerciseSummary(ladder, deadliftId);
    const record = completeActiveSession(complete);
    expect(isExerciseSummarySessionComplete(complete)).toBe(true);
    expect(completeExerciseSummary(complete, deadliftId)).toBe(complete);
    expect(record.exercises[0].deadliftCalculator).toBeUndefined();
    expect(record.exercises[0].sets.map(({ weight, reps, completed }) => [weight, reps, completed])).toEqual([
      [140, 5, true], [145, 4, true], [150, 3, true], [155, 2, true], [155, 2, true],
    ]);
    expect(record.exercises[0]).toMatchObject({ lastWeight: 155, lastReps: 2 });
    expect(record.volume).toBe(2350);
    expect(isExerciseSummarySessionComplete(reopenExerciseSummary(complete, deadliftId))).toBe(false);
    expect(applySessionPerformance([deadliftWorkout], complete)[0].exercises[0]).toMatchObject({ targetSets: 3, repRange: [3, 5] });
  });

  it("requires a complete deadlift plan and logs every rep for a straight-set scheme", () => {
    const session = startExerciseSummarySession(deadliftWorkout, []);
    expect(session.exercises[0]).toMatchObject({ targetSets: 3, repRange: [3, 5], lastWeight: 0 });
    expect(completeExerciseSummary(session, deadliftId)).toBe(session);
    const chosen = updateExerciseSummary(session, deadliftId, { deadliftCalculator: { schemeId: "five-by-five" } });
    expect(completeExerciseSummary(chosen, deadliftId)).toBe(chosen);
    const planned = updateExerciseSummary(chosen, deadliftId, { deadliftCalculator: { referenceTripleKg: 160 } });
    const record = completeActiveSession(completeExerciseSummary(planned, deadliftId));
    expect(record.exercises[0].sets).toEqual(Array.from({ length: 5 }, () => ({ weight: 140, reps: 5, completed: true })));
    expect(record.volume).toBe(3500);
  });

  it("prefills from the latest eligible deadlift prescription and rounds a deload down to a loadable weight", () => {
    const session = startExerciseSummarySession(deadliftWorkout, []);
    const olderMatch = {
      ...completeActiveSession(session, new Date("2026-11-22")),
      exercises: [{ ...session.exercises[0], sets: Array.from({ length: 2 }, () => ({ weight: 150, reps: null, completed: true })) }],
    };
    const newerMismatch = {
      ...olderMatch, id: "triples", completedAt: "2026-11-24",
      exercises: [{ ...olderMatch.exercises[0], repRange: [3, 3] as [number, number] }],
    };
    const newerDeload = { ...olderMatch, id: "deload", completedAt: "2026-11-25", deload: true };
    const records = [newerMismatch, newerDeload, olderMatch];
    expect(startExerciseSummarySession(deadliftWorkout, records).exercises[0].sets)
      .toEqual(Array.from({ length: 3 }, () => ({ weight: 150, reps: null, completed: false })));
    expect(startDeloadExerciseSummarySession(deadliftWorkout, records).exercises[0].sets[0].weight).toBe(110);
    expect(startDeloadExerciseSummarySession(deadliftWorkout, [newerMismatch]).exercises[0].sets[0].weight).toBe(0);
  });

  it("starts summary logging from the latest valid non-deload performance without copying reps", () => {
    const workout = initialFourDaySplit()[0];
    const historicalExercise = {
      ...workout.exercises[0],
      sets: Array.from({ length: 3 }, () => ({ weight: 82.5, reps: 7, completed: true })),
    };
    const records = [
      { id: "deload", completedAt: "2026-11-23T10:00:00.000Z", workoutTitle: "Upper", deload: true, exerciseLogFormat: "exercise-summary-v1" as const, exercises: [{ ...historicalExercise, sets: Array.from({ length: 2 }, () => ({ weight: 60, reps: null, completed: true })) }], volume: null },
      { id: "latest", completedAt: "2026-11-22T10:00:00.000Z", workoutTitle: "Upper", exerciseLogFormat: "exercise-summary-v1" as const, exercises: [historicalExercise], volume: 1_732.5 },
    ];

    const session = startExerciseSummarySession(workout, records, new Date("2026-11-24T10:00:00.000Z"));

    expect(session.exerciseLogFormat).toBe("exercise-summary-v1");
    expect(session.exercises[0].sets).toEqual(Array.from({ length: 3 }, () => ({ weight: 82.5, reps: null, completed: false })));
    expect(session.focusedExerciseId).toBe(workout.exercises[0].id);
  });

  it("adjusts, completes, advances, and reopens a summary exercise idempotently", () => {
    const session = startExerciseSummarySession(initialFourDaySplit()[0], []);
    const firstId = session.exercises[0].id;
    const secondId = session.exercises[1].id;
    const adjusted = updateExerciseSummary(session, firstId, { workingWeight: 45, workingSetCount: 4 });
    const completed = completeExerciseSummary(adjusted, firstId);

    expect(completed.exercises[0].sets).toEqual(Array.from({ length: 4 }, () => ({ weight: 45, reps: null, completed: true })));
    expect(completed.focusedExerciseId).toBe(secondId);
    expect(completeExerciseSummary(completed, firstId)).toEqual(completed);

    const reopened = reopenExerciseSummary(completed, firstId);
    expect(reopened.focusedExerciseId).toBe(firstId);
    expect(reopened.exercises[0].sets.every((set) => !set.completed)).toBe(true);
    expect(isExerciseSummarySessionComplete(reopened)).toBe(false);
  });

  it("finishes summary data without fabricating reps or volume and updates the next default weight", () => {
    const workout = { ...initialFourDaySplit()[0], exercises: [initialFourDaySplit()[0].exercises[0]] };
    const session = completeExerciseSummary(updateExerciseSummary(startExerciseSummarySession(workout, []), workout.exercises[0].id, { workingWeight: 50, workingSetCount: 3 }), workout.exercises[0].id);
    const record = completeActiveSession(session, new Date("2026-11-24T11:00:00.000Z"));
    const updatedWorkout = applySessionPerformance([workout], session)[0];

    expect(isExerciseSummarySessionComplete(session)).toBe(true);
    expect(record.volume).toBeNull();
    expect(record.exercises[0].sets).toEqual(Array.from({ length: 3 }, () => ({ weight: 50, reps: null, completed: true })));
    expect(updatedWorkout.exercises[0].lastWeight).toBe(50);
    expect(updatedWorkout.exercises[0].sets.every((set) => set.reps !== null && !set.completed)).toBe(true);
  });

  it("keeps deloads and repeated workouts in summary focus mode", () => {
    const workout = { ...initialFourDaySplit()[0], exercises: [initialFourDaySplit()[0].exercises[0]] };
    const source = completeActiveSession(completeExerciseSummary(startExerciseSummarySession(workout, []), workout.exercises[0].id));
    const deload = startDeloadExerciseSummarySession(workout, [source]);
    const repeated = repeatExerciseSummarySession(source, [source], new Date(), [workout]);

    expect(deload).toMatchObject({ exerciseLogFormat: "exercise-summary-v1", deload: true });
    expect(deload.exercises[0].sets.every((set) => set.reps === null && set.weight === 26.5)).toBe(true);
    expect(repeated.exerciseLogFormat).toBe("exercise-summary-v1");
    expect(repeated.exercises[0].sets.every((set) => set.reps === null && !set.completed)).toBe(true);
  });

  it("uses two final working sets for back squat and a six-set deadlift ramp", () => {
    const source = initialFourDaySplit()[0].exercises[0];
    const workout = { id: "strength", title: "Strength", focus: "3x3", exercises: [
      { ...source, id: "back-squat", name: "Barbell Back Squat", lastWeight: 100, lastReps: 3, sets: source.sets.map((set) => ({ ...set, weight: 100 })) },
      { ...source, id: "conventional-deadlift", name: "Conventional Deadlift", lastWeight: 150, lastReps: 3 },
    ] };
    const session = startActiveSession(workout);
    expect(session.exercises[0].sets.map((set) => set.weight)).toEqual([50, 70, 100, 100]);
    expect(workingSets(session.exercises[0])).toHaveLength(2);
    expect(session.exercises[1].sets.map((set) => set.weight)).toEqual([20, 50, 72.5, 90, 102.5, 112.5, 125, 135, 150]);
    expect(workingSets(session.exercises[1])).toEqual([
      { weight: 90, reps: 3, completed: false },
      { weight: 102.5, reps: 3, completed: false },
      { weight: 112.5, reps: 3, completed: false },
      { weight: 125, reps: 3, completed: false },
      { weight: 135, reps: 3, completed: false },
      { weight: 150, reps: 3, completed: false },
    ]);
  });

  it("recalculates the conventional deadlift ramp and warm-ups from the conquered triple", () => {
    const source = initialFourDaySplit()[0].exercises[0];
    const exercise = startActiveSession({ id: "strength", title: "Strength", focus: "triples", exercises: [{ ...source, id: "conventional-deadlift", name: "Conventional Deadlift", lastWeight: 150, lastReps: 3 }] }).exercises[0];

    const adjustedDuringSession = updateExerciseSet(exercise, exercise.sets.length - 1, { weight: 147.5 });
    expect(adjustedDuringSession.lastWeight).toBe(150);
    expect(adjustedDuringSession.sets.at(-1)?.weight).toBe(147.5);

    const changedTarget = applyWarmupLoads({ ...adjustedDuringSession, lastWeight: 170 }, 170);
    expect(changedTarget.sets.slice(0, -6).map((set) => set.weight)).toEqual([20, 57.5, 82.5]);
    expect(changedTarget.sets.slice(-6).map((set) => set.weight)).toEqual([102.5, 115, 127.5, 140, 152.5, 170]);
  });

  it("resizes a live exercise without clearing logged sets", () => {
    const exercise = startActiveSession(initialFourDaySplit()[0]).exercises[0];
    exercise.sets[0] = { weight: 60, reps: 8, completed: true };
    const expanded = resizeActiveExerciseSets(exercise, exercise.targetSets + 1);
    expect(expanded.sets[0]).toEqual({ weight: 60, reps: 8, completed: true });
    expect(expanded.sets.at(-1)?.completed).toBe(false);
    const reduced = resizeActiveExerciseSets(expanded, exercise.targetSets);
    expect(reduced.sets[0]).toEqual({ weight: 60, reps: 8, completed: true });
  });

  it("clones a template and resets completion without mutating it", () => {
    const workout = initialFourDaySplit()[0];
    workout.exercises[0].sets[0].completed = true;
    const session = startActiveSession(workout, new Date("2026-01-01T10:00:00.000Z"));
    expect(session.startedAt).toBe("2026-01-01T10:00:00.000Z");
    expect(session.focusedExerciseId).toBe(session.exercises[0].id);
    expect(session.exercises[0].sets[0].completed).toBe(false);
    session.exercises[0].sets[0].weight = 99;
    expect(workout.exercises[0].sets[0].weight).not.toBe(99);
  });

  it("creates a record from valid completed work", () => {
    const session = startActiveSession(initialFourDaySplit()[0], new Date("2026-01-01T10:00:00.000Z"));
    session.exercises[0].sets[2] = { weight: 42.5, reps: 0, completed: true };
    session.exercises[0].sets[3] = { weight: 42.5, reps: 8, completed: true };
    const record = completeActiveSession(session, new Date("2026-01-01T11:00:00.000Z"));
    expect(record.completedAt).toBe("2026-01-01T11:00:00.000Z");
    expect(record.volume).toBe(340);
    expect(record.exercises[0].lastWeight).toBe(42.5);
    expect(record.exercises[0].sets[2].completed).toBe(false);
  });

  it("updates only the source workout and completed exercises", () => {
    const workouts = initialFourDaySplit();
    const session = startActiveSession(workouts[0]);
    session.exercises[0].sets[2] = { weight: 45, reps: 8, completed: true };
    const updated = applySessionPerformance(workouts, session);
    expect(updated[0].exercises[0].lastWeight).toBe(45);
    expect(updated[0].exercises[1].lastWeight).toBe(workouts[0].exercises[1].lastWeight);
    expect(updated[1]).toBe(workouts[1]);
  });

  it("preserves every saved weight and rep value for regular exercises", () => {
    const workouts = initialFourDaySplit();
    const session = startActiveSession(workouts[0]);
    session.exercises[0].sets = [
      { weight: 15, reps: 6, completed: true },
      { weight: 25, reps: 7, completed: true },
      { weight: 42.5, reps: 8, completed: true },
      { weight: 45, reps: 6, completed: true },
    ];

    const saved = applySessionPerformance(workouts, session)[0].exercises[0];
    expect(saved.sets.map(({ weight, reps }) => ({ weight, reps }))).toEqual([
      { weight: 15, reps: 6 },
      { weight: 25, reps: 7 },
      { weight: 42.5, reps: 8 },
      { weight: 45, reps: 6 },
    ]);
    expect(startActiveSession({ ...workouts[0], exercises: [saved] }).exercises[0].sets.map(({ weight, reps }) => ({ weight, reps }))).toEqual([
      { weight: 15, reps: 6 },
      { weight: 25, reps: 7 },
      { weight: 42.5, reps: 8 },
      { weight: 45, reps: 6 },
    ]);
  });

  it("persists added and removed set counts after a workout finishes", () => {
    const workouts = initialFourDaySplit();
    const session = startActiveSession(workouts[0]);
    session.exercises[0] = resizeActiveExerciseSets(session.exercises[0], 5);
    session.exercises[1] = resizeActiveExerciseSets(session.exercises[1], 2);
    session.exercises[0].sets.at(-1)!.completed = true;

    const updated = applySessionPerformance(workouts, session);
    expect(updated[0].exercises[0]).toMatchObject({ targetSets: 5 });
    expect(updated[0].exercises[0].sets).toHaveLength(5);
    expect(updated[0].exercises[1]).toMatchObject({ targetSets: 2 });
    expect(updated[0].exercises[1].sets).toHaveLength(2);
    expect(startActiveSession(updated[0]).exercises.map((exercise) => exercise.sets.length).slice(0, 2)).toEqual([5, 2]);
  });

  it("preserves isolation set counts and reps above twelve", () => {
    const workout = initialFourDaySplit()[0];
    const isolationIndex = workout.exercises.findIndex((exercise) => getExerciseDefinition(exercise.id)?.modality === "isolation");
    const isolation = resizeActiveExerciseSets(workout.exercises[isolationIndex], 4);
    isolation.lastReps = 18;
    isolation.sets = isolation.sets.map((set) => ({ ...set, reps: 18 }));
    workout.exercises[isolationIndex] = isolation;

    const normalized = startActiveSession(workout).exercises[isolationIndex];
    expect(normalized.targetSets).toBe(4);
    expect(normalized.sets).toHaveLength(4);
    expect(normalized.sets.every((set) => set.reps === 18)).toBe(true);
  });
});

describe("workout deload", () => {
  it("uses 75% working loads and recalculates warm-ups", () => {
    const workout = initialFourDaySplit()[0];
    workout.exercises[0].lastWeight = 100;
    workout.exercises[0].loadingType = "plate-loaded";
    const session = startDeloadSession(workout, new Date("2026-01-01T10:00:00.000Z"));

    expect(session.deload).toBe(true);
    expect(session.focus).toContain("Deload 75%");
    expect(session.exercises[0].sets.map((set) => set.weight)).toEqual([37.5, 52.5, 75, 75]);
    expect(workout.exercises[0].lastWeight).toBe(100);
  });

  it("rounds the reduced weight to the exercise increment", () => {
    const workout = initialFourDaySplit()[0];
    workout.exercises[0].lastWeight = 85;
    workout.exercises[0].loadingType = "pin-loaded";

    expect(startDeloadSession(workout).exercises[0].sets.map((set) => set.weight)).toEqual([35, 45, 65, 65]);
  });

  it("saves deload history without lowering the normal workout prescription", () => {
    const workouts = initialFourDaySplit();
    workouts[0].exercises[0].lastWeight = 100;
    workouts[0].exercises[0].loadingType = "plate-loaded";
    const session = startDeloadSession(workouts[0]);
    session.exercises[0].sets = session.exercises[0].sets.map((set) => ({ ...set, completed: true }));

    expect(completeActiveSession(session).deload).toBe(true);
    expect(applySessionPerformance(workouts, session)).toBe(workouts);
    expect(workouts[0].exercises[0].lastWeight).toBe(100);
  });
});

describe("repeat workout", () => {
  it("recreates a historical workout with the latest load for every exercise", () => {
    const workout = initialFourDaySplit()[0];
    const originalSession = startActiveSession(workout, new Date("2026-01-01T10:00:00.000Z"));
    originalSession.exercises.forEach((exercise) => { exercise.sets = exercise.sets.map((set) => ({ ...set, completed: true })); });
    const original = completeActiveSession(originalSession, new Date("2026-01-01T11:00:00.000Z"));
    const newerSession = startActiveSession(workout, new Date("2026-01-08T10:00:00.000Z"));
    newerSession.exercises[0].sets = newerSession.exercises[0].sets.map((set, index) => ({ ...set, weight: index >= 2 ? 50 : set.weight, reps: 8, completed: true }));
    newerSession.exercises[0].loadingType = "plate-loaded";
    newerSession.exercises[0].loadIncrement = 2.5;
    newerSession.exercises[0].restSeconds = 150;
    const newer = completeActiveSession(newerSession, new Date("2026-01-08T11:00:00.000Z"));

    const repeated = repeatSessionFromRecord(original, [original, newer], new Date("2026-01-10T10:00:00.000Z"));
    expect(repeated.workoutTitle).toBe(original.workoutTitle);
    expect(repeated.exercises.map((exercise) => exercise.id)).toEqual(original.exercises.map((exercise) => exercise.id));
    expect(repeated.exercises[0]).toMatchObject({ lastWeight: 50, loadingType: "plate-loaded", loadIncrement: 2.5, restSeconds: 150 });
    expect(repeated.exercises[0].sets.map((set) => set.weight)).toEqual([17.5, 24.5, 50, 50]);
    expect(repeated.exercises.flatMap((exercise) => exercise.sets).every((set) => !set.completed)).toBe(true);
  });

  it("uses an independent identifier when the historical session has no source workout", () => {
    const session = startActiveSession(initialFourDaySplit()[0]);
    const record = completeActiveSession(session);
    record.sourceWorkoutId = undefined;
    expect(repeatSessionFromRecord(record, [record]).workoutId).toBe(`repeat-${record.id}`);
  });

  it("can repeat a historical workout as a 75% deload", () => {
    const workout = initialFourDaySplit()[0];
    workout.exercises[0].lastWeight = 100;
    workout.exercises[0].loadingType = "plate-loaded";
    const record = completeActiveSession(startActiveSession(workout));
    const repeated = repeatSessionFromRecord(record, [record], new Date(), [workout], true);

    expect(repeated.deload).toBe(true);
    expect(repeated.exercises[0].sets.map((set) => set.weight)).toEqual([37.5, 52.5, 75, 75]);
  });
});

describe("warm-up and working sets", () => {
  it("uses 50% and 70% warm-ups before two working sets", () => {
    const workout = initialFourDaySplit()[0];
    workout.exercises[0].lastWeight = 100;
    const exercise = applyWarmupLoads(workout.exercises[0], 100);
    expect(exercise.sets.map((set) => set.weight)).toEqual([50, 70, 100, 100]);
  });

  it("uses one 70% warm-up for a three-set exercise", () => {
    const workout = initialFourDaySplit()[0];
    workout.exercises[1].lastWeight = 80;
    const exercise = startActiveSession(workout).exercises[1];
    expect(exercise.sets.map((set) => set.weight)).toEqual([56, 80, 80]);
  });

  it("rounds warm-ups to the selected machine increment", () => {
    const workout = initialFourDaySplit()[0];
    workout.exercises[0].lastWeight = 85;
    workout.exercises[0].loadingType = "pin-loaded";
    const exercise = applyWarmupLoads(workout.exercises[0], 85);
    expect(exercise.sets.map((set) => set.weight)).toEqual([45, 60, 85, 85]);
  });

  it("uses a custom exercise increment for warm-ups", () => {
    const workout = initialFourDaySplit()[0];
    workout.exercises[0].lastWeight = 83;
    workout.exercises[0].loadIncrement = 2;
    expect(applyWarmupLoads(workout.exercises[0], 83).sets.map((set) => set.weight)).toEqual([42, 58, 84, 84]);
  });

  it("preserves manually entered warm-up weights after completion and restart", () => {
    const workouts = initialFourDaySplit();
    const session = startActiveSession(workouts[0]);
    session.exercises[0].sets[0].weight = 12;
    session.exercises[0].sets[1].weight = 27;
    session.exercises[0].sets.slice(-2).forEach((set) => Object.assign(set, { weight: 40, reps: 8, completed: true }));

    const updated = applySessionPerformance(workouts, session);
    expect(updated[0].exercises[0].sets.map((set) => set.weight)).toEqual([12, 27, 40, 40]);
    expect(startActiveSession(updated[0]).exercises[0].sets.map((set) => set.weight)).toEqual([12, 27, 40, 40]);
  });
});

describe("units and workout editing", () => {
  it("converts display units without changing stored kilograms", () => {
    expect(displayWeight(100, "lb")).toBe(220.5);
    expect(storedWeight(220.5, "lb")).toBeCloseTo(100, 1);
  });

  it("shows and accepts plate-loaded weights per side while storing total load", () => {
    const exercise = { loadingType: "plate-loaded" as const };
    expect(displayExerciseWeight(100, exercise, "kg")).toBe(50);
    expect(storedExerciseWeight(50, exercise, "kg")).toBe(100);
    expect(displayExerciseWeight(100, exercise, "lb")).toBe(110.2);
  });

  it("shows and accepts pin-loaded weights per side while storing total load", () => {
    const exercise = { loadingType: "pin-loaded" as const };
    expect(displayExerciseWeight(80, exercise, "kg")).toBe(40);
    expect(storedExerciseWeight(40, exercise, "kg")).toBe(80);
  });

  it("shows and accepts conventional deadlift plates per side after the 20 kg bar", () => {
    const exercise = { id: "conventional-deadlift" };
    expect(displayExerciseWeight(150, exercise, "kg")).toBe(65);
    expect(displayExerciseWeight(20, exercise, "kg")).toBe(0);
    expect(storedExerciseWeight(65, exercise, "kg")).toBe(150);
  });

  it("updates prescriptions while retaining two working sets", () => {
    const exercise = updateExercisePrescription(initialFourDaySplit()[0].exercises[0], { targetSets: 5, repRange: [5, 7], loadIncrement: 2, restSeconds: 150 });
    expect(exercise.sets).toHaveLength(5);
    expect(exercise.repRange).toEqual([6, 7]);
    expect(exercise.loadIncrement).toBe(2);
    expect(exercise.restSeconds).toBe(150);
  });

  it("removes sets without allowing fewer than two working sets", () => {
    const exercise = initialFourDaySplit()[0].exercises[0];
    const reduced = updateExercisePrescription(exercise, { targetSets: exercise.targetSets - 1 });
    const minimum = updateExercisePrescription(reduced, { targetSets: 1 });

    expect(reduced.sets).toHaveLength(3);
    expect(minimum.sets).toHaveLength(2);
  });

  it("limits adjustable exercises to two through five sets", () => {
    const exercise = initialFourDaySplit()[0].exercises[0];

    expect(updateExercisePrescription(exercise, { targetSets: 8 }).sets).toHaveLength(5);
    expect(resizeActiveExerciseSets(exercise, 8).sets).toHaveLength(5);
    expect(resizeActiveExerciseSets(exercise, 1).sets).toHaveLength(2);
  });

  it("allows back squat resizing but keeps conventional deadlift on its calculator", () => {
    const source = initialFourDaySplit()[0].exercises[0];
    const squat = startActiveSession({ id: "strength", title: "Strength", focus: "3x3", exercises: [{ ...source, id: "back-squat", name: "Barbell Back Squat" }] }).exercises[0];
    const deadlift = startActiveSession({ id: "strength", title: "Strength", focus: "3x3", exercises: [{ ...source, id: "conventional-deadlift", name: "Conventional Deadlift" }] }).exercises[0];

    expect(resizeActiveExerciseSets(squat, 5).sets).toHaveLength(5);
    expect(resizeActiveExerciseSets(deadlift, 2)).toBe(deadlift);
    expect(deadlift.sets).toHaveLength(6);
  });

  it("creates and reorders custom exercises", () => {
    const workout = initialFourDaySplit()[0];
    const custom = createCustomExercise("Cable Y Raise", new Date("2026-01-01T00:00:00.000Z"));
    const withCustom = { ...workout, exercises: [...workout.exercises, custom] };
    const moved = moveWorkoutExercise(withCustom, custom.id, -1);
    expect(custom.name).toBe("Cable Y Raise");
    expect(moved.exercises.at(-2)?.id).toBe(custom.id);
  });
});

describe("progression", () => {
  it("recommends an increase after every set reaches the top of the range", () => {
    const exercise = initialFourDaySplit()[0].exercises[0];
    exercise.sets = exercise.sets.map((set) => ({ ...set, reps: exercise.repRange[1], completed: true }));
    expect(progression(exercise)).toMatch(/Ready to increase/);
  });

  it("recommends holding until the rep target is reached", () => {
    expect(progression(initialFourDaySplit()[0].exercises[0])).toMatch(/Progress when/);
  });

  it("uses the performed working load for a newly substituted exercise", () => {
    const exercise = initialFourDaySplit()[0].exercises[0];
    exercise.lastWeight = 0;
    exercise.sets = exercise.sets.map((set, index) => ({ ...set, weight: index >= 2 ? 100 : set.weight, reps: exercise.repRange[1], completed: true }));
    expect(progression(exercise)).toContain("102.5 kg");
  });
});

describe("exercise replacement", () => {
  it("replaces only the requested slot and retains its prescription", () => {
    const workouts = initialFourDaySplit();
    const original = workouts[0].exercises[0];
    const replacement = getExerciseDefinition("dumbbell-bench");
    expect(replacement).toBeDefined();
    const updated = replaceWorkoutExercise(workouts, workouts[0].id, original.id, replacement!);
    expect(updated[0].exercises[0].id).toBe("dumbbell-bench");
    expect(updated[0].exercises[0].targetSets).toBe(original.targetSets);
    expect(updated[0].exercises[0].repRange).toEqual(original.repRange);
    expect(updated[1]).toBe(workouts[1]);
  });

  it("reuses known performance for a replacement already in the program", () => {
    const workouts = initialFourDaySplit();
    const known = workouts[0].exercises.find((exercise) => exercise.id === "machine-chest")!;
    known.lastWeight = 92.5;
    const updated = replaceWorkoutExercise(workouts, workouts[2].id, "incline-machine", { id: known.id, name: known.name });
    expect(updated[2].exercises[0].lastWeight).toBe(92.5);
  });

  it("restores the best historical working-set load for a replacement", () => {
    const workouts = initialFourDaySplit();
    const historical = {
      ...workouts[0].exercises[0],
      id: "dumbbell-bench",
      name: "Dumbbell Bench Press",
      loadingType: "plate-loaded" as const,
      sets: workouts[0].exercises[0].sets.map((set, index) => ({ ...set, weight: index === 2 ? 90 : index === 3 ? 100 : 40, completed: true })),
    };
    const records = [{ id: "history", completedAt: "2026-07-27T10:00:00.000Z", workoutTitle: "Upper", exercises: [historical], volume: 0 }];
    const updated = replaceWorkoutExercise(workouts, "upper-a", "incline-smith", { id: "dumbbell-bench", name: "Dumbbell Bench Press" }, records);
    expect(updated[0].exercises[0].lastWeight).toBe(100);
    expect(updated[0].exercises[0].loadingType).toBe("plate-loaded");
    expect(updated[0].exercises[0].sets.map((set) => set.weight)).toEqual([50, 70, 100, 100]);
  });
});

describe("immutable workout draft editing", () => {
  it("replaces one slot without mutating the source workout or history", () => {
    const workout = initialFourDaySplit()[0];
    const sourceExercise = workout.exercises[0];
    sourceExercise.restSeconds = 150;
    sourceExercise.sets[0].completed = true;
    const replacement = getExerciseDefinition("dumbbell-bench")!;
    const historicalExercise = {
      ...workout.exercises[1],
      id: replacement.id,
      name: replacement.name,
      loadingType: "plate-loaded" as const,
      sets: workout.exercises[1].sets.map((set, index) => ({ ...set, weight: index === 2 ? 50 : 20, completed: true })),
    };
    const records = [{ id: "history", completedAt: "2026-07-27T10:00:00.000Z", workoutTitle: "Upper", exercises: [historicalExercise], volume: 0 }];
    const sourceSnapshot = structuredClone(workout);
    const historySnapshot = structuredClone(records);

    const updated = replaceExerciseInWorkoutDraft(workout, sourceExercise.id, replacement, { records });

    expect(updated).not.toBe(workout);
    expect(updated.exercises[0]).toMatchObject({ id: replacement.id, targetSets: sourceExercise.targetSets, repRange: sourceExercise.repRange, restSeconds: 150, lastWeight: 50 });
    expect(updated.exercises[0].sets.every((set) => !set.completed)).toBe(true);
    expect(workout).toEqual(sourceSnapshot);
    expect(records).toEqual(historySnapshot);
  });

  it("rejects a duplicate or unknown replacement as a safe no-op", () => {
    const workout = initialFourDaySplit()[0];
    const duplicate = workout.exercises[1];

    expect(replaceExerciseInWorkoutDraft(workout, workout.exercises[0].id, duplicate)).toBe(workout);
    expect(replaceExerciseInWorkoutDraft(workout, "missing-exercise", { id: "dumbbell-bench", name: "Dumbbell Bench Press" })).toBe(workout);
  });

  it("adds a distinct exercise without mutating the source and rejects duplicates", () => {
    const workout = initialFourDaySplit()[0];
    const sourceSnapshot = structuredClone(workout);
    const definition = getExerciseDefinition("cable-fly")!;

    const updated = addExerciseToWorkoutDraft(workout, definition);

    expect(updated).not.toBe(workout);
    expect(updated.exercises.at(-1)).toMatchObject({ id: definition.id, targetSets: 3 });
    expect(updated.exercises.at(-1)?.sets.every((set) => !set.completed)).toBe(true);
    expect(workout).toEqual(sourceSnapshot);
    expect(addExerciseToWorkoutDraft(updated, definition)).toBe(updated);
  });

  it("prevents an empty workout and clears an orphaned superset", () => {
    const workout = initialFourDaySplit()[0];
    const paired = toggleWorkoutSuperset(workout, workout.exercises[1].id);
    const removed = removeExerciseFromWorkoutDraft(paired, paired.exercises[1].id);

    expect(removed.exercises.every((exercise) => exercise.supersetId === undefined)).toBe(true);
    expect(paired.exercises[2].supersetId).toBeTruthy();

    const single = { ...workout, exercises: [workout.exercises[0]] };
    expect(removeExerciseFromWorkoutDraft(single, single.exercises[0].id)).toBe(single);
    expect(removeExerciseFromWorkoutDraft(workout, "missing-exercise")).toBe(workout);
  });

  it("reorders an exercise block without mutating the source", () => {
    const workout = initialFourDaySplit()[0];
    const paired = toggleWorkoutSuperset(workout, workout.exercises[1].id);
    const sourceSnapshot = structuredClone(paired);

    const moved = moveWorkoutExercise(paired, paired.exercises[1].id, 1);

    expect(moved).not.toBe(paired);
    expect(moved.exercises.filter((exercise) => exercise.supersetId)).toHaveLength(2);
    expect(paired).toEqual(sourceSnapshot);
    expect(moveWorkoutExercise(paired, "missing-exercise", 1)).toBe(paired);
  });
});

describe("modality prescriptions", () => {
  it("uses three sets and allows up to 20 reps for isolation exercises", () => {
    const isolation = initialFourDaySplit()[0].exercises.find((exercise) => exercise.id === "preacher-curl")!;
    expect(isolation.targetSets).toBe(3);
    expect(isolation.sets).toHaveLength(3);
    expect(isolation.repRange[0]).toBeGreaterThanOrEqual(6);
    expect(isolation.repRange[1]).toBeLessThanOrEqual(20);
  });

  it("starts compounds at six reps and caps them at 10", () => {
    const compounds = initialFourDaySplit().flatMap((workout) => workout.exercises).filter((exercise) => getExerciseDefinition(exercise.id)?.modality === "compound");
    expect(compounds.every((exercise) => exercise.repRange[0] >= 6 && exercise.repRange[1] <= 10)).toBe(true);
  });
});

describe("workout exercise management", () => {
  it("drops a superset after a distant block in one routine edit", () => {
    const workouts = initialFourDaySplit();
    const workout = toggleWorkoutSuperset(workouts[0], workouts[0].exercises[0].id);
    const ids = workout.exercises.map(({ id }) => id);
    const revised = editWorkoutRoutine(
      [workout, ...workouts.slice(1)], workout.id,
      { type: "reorder", exerciseId: ids[1], targetExerciseId: ids[4] }, [],
    );
    expect(revised[0].exercises.map(({ id }) => id)).toEqual([...ids.slice(2, 5), ...ids.slice(0, 2), ...ids.slice(5)]);
    expect(revised[0].exercises[0].id).toBe(ids[2]);
    expect(workout.exercises.map(({ id }) => id)).toEqual(ids);
  });

  it("applies routine edits to future starts while preserving an existing session and other days", () => {
    const workouts = initialFourDaySplit();
    const workout = workouts[0];
    const originalIds = workout.exercises.map(({ id }) => id);
    const existingSession = startExerciseSummarySession(workout, []);
    const addition = getExerciseDefinition("cable-fly")!;
    const replacement = getExerciseDefinition("dumbbell-bench")!;
    const added = editWorkoutRoutine(workouts, workout.id, { type: "add", exercise: addition }, []);
    const replaced = editWorkoutRoutine(added, workout.id, { type: "replace", exerciseId: originalIds[0], exercise: replacement }, []);
    const removed = editWorkoutRoutine(replaced, workout.id, { type: "remove", exerciseId: originalIds[1] }, []);
    const edited = editWorkoutRoutine(removed, workout.id, { type: "move", exerciseId: replacement.id, direction: 1 }, []);

    expect(startExerciseSummarySession(edited[0], []).exercises.map(({ id }) => id))
      .toEqual([originalIds[2], replacement.id, ...originalIds.slice(3), addition.id]);
    expect(existingSession.exercises.map(({ id }) => id)).toEqual(originalIds);
    expect(edited.slice(1)).toEqual(workouts.slice(1));
  });

  it("adds a distinct library exercise with its default prescription", () => {
    const workouts = initialFourDaySplit();
    const definition = getExerciseDefinition("cable-fly")!;
    const updated = addWorkoutExercise(workouts, workouts[0].id, definition);
    const added = updated[0].exercises.at(-1)!;
    expect(added).toMatchObject({ id: "cable-fly", targetSets: 3, lastWeight: 0 });
    expect(added.sets).toHaveLength(3);
    expect(addWorkoutExercise(updated, updated[0].id, definition)).toEqual(updated);
  });

  it("removes an exercise without allowing an empty workout", () => {
    const workouts = initialFourDaySplit();
    const removed = removeWorkoutExercise(workouts, workouts[0].id, workouts[0].exercises[0].id);
    expect(removed[0].exercises).toHaveLength(workouts[0].exercises.length - 1);
    const single = [{ ...workouts[0], exercises: [workouts[0].exercises[0]] }];
    expect(removeWorkoutExercise(single, single[0].id, single[0].exercises[0].id)).toBe(single);
  });
});

describe("loading type requirement", () => {
  it("reports exercises that are not configured", () => {
    const workout = initialFourDaySplit()[0];
    workout.exercises[0].loadingType = "plate-loaded";
    expect(exercisesMissingLoadingType(workout)).toHaveLength(workout.exercises.length - 1);
    workout.exercises.forEach((exercise) => { exercise.loadingType = "pin-loaded"; });
    expect(exercisesMissingLoadingType(workout)).toEqual([]);
  });
});
