import { describe, expect, it } from "vitest";
import { advanceStage, assignPlanWorkout, completedPlanLiftSlots, createEnrollment, creditBackfilledWorkout, ensureLiftingPlan, setPlanRunCompleted, planWeek, primaryRunCount, returnToStage, toggleAccessorySet, firstRunSaturday, runningWeek, runningPlanWeek, scheduleRunning, type PlanRun } from "./hybridPlan";
import { initialFourDaySplit, completeActiveSession, startExerciseSummarySession, applySessionPerformance } from "./training";
import { createWorkoutBackfillDraft, finalizeWorkoutBackfill, parsePastCalendarDate } from "./workoutBackfill";

const monday = new Date(2026, 11, 7, 23, 55);
const nextMonday = new Date(2026, 11, 14, 8);
const followingMonday = new Date(2026, 11, 21, 8);
const workouts = initialFourDaySplit();
const enrollment = createEnrollment(workouts.map((workout) => workout.id), monday);
if (!enrollment) throw new Error("Four distinct workout IDs are required.");

describe("hypertrophy and running plan", () => {
  it("creates and retains a lifting plan automatically", () => {
    const ids = workouts.map((workout) => workout.id);
    const plan = ensureLiftingPlan({ enrollments: [], runs: [] }, ids, monday);
    expect(plan.enrollments).toEqual([enrollment]);
    expect(ensureLiftingPlan(plan, ids, nextMonday)).toBe(plan);
    expect(planWeek(plan.enrollments[0], nextMonday)).toBe(2);
  });

  it("resumes the latest ended plan and keeps its week, running progress, and day order", () => {
    const ids = workouts.map((workout) => workout.id);
    const older = { ...enrollment, id: "older", endedAt: monday.toISOString(), endedWeek: 1 };
    const ended = {
      ...enrollment, endedAt: nextMonday.toISOString(), endedWeek: 2,
      workoutIds: [ids[1], ids[0], "missing-workout", ids[3]], runningStart: "2026-12-07", stage: 2,
    };
    const plan = ensureLiftingPlan({ enrollments: [older, ended], runs: [] }, ids, followingMonday);
    const resumed = plan.enrollments[1];
    expect(plan.enrollments[0]).toBe(older);
    expect(resumed).toEqual({ ...enrollment, workoutIds: [ids[1], ids[0], ids[2], ids[3]], runningStart: "2026-12-07", stage: 2 });
    expect(planWeek(resumed, followingMonday)).toBe(3);
    expect(assignPlanWorkout(resumed, ids[1], followingMonday)?.slot).toBe("monday-lift");
  });

  it("uses local Monday weeks and assigns lifting by stable ID", () => {
    expect(planWeek(enrollment, new Date(2026, 11, 13, 23, 59))).toBe(1);
    expect(planWeek(enrollment, nextMonday)).toBe(2);
    expect(createEnrollment(["a", "a", "b", "c"], monday)).toBeNull();
    expect(assignPlanWorkout(enrollment, workouts[2].id, monday)?.slot).toBe("thursday-lift");
    expect(assignPlanWorkout({ ...enrollment, endedAt: monday.toISOString() }, workouts[2].id, nextMonday)).toBeUndefined();
  });

  it("snapshots accessory checks without affecting lifting or a repeated session", () => {
    const lifting = startExerciseSummarySession(workouts[3], [], monday);
    const plan = assignPlanWorkout(enrollment, lifting.workoutId, monday);
    if (!plan) throw new Error("Expected a mapped Friday session.");
    const checked = toggleAccessorySet(plan, "farmers-carry", 1);
    expect(checked.items.find((item) => item.id === "farmers-carry")?.checks).toEqual([false, true]);
    expect(toggleAccessorySet(checked, "farmers-carry", 1)).toEqual(plan);
    const record = completeActiveSession({ ...lifting, plan: checked }, nextMonday);
    expect(record.plan).toEqual(checked);
    expect(record.volume).toBe(completeActiveSession(lifting, nextMonday).volume);
    expect(applySessionPerformance(workouts, { ...lifting, plan: checked })).toEqual(applySessionPerformance(workouts, lifting));
  });

  it("counts a missed workout in its training week, once per slot, without adding accessory checks", () => {
    function missed(date: string, index: number, id: string) {
      const parsed = parsePastCalendarDate(date, nextMonday);
      if (!parsed.ok) throw new Error(parsed.error.message);
      const draft = createWorkoutBackfillDraft({ performedOn: parsed.value, source: { type: "planned", workout: workouts[index] } }, id);
      const finalized = finalizeWorkoutBackfill(draft, nextMonday);
      if (!finalized.ok) throw new Error(finalized.error.message);
      return finalized.value;
    }

    const friday = missed("2026-12-13", 3, "friday");
    const thursday = missed("2026-12-10", 2, "thursday");
    const duplicateFriday = missed("2026-12-12", 3, "friday-again");
    const previousWeek = missed("2026-12-06", 3, "before-plan");
    const credited = creditBackfilledWorkout(enrollment, friday);
    expect(credited).toEqual({ ...friday, plan: { enrollmentId: enrollment.id, week: 1, slot: "friday-lift", items: [] } });
    expect(creditBackfilledWorkout(enrollment, previousWeek)).toBe(previousWeek);
    expect(creditBackfilledWorkout(enrollment, { ...friday, sourceWorkoutId: "unmapped" }).plan).toBeUndefined();
    expect(creditBackfilledWorkout({ ...enrollment, endedAt: monday.toISOString() }, friday)).toBe(friday);
    const records = [credited, creditBackfilledWorkout(enrollment, thursday), creditBackfilledWorkout(enrollment, duplicateFriday)];
    expect(completedPlanLiftSlots(enrollment.id, 1, records)).toEqual(new Set(["friday-lift", "thursday-lift"]));
    expect(completedPlanLiftSlots(enrollment.id, 2, records).size).toBe(0);
    expect(completedPlanLiftSlots(enrollment.id, 1, records.slice(1, 2)).size).toBe(1);
  });

  it("starts running at week one after months of lifting", () => {
    const start = "2027-02-11";
    const scheduled = scheduleRunning(enrollment, start, monday);
    if (!scheduled) throw new Error("Expected a scheduled run.");
    const startDay = new Date(2027, 1, 11, 12);
    expect(firstRunSaturday(start)).toBe("2027-02-13");
    expect(runningWeek(scheduled, new Date(2027, 1, 10, 23, 59))).toBeUndefined();
    expect(runningWeek(scheduled, startDay)).toBe(1);
    expect(runningWeek(scheduled, new Date(2027, 1, 20))).toBe(2);
    expect(planWeek(scheduled, startDay)).toBeGreaterThan(1);
    expect(assignPlanWorkout(scheduled, workouts[0].id, startDay)).toEqual(assignPlanWorkout(enrollment, workouts[0].id, startDay));
    expect(setPlanRunCompleted(scheduled, [], 1, true, monday)).toBeNull();
    expect(scheduleRunning(scheduled, undefined, nextMonday)?.runningStart).toBeUndefined();
    expect(scheduleRunning(scheduled, undefined, startDay)).toBeNull();
    expect(scheduleRunning(enrollment, "2027-02-30", monday)).toBeNull();
    expect(scheduleRunning(enrollment, "2026-12-06", monday)).toBeNull();
  });

  it("counts one Saturday run per week and keeps legacy runs separate", () => {
    const running = scheduleRunning(enrollment, "2026-12-07", monday);
    if (!running) throw new Error("Expected a running start.");
    const legacy: PlanRun[] = [{
      id: "legacy", enrollmentId: running.id, slot: "wednesday-optional", date: "2026-12-09",
      week: 1, stage: 1, attempt: 1, completed: true,
    }, {
      id: "legacy-saturday", enrollmentId: running.id, slot: "saturday-primary", date: "2026-12-12",
      week: 1, stage: 1, attempt: 1, completed: true,
    }];
    expect(runningPlanWeek(running, legacy)).toBe(1);
    const first = setPlanRunCompleted(running, legacy, 1, true, monday);
    if (!first) throw new Error("Expected a checked run.");
    expect(first.slice(0, 2)).toEqual(legacy);
    expect(first[2]).toMatchObject({ week: 1, stage: 1, completed: true });
    expect(setPlanRunCompleted(running, first, 1, true, monday)).toBe(first);
    expect(advanceStage(running, first)).toBeNull();
    expect(runningPlanWeek(running, first)).toBe(2);

    const second = setPlanRunCompleted(running, first, 2, true, followingMonday);
    if (!second) throw new Error("Expected a second checked run.");
    expect(primaryRunCount(running, second)).toBe(2);
    const unchecked = setPlanRunCompleted(running, second, 2, false, followingMonday);
    if (!unchecked) throw new Error("Expected to undo the check.");
    expect(unchecked).toHaveLength(second.length);
    expect(unchecked.at(-1)).toMatchObject({ id: second.at(-1)?.id, completed: false });
    expect(advanceStage(running, unchecked)).toBeNull();
    expect(setPlanRunCompleted(running, unchecked, 2, true, followingMonday)).toEqual(second);
    const advanced = advanceStage(running, second);
    if (!advanced) throw new Error("Expected to advance.");
    expect(runningPlanWeek(advanced, second)).toBe(3);
    const earlier = returnToStage(advanced, 1);
    if (!earlier) throw new Error("Expected to return.");
    expect(primaryRunCount(earlier, second)).toBe(0);
  });
});
