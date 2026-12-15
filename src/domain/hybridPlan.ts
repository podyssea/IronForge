import type { SessionRecord } from "./training";

export const LIFT_SLOTS = [
  { id: "monday-lift", label: "Day 1" },
  { id: "tuesday-lift", label: "Day 2" },
  { id: "thursday-lift", label: "Day 3" },
  { id: "friday-lift", label: "Day 4" },
] as const;
export type LiftSlot = typeof LIFT_SLOTS[number]["id"];
export type RunSlot = "saturday-primary" | "wednesday-optional";
export type PlannedSessionRef = { enrollmentId: string; week: number; slot: LiftSlot | RunSlot };

export type PlanEnrollment = {
  id: string;
  startedAt: string;
  startMonday: string;
  runningStart?: string;
  runningFinished?: true;
  endedAt?: string;
  endedWeek?: number;
  workoutIds: string[];
  stage: number;
  attempt: number;
};

type AccessoryTarget =
  | { kind: "reps"; count: number; perSide?: true }
  | { kind: "hold"; seconds: number; minimumSeconds?: number; perSide?: true }
  | { kind: "carry"; metres: number };
type AccessoryPrescription = {
  id: string;
  name: string;
  placement: "before" | "after";
  sets: number;
  target: AccessoryTarget;
  cue?: string;
  optional?: true;
};
export type AccessoryItem = AccessoryPrescription & { checks: boolean[] };
export type PlanWorkout = PlannedSessionRef & { slot: LiftSlot; items: AccessoryItem[] };
export type PlanRun = PlannedSessionRef & {
  slot: RunSlot;
  id: string;
  date: string;
  stage: number;
  attempt: number;
  completed: boolean;
  runningStart?: string;
  // These optional fields preserve data from older installations and backups.
  seconds?: number;
  metres?: number;
  notes?: string;
};
export type HybridPlanState = { enrollments: PlanEnrollment[]; runs: PlanRun[] };

const DAY_MS = 86_400_000;
const ACCESSORIES: Record<LiftSlot, AccessoryPrescription[]> = {
  "monday-lift": [
    { id: "landmine-push-press", name: "Landmine push press", placement: "before", sets: 3, target: { kind: "reps", count: 5 }, cue: "Rest 90 seconds. Use a light dumbbell push press if needed." },
  ],
  "tuesday-lift": [
    { id: "low-box-jump", name: "Low box jump", placement: "before", sets: 3, target: { kind: "reps", count: 3 }, cue: "Rest 90–120 seconds. Step down after each jump." },
    { id: "lateral-lunge", name: "Lateral lunge", placement: "after", sets: 2, target: { kind: "reps", count: 6, perSide: true }, cue: "Use a controlled, pain-free range." },
  ],
  "thursday-lift": [
    { id: "pallof-press", name: "Pallof press", placement: "after", sets: 2, target: { kind: "reps", count: 10, perSide: true } },
    { id: "copenhagen-plank", name: "Short-lever Copenhagen plank", placement: "after", sets: 2, target: { kind: "hold", seconds: 20, minimumSeconds: 15, perSide: true } },
  ],
  "friday-lift": [
    { id: "farmers-carry", name: "Farmer’s carry", placement: "after", sets: 2, target: { kind: "carry", metres: 30 } },
    { id: "cable-woodchop", name: "Cable woodchop", placement: "after", sets: 2, target: { kind: "reps", count: 10, perSide: true } },
    { id: "hanging-knee-raise", name: "Hanging knee raise", optional: true, placement: "after", sets: 2, target: { kind: "reps", count: 10 } },
  ],
};

type TreadmillIntervals = { jogSeconds: number; walkSeconds: number; repeats: number };
type SaturdayStage = { workout: TreadmillIntervals | { continuousMinutes: number }; speed: string };
export const SATURDAY_STAGES: SaturdayStage[] = [
  { workout: { jogSeconds: 30, walkSeconds: 120, repeats: 8 }, speed: "6–6.5" },
  { workout: { jogSeconds: 60, walkSeconds: 120, repeats: 8 }, speed: "6–6.5" },
  { workout: { jogSeconds: 120, walkSeconds: 120, repeats: 6 }, speed: "6–7" },
  { workout: { jogSeconds: 180, walkSeconds: 120, repeats: 5 }, speed: "6–7" },
  { workout: { jogSeconds: 300, walkSeconds: 120, repeats: 4 }, speed: "6.5–7" },
  { workout: { jogSeconds: 480, walkSeconds: 120, repeats: 3 }, speed: "6.5–7.5" },
  { workout: { jogSeconds: 720, walkSeconds: 120, repeats: 2 }, speed: "6.5–7.5" },
  { workout: { continuousMinutes: 25 }, speed: "6.5–8" },
];

function localDayAsUTC(now: Date): number {
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
}

function localMonday(now: Date): number {
  return localDayAsUTC(now) - ((now.getDay() + 6) % 7) * DAY_MS;
}

export function planLocalDate(now: Date): string {
  return new Date(localDayAsUTC(now)).toISOString().slice(0, 10);
}

export function firstRunSaturday(start: string): string | undefined {
  const day = new Date(start + "T00:00:00Z");
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== start) return undefined;
  day.setUTCDate(day.getUTCDate() + 6 - day.getUTCDay());
  return day.toISOString().slice(0, 10);
}

export function scheduleRunning(enrollment: PlanEnrollment, start: string | undefined, now: Date): PlanEnrollment | null {
  const today = planLocalDate(now);
  if (enrollment.endedAt || (enrollment.runningStart && enrollment.runningStart <= today)) return null;
  if (start !== undefined && (start < today || !firstRunSaturday(start))) return null;
  return { ...enrollment, runningStart: start, stage: 1, attempt: 1 };
}

export function runningWeek(enrollment: PlanEnrollment, now: Date): number | undefined {
  const start = enrollment.runningStart;
  if (!start || start > planLocalDate(now)) return undefined;
  const saturday = firstRunSaturday(start);
  if (!saturday) return undefined;
  const days = (localDayAsUTC(now) - Date.parse(saturday)) / DAY_MS;
  return Math.max(1, Math.floor(days / 7) + 1);
}

export function runningPlanWeek(enrollment: PlanEnrollment, runs: PlanRun[]): number {
  return (enrollment.stage - 1) * 2 + Math.min(1, primaryRunCount(enrollment, runs)) + 1;
}

export function createEnrollment(workoutIds: string[], now: Date): PlanEnrollment | null {
  if (workoutIds.length !== LIFT_SLOTS.length || !workoutIds.every(Boolean) || new Set(workoutIds).size !== LIFT_SLOTS.length) return null;
  const startedAt = now.toISOString();
  return { id: `hybrid-${startedAt}`, startedAt, startMonday: new Date(localMonday(now)).toISOString().slice(0, 10), workoutIds: [...workoutIds], stage: 1, attempt: 1 };
}

export function ensureLiftingPlan(plan: HybridPlanState, workoutIds: string[], now: Date): HybridPlanState {
  const enrollment = plan.enrollments.find((entry) => !entry.endedAt) ?? plan.enrollments.at(-1);
  if (!enrollment) {
    const created = createEnrollment(workoutIds, now);
    return created ? { ...plan, enrollments: [created] } : plan;
  }

  const availableIds = new Set(workoutIds.filter(Boolean));
  const unusedIds = [...availableIds].filter((id) => !enrollment.workoutIds.includes(id));
  const mapping = enrollment.workoutIds.map((id) => availableIds.has(id) ? id : unusedIds.shift() ?? id);
  if (!enrollment.endedAt && mapping.every((id, index) => id === enrollment.workoutIds[index])) return plan;

  const resumed: PlanEnrollment = { ...enrollment, workoutIds: mapping };
  delete resumed.endedAt;
  delete resumed.endedWeek;
  return { ...plan, enrollments: plan.enrollments.map((entry) => entry === enrollment ? resumed : entry) };
}

export function planWeek(enrollment: PlanEnrollment, now: Date): number {
  return Math.max(1, Math.round((localMonday(now) - Date.parse(enrollment.startMonday)) / (7 * DAY_MS)) + 1);
}

export function assignPlanWorkout(enrollment: PlanEnrollment | undefined, workoutId: string, now: Date): PlanWorkout | undefined {
  if (!enrollment || enrollment.endedAt) return undefined;
  const slot = LIFT_SLOTS[enrollment.workoutIds.indexOf(workoutId)]?.id;
  if (!slot) return undefined;
  return {
    enrollmentId: enrollment.id, week: planWeek(enrollment, now), slot,
    items: ACCESSORIES[slot].map((item) => ({ ...item, checks: Array.from({ length: item.sets }, () => false) })),
  };
}

export function creditBackfilledWorkout<T extends SessionRecord>(enrollment: PlanEnrollment | undefined, record: T): T {
  if (!enrollment || enrollment.endedAt || record.plan || record.entryMode !== "backfill" || !record.performedOn || !record.sourceWorkoutId) return record;
  const slot = LIFT_SLOTS[enrollment.workoutIds.indexOf(record.sourceWorkoutId)]?.id;
  const daysSincePlanStart = (Date.parse(record.performedOn) - Date.parse(enrollment.startMonday)) / DAY_MS;
  if (!slot || !Number.isFinite(daysSincePlanStart) || daysSincePlanStart < 0) return record;
  const week = Math.floor(daysSincePlanStart / 7) + 1;
  return { ...record, plan: { enrollmentId: enrollment.id, week, slot, items: [] } };
}

export function completedPlanLiftSlots(enrollmentId: string, week: number, records: SessionRecord[]): Set<LiftSlot> {
  const slots = new Set<LiftSlot>();
  for (const { plan } of records) {
    if (plan?.enrollmentId === enrollmentId && plan.week === week) slots.add(plan.slot);
  }
  return slots;
}

export function toggleAccessorySet(plan: PlanWorkout, itemId: string, index: number): PlanWorkout {
  return {
    ...plan,
    items: plan.items.map((item) => item.id === itemId
      ? { ...item, checks: item.checks.map((checked, setIndex) => setIndex === index ? !checked : checked) }
      : item),
  };
}

export function setPlanRunCompleted(enrollment: PlanEnrollment, runs: PlanRun[], week: number, completed: boolean, now: Date): PlanRun[] | null {
  if (enrollment.endedAt || enrollment.runningFinished || !enrollment.runningStart || runningWeek(enrollment, now) !== week) return null;
  const { runningStart } = enrollment;
  const existing = runs.find((run) => run.enrollmentId === enrollment.id && run.runningStart === runningStart && run.week === week);
  if ((existing?.completed ?? false) === completed) return runs;
  if (existing?.completed && existing.attempt !== enrollment.attempt) return null;
  if (!completed) return runs.map((run) => run === existing ? { ...run, completed: false } : run);
  const run: PlanRun = {
    ...existing,
    id: existing?.id ?? `${enrollment.id}/running/${runningStart}/${week}`,
    enrollmentId: enrollment.id, runningStart, week, slot: "saturday-primary", completed: true,
    date: planLocalDate(now), stage: enrollment.stage, attempt: enrollment.attempt,
  };
  return existing ? runs.map((item) => item === existing ? run : item) : [...runs, run];
}

export function primaryRunCount(enrollment: PlanEnrollment, runs: PlanRun[]): number {
  return new Set(runs.filter((run) => run.completed && run.enrollmentId === enrollment.id && run.slot === "saturday-primary"
    && run.runningStart === enrollment.runningStart && run.stage === enrollment.stage && run.attempt === enrollment.attempt).map((run) => run.week)).size;
}

export function advanceStage(enrollment: PlanEnrollment, runs: PlanRun[]): PlanEnrollment | null {
  if (enrollment.endedAt || enrollment.stage >= SATURDAY_STAGES.length || primaryRunCount(enrollment, runs) < 2) return null;
  return { ...enrollment, stage: enrollment.stage + 1, attempt: enrollment.attempt + 1 };
}

export function returnToStage(enrollment: PlanEnrollment, stage: number): PlanEnrollment | null {
  if (enrollment.endedAt || !Number.isInteger(stage) || stage < 1 || stage >= enrollment.stage) return null;
  return { ...enrollment, stage, attempt: enrollment.attempt + 1 };
}
