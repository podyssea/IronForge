import type { SessionRecord } from "./training";

export const LIFT_SLOTS = [
  { id: "monday-lift", label: "Monday" },
  { id: "tuesday-lift", label: "Tuesday" },
  { id: "thursday-lift", label: "Thursday" },
  { id: "friday-lift", label: "Friday" },
] as const;
export type LiftSlot = typeof LIFT_SLOTS[number]["id"];
export type RunSlot = "saturday-primary" | "wednesday-optional";
export type PlannedSessionRef = { enrollmentId: string; week: number; slot: LiftSlot | RunSlot };

export type PlanEnrollment = {
  id: string;
  startedAt: string;
  startMonday: string;
  endedAt?: string;
  endedWeek?: number;
  workoutIds: string[];
  stage: number;
  attempt: number;
};

type AccessoryTarget =
  | { kind: "reps"; count: number; perSide?: true }
  | { kind: "hold"; seconds: number; perSide?: true }
  | { kind: "carry"; metres: number };
type AccessoryPrescription = {
  id: string;
  name: string;
  placement: "before" | "after";
  sets: number;
  target: AccessoryTarget;
  cue?: string;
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
  // These optional fields preserve data from older installations and backups.
  seconds?: number;
  metres?: number;
  notes?: string;
};
export type HybridPlanState = { enrollments: PlanEnrollment[]; runs: PlanRun[] };

const DAY_MS = 86_400_000;
const POWER_REST = "Rest 60–120 seconds. Keep each rep controlled.";
const ACCESSORIES: Record<LiftSlot, AccessoryPrescription[]> = {
  "monday-lift": [
    { id: "landmine-push-press", name: "Landmine push press", placement: "before", sets: 3, target: { kind: "reps", count: 5 }, cue: `Light dumbbell push press is an alternative. ${POWER_REST}` },
  ],
  "tuesday-lift": [
    { id: "low-box-jump", name: "Low box jump", placement: "before", sets: 3, target: { kind: "reps", count: 3 }, cue: `Use a low box and step down. ${POWER_REST}` },
    { id: "lateral-lunge", name: "Lateral lunge", placement: "after", sets: 2, target: { kind: "reps", count: 6, perSide: true }, cue: "Use a controlled, pain-free range." },
  ],
  "thursday-lift": [
    { id: "pallof-press", name: "Pallof press", placement: "after", sets: 2, target: { kind: "reps", count: 10, perSide: true } },
    { id: "copenhagen-plank", name: "Short-lever Copenhagen plank", placement: "after", sets: 2, target: { kind: "hold", seconds: 20, perSide: true } },
  ],
  "friday-lift": [
    { id: "cable-woodchop", name: "Cable woodchop", placement: "after", sets: 2, target: { kind: "reps", count: 10, perSide: true } },
    { id: "farmers-carry", name: "Farmer’s carry", placement: "after", sets: 3, target: { kind: "carry", metres: 30 } },
    { id: "hanging-knee-raise", name: "Hanging knee raise", placement: "after", sets: 2, target: { kind: "reps", count: 10 } },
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

export function wednesdayPrescription(stage: number): { workout: string; speed?: string } {
  if (stage <= 2) return { workout: "Rest or walk 20–30 min" };
  if (stage <= 4) return { workout: "30 sec jog / 2 min walk × 6", speed: "6–6.5" };
  if (stage <= 6) return { workout: "2 min jog / 2 min walk × 5", speed: "6–7" };
  return { workout: "15–20 min easy jog or run-walk", speed: "6.5–7" };
}

function localDayAsUTC(now: Date): number {
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
}

function localMonday(now: Date): number {
  return localDayAsUTC(now) - ((now.getDay() + 6) % 7) * DAY_MS;
}

export function createEnrollment(workoutIds: string[], now: Date): PlanEnrollment | null {
  if (workoutIds.length !== LIFT_SLOTS.length || !workoutIds.every(Boolean) || new Set(workoutIds).size !== LIFT_SLOTS.length) return null;
  const startedAt = now.toISOString();
  return { id: `hybrid-${startedAt}`, startedAt, startMonday: new Date(localMonday(now)).toISOString().slice(0, 10), workoutIds: [...workoutIds], stage: 1, attempt: 1 };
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

export function setPlanRunCompleted(enrollment: PlanEnrollment, runs: PlanRun[], slot: RunSlot, completed: boolean, now: Date): PlanRun[] | null {
  if (enrollment.endedAt) return null;
  const week = planWeek(enrollment, now);
  const existing = runs.find((run) => run.enrollmentId === enrollment.id && run.week === week && run.slot === slot);
  if ((existing?.completed ?? false) === completed) return runs;
  if (!completed) return runs.map((run) => run === existing ? { ...run, completed: false } : run);
  if (slot === "wednesday-optional" && enrollment.stage <= 2) return null;
  const run: PlanRun = {
    ...existing,
    id: existing?.id ?? `${enrollment.id}/${week}/${slot}`,
    enrollmentId: enrollment.id, week, slot, completed: true,
    date: new Date(localDayAsUTC(now)).toISOString().slice(0, 10), stage: enrollment.stage, attempt: enrollment.attempt,
  };
  return existing ? runs.map((item) => item === existing ? run : item) : [...runs, run];
}

export function primaryRunCount(enrollment: PlanEnrollment, runs: PlanRun[]): number {
  return new Set(runs.filter((run) => run.completed && run.enrollmentId === enrollment.id && run.slot === "saturday-primary"
    && run.stage === enrollment.stage && run.attempt === enrollment.attempt).map((run) => run.week)).size;
}

export function advanceStage(enrollment: PlanEnrollment, runs: PlanRun[]): PlanEnrollment | null {
  if (enrollment.endedAt || enrollment.stage >= SATURDAY_STAGES.length || primaryRunCount(enrollment, runs) < 2) return null;
  return { ...enrollment, stage: enrollment.stage + 1, attempt: enrollment.attempt + 1 };
}

export function returnToStage(enrollment: PlanEnrollment, stage: number): PlanEnrollment | null {
  if (enrollment.endedAt || !Number.isInteger(stage) || stage < 1 || stage >= enrollment.stage) return null;
  return { ...enrollment, stage, attempt: enrollment.attempt + 1 };
}
