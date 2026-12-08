import { describe, expect, it } from "vitest";
import { advanceStage, assignPlanWorkout, completedPlanLiftSlots, createEnrollment, creditBackfilledWorkout, setPlanRunCompleted, planWeek, primaryRunCount, returnToStage, toggleAccessorySet, wednesdayPrescription } from "./hybridPlan";
import { initialFourDaySplit, completeActiveSession, startExerciseSummarySession, applySessionPerformance } from "./training";
import { createWorkoutBackfillDraft, finalizeWorkoutBackfill, parsePastCalendarDate } from "./workoutBackfill";

const monday = new Date(2026, 11, 7, 23, 55);
const nextMonday = new Date(2026, 11, 14, 8);
const followingMonday = new Date(2026, 11, 21, 8);
const workouts = initialFourDaySplit();
const enrollment = createEnrollment(workouts.map((workout) => workout.id), monday);
if (!enrollment) throw new Error("Four distinct workout IDs are required.");

describe("hypertrophy and running plan", () => {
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
    expect(checked.items.find((item) => item.id === "farmers-carry")?.checks).toEqual([false, true, false]);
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

  it("counts checked primary weeks and advances only on request", () => {
    const first = setPlanRunCompleted(enrollment, [], "saturday-primary", true, monday);
    expect(first?.[0]).toMatchObject({ week: 1, stage: 1, completed: true });
    if (!first) throw new Error("Expected a checked run.");
    expect(setPlanRunCompleted(enrollment, first, "saturday-primary", true, monday)).toBe(first);
    expect(setPlanRunCompleted(enrollment, first, "wednesday-optional", true, nextMonday)).toBeNull();
    const second = setPlanRunCompleted(enrollment, first, "saturday-primary", true, followingMonday);
    if (!second) throw new Error("Expected a second checked run.");
    expect(advanceStage(enrollment, first)).toBeNull();
    expect(primaryRunCount(enrollment, second)).toBe(2);

    const unchecked = setPlanRunCompleted(enrollment, second, "saturday-primary", false, followingMonday);
    if (!unchecked) throw new Error("Expected to undo the check.");
    expect(unchecked).toHaveLength(2);
    expect(unchecked[1]).toMatchObject({ id: second[1].id, completed: false });
    expect(advanceStage(enrollment, unchecked)).toBeNull();
    const rechecked = setPlanRunCompleted(enrollment, unchecked, "saturday-primary", true, followingMonday);
    expect(rechecked).toEqual(second);
    const advanced = advanceStage(enrollment, second);
    expect(advanced?.stage).toBe(2);
    if (!advanced) throw new Error("Expected to advance.");
    const earlier = returnToStage(advanced, 1);
    expect(earlier?.stage).toBe(1);
    if (!earlier) throw new Error("Expected to return.");
    expect(primaryRunCount(earlier, second)).toBe(0);
  });

  it("allows prescribed optional runs without counting them, and keeps progress through missed weeks", () => {
    const fourthStage = { ...enrollment, stage: 4, attempt: 4 };
    const optional = setPlanRunCompleted(fourthStage, [], "wednesday-optional", true, nextMonday);
    if (!optional) throw new Error("Expected the optional run to be available.");
    expect(wednesdayPrescription(fourthStage.stage).workout).toBe("30 sec jog / 2 min walk × 6");
    expect(primaryRunCount(fourthStage, optional)).toBe(0);
    expect(planWeek(fourthStage, new Date(2027, 3, 5))).toBeGreaterThan(16);
  });
});
