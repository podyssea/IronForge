import { ActiveSession, canonicalExerciseName, Exercise, ExerciseLogFormat, normalizeExercisePrescription, normalizeLegacyExercisePrescription, normalizeSupersetPairs, SessionRecord, TrainingPhase, WeightUnit, Workout } from "../domain/training";
import { CONVENTIONAL_DEADLIFT_ID, isDeadliftCalculatorInput } from "../domain/deadlift";
import { CoachingDecision, CoachingProfile, DEFAULT_COACHING_PROFILE } from "../domain/coaching";
import { Equipment, ExperienceLevel, TrainingStyle } from "../domain/exerciseLibrary";
import { personalBaselineRecords, personalBaselineWorkouts, strengthFocusedFourDaySplit } from "../domain/personalBaseline";
import { TemporaryTrainingPlan } from "../domain/temporaryPlan";
import { normalizeBackfillRecordMetadata } from "../domain/workoutBackfill";
import { LIFT_SLOTS, SATURDAY_STAGES, creditBackfilledWorkout, type HybridPlanState, type PlanEnrollment, type PlanRun, type PlanWorkout } from "../domain/hybridPlan";

export const CURRENT_SCHEMA_VERSION = 19;

export type AppSettings = { weightUnit: WeightUnit; defaultRestSeconds: number };
export const DEFAULT_APP_SETTINGS: AppSettings = { weightUnit: "kg", defaultRestSeconds: 90 };
type LegacyAppSettings = AppSettings & { effortMetric: "rir" | "rpe" };

export type LegacyProgramPreferences = {
  trainingDays: number;
  phase: TrainingPhase;
};

export type ProgramPreferences = LegacyProgramPreferences & {
  routineStartedAt: string;
  routineChangeDeferred: boolean;
};

export type PreviousRoutine = {
  workouts: Workout[];
  routineStartedAt: string;
  routineChangeDeferred: boolean;
};

export type AppState = {
  workouts: Workout[];
  records: SessionRecord[];
  program: ProgramPreferences;
  activeSession: ActiveSession | null;
  coachingProfile: CoachingProfile;
  coachingDecisions: CoachingDecision[];
  settings: AppSettings;
  temporaryPlans: TemporaryTrainingPlan[];
  previousRoutine: PreviousRoutine | null;
  hybridPlan?: HybridPlanState;
};

type LegacyAppState = Omit<AppState, "settings" | "program" | "previousRoutine"> & { program: LegacyProgramPreferences };
type StoredAppStateV1 = Omit<LegacyAppState, "activeSession" | "coachingProfile" | "coachingDecisions"> & { schemaVersion: 1 };
type StoredAppStateV2 = Omit<LegacyAppState, "coachingProfile" | "coachingDecisions"> & { schemaVersion: 2 };
export type StoredAppStateV3 = Omit<LegacyAppState, "coachingDecisions"> & { schemaVersion: 3 };
export type StoredAppStateV4 = Omit<LegacyAppState, "coachingDecisions"> & { schemaVersion: 4 };
export type StoredAppStateV5 = LegacyAppState & { schemaVersion: 5 };
export type StoredAppStateV6 = LegacyAppState & { schemaVersion: 6 };
export type StoredAppStateV7 = LegacyAppState & { schemaVersion: 7 };
export type StoredAppStateV8 = LegacyAppState & { schemaVersion: 8 };
export type StoredAppStateV9 = Omit<AppState, "settings" | "previousRoutine"> & { settings: LegacyAppSettings; schemaVersion: 9 };
export type StoredAppStateV10 = Omit<AppState, "program" | "previousRoutine"> & { program: LegacyProgramPreferences; schemaVersion: 10 };
export type StoredAppStateV11 = Omit<AppState, "temporaryPlans" | "previousRoutine"> & { schemaVersion: 11 };
export type StoredAppStateV12 = Omit<AppState, "previousRoutine"> & { schemaVersion: 12 };
export type StoredAppStateV13 = AppState & { schemaVersion: 13 };
export type StoredAppStateV14 = AppState & { schemaVersion: 14 };
export type StoredAppStateV15 = AppState & { schemaVersion: 15 };
export type StoredAppStateV16 = AppState & { schemaVersion: 16 };
export type StoredAppStateV19 = AppState & { schemaVersion: 19 };

export function migrateStoredState(value: unknown): AppState | null {
  if (!isRecord(value) || typeof value.schemaVersion !== "number") return null;
  switch (value.schemaVersion) {
    case 1:
      return isStoredAppStateV1(value) ? { workouts: value.workouts, records: normalizeRecords(value.records), program: normalizeProgramPreferences(value.program, value.records), activeSession: null, coachingProfile: { ...DEFAULT_COACHING_PROFILE }, coachingDecisions: [], settings: { ...DEFAULT_APP_SETTINGS }, temporaryPlans: [], previousRoutine: null } : null;
    case 2:
      return isStoredAppStateV2(value) ? { workouts: value.workouts, records: normalizeRecords(value.records), program: normalizeProgramPreferences(value.program, value.records), activeSession: normalizeActiveSession(value.activeSession), coachingProfile: { ...DEFAULT_COACHING_PROFILE }, coachingDecisions: [], settings: { ...DEFAULT_APP_SETTINGS }, temporaryPlans: [], previousRoutine: null } : null;
    case 3:
      return isStoredAppStateV3(value) ? { workouts: value.workouts, records: normalizeRecords(value.records), program: normalizeProgramPreferences(value.program, value.records), activeSession: normalizeActiveSession(value.activeSession), coachingProfile: value.coachingProfile, coachingDecisions: [], settings: { ...DEFAULT_APP_SETTINGS }, temporaryPlans: [], previousRoutine: null } : null;
    case 4:
      return isStoredAppStateV4(value) ? { workouts: value.workouts, records: normalizeRecords(value.records), program: normalizeProgramPreferences(value.program, value.records), activeSession: value.activeSession, coachingProfile: value.coachingProfile, coachingDecisions: [], settings: { ...DEFAULT_APP_SETTINGS }, temporaryPlans: [], previousRoutine: null } : null;
    case 5:
      return isStoredAppStateV5(value) ? {
        workouts: personalBaselineWorkouts(),
        records: personalBaselineRecords(),
        program: normalizeProgramPreferences({ trainingDays: 4, phase: "hypertrophy" }, personalBaselineRecords()),
        activeSession: null,
        coachingProfile: value.coachingProfile,
        coachingDecisions: [],
        settings: { ...DEFAULT_APP_SETTINGS },
        temporaryPlans: [],
        previousRoutine: null,
      } : null;
    case 6:
      return isStoredAppStateV6(value) ? {
        workouts: personalBaselineWorkouts(),
        records: personalBaselineRecords(),
        program: normalizeProgramPreferences({ trainingDays: 4, phase: "hypertrophy" }, personalBaselineRecords()),
        activeSession: null,
        coachingProfile: value.coachingProfile,
        coachingDecisions: [],
        settings: { ...DEFAULT_APP_SETTINGS },
        temporaryPlans: [],
        previousRoutine: null,
      } : null;
    case 7:
      return isStoredAppStateV7(value) ? { workouts: value.workouts, records: normalizeRecords(value.records), program: normalizeProgramPreferences(value.program, value.records), activeSession: value.activeSession, coachingProfile: value.coachingProfile, coachingDecisions: value.coachingDecisions, settings: { ...DEFAULT_APP_SETTINGS }, temporaryPlans: [], previousRoutine: null } : null;
    case 8:
      return isStoredAppStateV8(value) ? { workouts: value.workouts, records: normalizeRecords(value.records), program: normalizeProgramPreferences(value.program, value.records), activeSession: value.activeSession, coachingProfile: value.coachingProfile, coachingDecisions: value.coachingDecisions, settings: { ...DEFAULT_APP_SETTINGS }, temporaryPlans: [], previousRoutine: null } : null;
    case 9:
      return isStoredAppStateV9(value) ? { workouts: normalizeWorkouts(value.workouts), records: normalizeRecords(value.records), program: normalizeProgramPreferences(value.program, value.records), activeSession: normalizeActiveSession(value.activeSession), coachingProfile: value.coachingProfile, coachingDecisions: value.coachingDecisions, settings: { weightUnit: value.settings.weightUnit, defaultRestSeconds: value.settings.defaultRestSeconds }, temporaryPlans: [], previousRoutine: null } : null;
    case 10:
      return isStoredAppStateV10(value) ? { workouts: normalizeWorkouts(value.workouts), records: normalizeRecords(value.records), program: normalizeProgramPreferences(value.program, value.records), activeSession: normalizeActiveSession(value.activeSession), coachingProfile: value.coachingProfile, coachingDecisions: value.coachingDecisions, settings: value.settings, temporaryPlans: [], previousRoutine: null } : null;
    case 11:
      return isStoredAppStateV11(value) ? { workouts: normalizeWorkouts(value.workouts), records: normalizeRecords(value.records), program: value.program, activeSession: normalizeActiveSession(value.activeSession), coachingProfile: value.coachingProfile, coachingDecisions: value.coachingDecisions, settings: value.settings, temporaryPlans: [], previousRoutine: null } : null;
    case 12:
      return isStoredAppStateV12(value) ? { workouts: normalizeWorkouts(value.workouts), records: normalizeRecords(value.records), program: value.program, activeSession: normalizeActiveSession(value.activeSession), coachingProfile: value.coachingProfile, coachingDecisions: value.coachingDecisions, settings: value.settings, temporaryPlans: value.temporaryPlans.map((plan) => ({ ...plan, workouts: normalizeWorkouts(plan.workouts) })), previousRoutine: recoverPreviousRoutine(value.workouts, value.records) } : null;
    case 13:
      if (!isStoredAppStateV13(value)) return null;
      return {
        workouts: strengthFocusedFourDaySplit(value.workouts, value.records),
        records: normalizeRecords(value.records),
        program: { ...value.program, trainingDays: 4, phase: "strength", routineStartedAt: new Date().toISOString(), routineChangeDeferred: false },
        activeSession: normalizeActiveSession(value.activeSession),
        coachingProfile: value.coachingProfile,
        coachingDecisions: value.coachingDecisions,
        settings: value.settings,
        temporaryPlans: value.temporaryPlans.map((plan) => ({ ...plan, workouts: normalizeWorkouts(plan.workouts) })),
        previousRoutine: { workouts: normalizeWorkouts(value.workouts), routineStartedAt: value.program.routineStartedAt, routineChangeDeferred: true },
      };
    case 14:
      return isStoredAppStateV14(value) ? { workouts: normalizeWorkouts(value.workouts), records: normalizeRecords(value.records), program: value.program, activeSession: normalizeActiveSession(value.activeSession), coachingProfile: value.coachingProfile, coachingDecisions: value.coachingDecisions, settings: value.settings, temporaryPlans: value.temporaryPlans.map((plan) => ({ ...plan, workouts: normalizeWorkouts(plan.workouts) })), previousRoutine: value.previousRoutine ? { ...value.previousRoutine, workouts: normalizeWorkouts(value.previousRoutine.workouts) } : null } : null;
    case 15:
      return isStoredAppStateV15(value) ? { workouts: normalizeWorkouts(value.workouts), records: normalizeRecords(value.records), program: value.program, activeSession: normalizeActiveSession(value.activeSession), coachingProfile: value.coachingProfile, coachingDecisions: value.coachingDecisions, settings: value.settings, temporaryPlans: value.temporaryPlans.map((plan) => ({ ...plan, workouts: normalizeWorkouts(plan.workouts) })), previousRoutine: value.previousRoutine ? { ...value.previousRoutine, workouts: normalizeWorkouts(value.previousRoutine.workouts) } : null } : null;
    case 17:
    case 18:
    case 19: {
      const liftingState = migrateStoredState({ ...value, schemaVersion: 16 });
      if (!liftingState) return null;
      const hybridPlan = normalizeHybridPlan(value.hybridPlan);
      if (!hybridPlan) return liftingState;
      const activeEnrollment = hybridPlan.enrollments.find((enrollment) => !enrollment.endedAt);
      const records = value.schemaVersion < 19 && activeEnrollment
        ? liftingState.records.map((record) => creditBackfilledWorkout(activeEnrollment, record))
        : liftingState.records;
      return { ...liftingState, hybridPlan, records };
    }
    case 16:
      return isStoredAppStateV16(value) ? { workouts: normalizeWorkouts(value.workouts), records: normalizeRecords(value.records), program: value.program, activeSession: normalizeActiveSession(value.activeSession), coachingProfile: value.coachingProfile, coachingDecisions: value.coachingDecisions, settings: value.settings, temporaryPlans: value.temporaryPlans.map((plan) => ({ ...plan, workouts: normalizeWorkouts(plan.workouts) })), previousRoutine: value.previousRoutine ? { ...value.previousRoutine, workouts: normalizeWorkouts(value.previousRoutine.workouts) } : null } : null;
    default:
      console.warn(`GymJournal: unsupported storage schema version ${value.schemaVersion}.`);
      return null;
  }
}

export function isWorkoutArray(value: unknown): value is Workout[] {
  return Array.isArray(value) && value.length > 0 && value.every(isWorkout);
}

export function isSessionRecordArray(value: unknown): value is SessionRecord[] {
  return isSessionRecordArrayForSchema(value, true);
}

function isSessionRecordArrayForSchema(value: unknown, allowSummary: boolean): value is SessionRecord[] {
  return Array.isArray(value) && value.every((record) => isRecord(record)
    && typeof record.id === "string"
    && typeof record.completedAt === "string"
    && typeof record.workoutTitle === "string"
    && (record.deload === undefined || typeof record.deload === "boolean")
    && (record.readiness === undefined || isReadiness(record.readiness))
    && Array.isArray(record.exercises)
    && isValidLogFormat(record.exerciseLogFormat, allowSummary)
    && record.exercises.every((exercise) => isExercise(exercise, record.exerciseLogFormat === "exercise-summary-v1"))
    && isRecordVolume(record));
}

export function isProgramPreferences(value: unknown): value is LegacyProgramPreferences {
  return isRecord(value)
    && Number.isInteger(value.trainingDays)
    && (value.trainingDays as number) >= 2
    && (value.trainingDays as number) <= 6
    && (value.phase === "strength" || value.phase === "hypertrophy" || value.phase === "deload");
}

export function normalizeProgramPreferences(program: LegacyProgramPreferences, records: SessionRecord[] = [], now = new Date()): ProgramPreferences {
  const validDates = records.map((record) => new Date(record.completedAt)).filter((date) => !Number.isNaN(date.getTime())).sort((a, b) => a.getTime() - b.getTime());
  return {
    ...program,
    routineStartedAt: validDates[0]?.toISOString() ?? now.toISOString(),
    routineChangeDeferred: false,
  };
}

function isStoredAppStateV1(value: Record<string, unknown>): value is StoredAppStateV1 {
  return value.schemaVersion === 1 && isWorkoutArray(value.workouts) && isSessionRecordArrayForSchema(value.records, false) && isProgramPreferences(value.program);
}

function isStoredAppStateV2(value: Record<string, unknown>): value is StoredAppStateV2 {
  return value.schemaVersion === 2
    && isWorkoutArray(value.workouts)
    && isSessionRecordArrayForSchema(value.records, false)
    && isProgramPreferences(value.program)
    && (value.activeSession === null || isActiveSession(value.activeSession));
}

function isStoredAppStateV3(value: Record<string, unknown>): value is StoredAppStateV3 {
  return value.schemaVersion === 3
    && isWorkoutArray(value.workouts)
    && isSessionRecordArrayForSchema(value.records, false)
    && isProgramPreferences(value.program)
    && (value.activeSession === null || isActiveSession(value.activeSession))
    && isCoachingProfile(value.coachingProfile);
}

function isStoredAppStateV4(value: Record<string, unknown>): value is StoredAppStateV4 {
  return value.schemaVersion === 4
    && isWorkoutArray(value.workouts)
    && isSessionRecordArrayForSchema(value.records, false)
    && isProgramPreferences(value.program)
    && (value.activeSession === null || (isActiveSession(value.activeSession) && typeof value.activeSession.notes === "string"))
    && isCoachingProfile(value.coachingProfile);
}

function isStoredAppStateV5(value: Record<string, unknown>): value is StoredAppStateV5 {
  return value.schemaVersion === 5
    && isWorkoutArray(value.workouts)
    && isSessionRecordArrayForSchema(value.records, false)
    && isProgramPreferences(value.program)
    && (value.activeSession === null || (isActiveSession(value.activeSession) && typeof value.activeSession.notes === "string"))
    && isCoachingProfile(value.coachingProfile)
    && Array.isArray(value.coachingDecisions)
    && value.coachingDecisions.every(isCoachingDecision);
}

function isStoredAppStateV6(value: Record<string, unknown>): value is StoredAppStateV6 {
  return value.schemaVersion === 6
    && isWorkoutArray(value.workouts)
    && isSessionRecordArrayForSchema(value.records, false)
    && isProgramPreferences(value.program)
    && (value.activeSession === null || (isActiveSession(value.activeSession) && typeof value.activeSession.notes === "string"))
    && isCoachingProfile(value.coachingProfile)
    && Array.isArray(value.coachingDecisions)
    && value.coachingDecisions.every(isCoachingDecision);
}

function isStoredAppStateV7(value: Record<string, unknown>): value is StoredAppStateV7 {
  return value.schemaVersion === 7
    && isWorkoutArray(value.workouts)
    && isSessionRecordArrayForSchema(value.records, false)
    && isProgramPreferences(value.program)
    && (value.activeSession === null || (isActiveSession(value.activeSession) && typeof value.activeSession.notes === "string"))
    && isCoachingProfile(value.coachingProfile)
    && Array.isArray(value.coachingDecisions)
    && value.coachingDecisions.every(isCoachingDecision);
}

function isStoredAppStateV8(value: Record<string, unknown>): value is StoredAppStateV8 {
  return value.schemaVersion === 8
    && isWorkoutArray(value.workouts)
    && isSessionRecordArrayForSchema(value.records, false)
    && isProgramPreferences(value.program)
    && (value.activeSession === null || (isActiveSession(value.activeSession) && typeof value.activeSession.notes === "string"))
    && isCoachingProfile(value.coachingProfile)
    && Array.isArray(value.coachingDecisions)
    && value.coachingDecisions.every(isCoachingDecision);
}

function isStoredAppStateV9(value: Record<string, unknown>): value is StoredAppStateV9 {
  return value.schemaVersion === 9
    && isStoredAppStateV8({ ...value, schemaVersion: 8 })
    && isLegacyAppSettings(value.settings);
}

function isStoredAppStateV10(value: Record<string, unknown>): value is StoredAppStateV10 {
  return value.schemaVersion === 10
    && isStoredAppStateV8({ ...value, schemaVersion: 8 })
    && isAppSettings(value.settings);
}

function isStoredAppStateV11(value: Record<string, unknown>): value is StoredAppStateV11 {
  return value.schemaVersion === 11
    && isStoredAppStateV8({ ...value, schemaVersion: 8 })
    && isAppSettings(value.settings)
    && isCurrentProgramPreferences(value.program);
}

function isStoredAppStateV12(value: Record<string, unknown>): value is StoredAppStateV12 {
  return value.schemaVersion === 12
    && isStoredAppStateV11({ ...value, schemaVersion: 11 })
    && Array.isArray(value.temporaryPlans)
    && value.temporaryPlans.every((plan) => isRecord(plan)
      && typeof plan.id === "string"
      && typeof plan.name === "string"
      && (plan.status === "draft" || plan.status === "active" || plan.status === "completed")
      && typeof plan.createdAt === "string"
      && typeof plan.startsAt === "string"
      && typeof plan.endsAt === "string"
      && isWorkoutArray(plan.workouts));
}

function isStoredAppStateV13(value: Record<string, unknown>): value is StoredAppStateV13 {
  return value.schemaVersion === 13
    && isStoredAppStateV12({ ...value, schemaVersion: 12 })
    && (value.previousRoutine === null || (isRecord(value.previousRoutine)
      && isWorkoutArray(value.previousRoutine.workouts)
      && typeof value.previousRoutine.routineStartedAt === "string"
      && !Number.isNaN(new Date(value.previousRoutine.routineStartedAt).getTime())
      && typeof value.previousRoutine.routineChangeDeferred === "boolean"));
}

function isStoredAppStateV14(value: Record<string, unknown>): value is StoredAppStateV14 {
  return value.schemaVersion === 14
    && isStoredAppStateV13({ ...value, schemaVersion: 13 });
}

function isStoredAppStateV15(value: Record<string, unknown>): value is StoredAppStateV15 {
  return value.schemaVersion === 15
    && value.activeSession !== undefined
    && (!isRecord(value.activeSession) || value.activeSession.exerciseLogFormat === undefined || value.activeSession.exerciseLogFormat === "legacy-set-v1")
    && isSessionRecordArrayForSchema(value.records, false)
    && isStoredAppStateV14({ ...value, schemaVersion: 14 });
}

function isStoredAppStateV16(value: Record<string, unknown>): value is StoredAppStateV16 {
  return value.schemaVersion === 16
    && isStoredAppStateV15({ ...value, schemaVersion: 15, records: [], activeSession: null })
    && isSessionRecordArrayForSchema(value.records, true)
    && (value.activeSession === null || isActiveSession(value.activeSession, true));
}

function isCurrentProgramPreferences(value: unknown): value is ProgramPreferences {
  if (!isRecord(value)) return false;
  const routineStartedAt = value.routineStartedAt;
  const routineChangeDeferred = value.routineChangeDeferred;
  return isProgramPreferences(value)
    && typeof routineStartedAt === "string"
    && !Number.isNaN(new Date(routineStartedAt).getTime())
    && typeof routineChangeDeferred === "boolean";
}

function isAppSettings(value: unknown): value is AppSettings {
  return isRecord(value)
    && (value.weightUnit === "kg" || value.weightUnit === "lb")
    && Number.isInteger(value.defaultRestSeconds)
    && (value.defaultRestSeconds as number) >= 15
    && (value.defaultRestSeconds as number) <= 600;
}

function isLegacyAppSettings(value: unknown): value is LegacyAppSettings {
  if (!isAppSettings(value)) return false;
  const effortMetric = (value as unknown as Record<string, unknown>).effortMetric;
  return effortMetric === "rir" || effortMetric === "rpe";
}

function isCoachingDecision(value: unknown): value is CoachingDecision {
  return isRecord(value)
    && typeof value.recommendationId === "string"
    && typeof value.decidedAt === "string"
    && (value.outcome === "accepted" || value.outcome === "modified" || value.outcome === "rejected")
    && isFiniteNumber(value.selectedWeight)
    && value.selectedWeight >= 0;
}

function normalizeRecords(records: SessionRecord[]): SessionRecord[] {
  return records.map(({ plan, ...record }) => normalizeBackfillRecordMetadata({
    ...record, ...(isPlanWorkout(plan) && { plan }),
    exerciseLogFormat: record.exerciseLogFormat ?? "legacy-set-v1",
    notes: record.notes ?? "", exercises: normalizeSupersetPairs(record.exercises.map(normalizeExercise)),
  }));
}

function normalizeActiveSession(session: ActiveSession | null): ActiveSession | null {
  if (!session) return null;
  const exerciseLogFormat = session.exerciseLogFormat ?? "legacy-set-v1";
  const exercises = session.exercises.map((exercise) => exerciseLogFormat === "exercise-summary-v1"
    ? normalizeExercise(exercise)
    : normalizeLegacyExercisePrescription(normalizeExercise(exercise)));
  const { plan, ...lifting } = session;
  return { ...lifting, ...(isPlanWorkout(plan) && { plan }), exerciseLogFormat, notes: typeof session.notes === "string" ? session.notes : "", exercises: normalizeSupersetPairs(exercises) };
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function isPlanStage(value: unknown): boolean {
  return isPositiveInteger(value) && value <= SATURDAY_STAGES.length;
}

function isPlanDate(value: unknown): boolean {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isPlanTimestamp(value: unknown): boolean {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

function isPlanWorkout(value: unknown): value is PlanWorkout {
  return isRecord(value) && typeof value.enrollmentId === "string" && isPositiveInteger(value.week)
    && LIFT_SLOTS.some((slot) => slot.id === value.slot) && Array.isArray(value.items)
    && value.items.every((item) => {
      if (!isRecord(item) || !isRecord(item.target) || typeof item.id !== "string" || typeof item.name !== "string"
        || !(item.optional === undefined || item.optional === true) || !(item.cue === undefined || typeof item.cue === "string") || !(item.placement === "before" || item.placement === "after")
        || !isPositiveInteger(item.sets) || !Array.isArray(item.checks) || item.checks.length !== item.sets
        || !item.checks.every((checked) => typeof checked === "boolean")) return false;
      const target = item.target;
      if (target.kind === "carry") return isPositiveInteger(target.metres);
      return (target.perSide === undefined || target.perSide === true)
        && (target.kind === "reps" && isPositiveInteger(target.count) || target.kind === "hold" && isPositiveInteger(target.seconds)
          && (target.minimumSeconds === undefined || isPositiveInteger(target.minimumSeconds) && target.minimumSeconds <= target.seconds));
    });
}

function isEnrollment(value: unknown): value is PlanEnrollment {
  return isRecord(value) && typeof value.id === "string" && isPlanTimestamp(value.startedAt) && isPlanDate(value.startMonday)
    && (value.endedAt === undefined && value.endedWeek === undefined || isPlanTimestamp(value.endedAt) && isPositiveInteger(value.endedWeek))
    && (value.runningStart === undefined || isPlanDate(value.runningStart))
    && (value.runningFinished === undefined || value.runningFinished === true && isPlanDate(value.runningStart))
    && isPlanStage(value.stage) && isPositiveInteger(value.attempt)
    && Array.isArray(value.workoutIds) && value.workoutIds.length === LIFT_SLOTS.length
    && value.workoutIds.every((id) => typeof id === "string" && id.length > 0) && new Set(value.workoutIds).size === LIFT_SLOTS.length;
}

type LegacyPlanRun = Omit<PlanRun, "completed"> & { completed?: boolean };

function isPlanRun(value: unknown): value is LegacyPlanRun {
  return isRecord(value) && typeof value.id === "string" && typeof value.enrollmentId === "string"
    && (value.slot === "saturday-primary" || value.slot === "wednesday-optional")
    && isPositiveInteger(value.week) && isPlanDate(value.date) && isPlanStage(value.stage) && isPositiveInteger(value.attempt)
    && (value.runningStart === undefined || value.slot === "saturday-primary" && isPlanDate(value.runningStart))
    && (value.completed === undefined || typeof value.completed === "boolean");
}

function normalizeHybridPlan(value: unknown): HybridPlanState | undefined {
  if (!isRecord(value)) return undefined;
  const enrollments = Array.isArray(value.enrollments) ? value.enrollments.filter(isEnrollment) : [];
  const runs = Array.isArray(value.runs)
    ? value.runs.filter(isPlanRun).map(({ completed = true, ...run }) => runWithCompletion(run, completed))
    : [];
  return { enrollments, runs };
}

function runWithCompletion(run: Omit<PlanRun, "completed">, completed: boolean): PlanRun {
  const { seconds, metres, notes, ...identity } = run;
  return {
    ...identity, completed,
    ...(isPositiveInteger(seconds) && { seconds }),
    ...(isPositiveInteger(metres) && { metres }),
    ...(typeof notes === "string" && { notes }),
  };
}

function normalizeWorkouts(workouts: Workout[]): Workout[] {
  return workouts.map((workout) => ({
    ...workout,
    exercises: normalizeSupersetPairs(workout.exercises.map((exercise) => {
      // Old releases flattened the built-in 3 × 3–5 prescription to six triples.
      const legacyStrengthDeadlift = exercise.id === CONVENTIONAL_DEADLIFT_ID && exercise.programmedWorkingSets
        && exercise.workingSetCount === 6 && exercise.repRange[0] === 3 && exercise.repRange[1] === 3
        && exercise.restSeconds === 180 && exercise.restSecondsMax === 240
        && exercise.rirRange?.[0] === 2 && exercise.rirRange[1] === 2;
      const prescription = normalizeExercise(exercise);
      return normalizeExercisePrescription(legacyStrengthDeadlift
        ? { ...prescription, targetSets: 3, repRange: [3, 5] }
        : prescription);
    })),
  }));
}

function recoverPreviousRoutine(workouts: Workout[], records: SessionRecord[]): PreviousRoutine | null {
  const refreshSuffix = " · Refreshed isolation selection";
  if (!workouts.every((workout) => workout.focus.endsWith(refreshSuffix))) return null;
  const eligibleRecords = records
    .filter((record) => !record.deload && record.sourceWorkoutId)
    .sort((a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime());
  const matchedRecords: SessionRecord[] = [];
  const recoveredWorkouts: Workout[] = [];

  for (const workout of workouts) {
    const record = eligibleRecords.find((item) => item.sourceWorkoutId === workout.id);
    if (!record) return null;
    matchedRecords.push(record);
    recoveredWorkouts.push({
      ...workout,
      title: record.workoutTitle,
      focus: workout.focus.slice(0, -refreshSuffix.length),
      exercises: record.exercises.map((exercise) => ({
        ...normalizeExercisePrescription(normalizeExercise(exercise)),
        sets: exercise.sets.map((set) => ({ weight: set.weight, reps: set.reps, completed: false })),
      })),
    });
  }

  const exerciseListsChanged = recoveredWorkouts.some((workout, index) => workout.exercises.map((exercise) => exercise.id).join("|") !== workouts[index].exercises.map((exercise) => exercise.id).join("|"));
  if (!exerciseListsChanged) return null;
  const oldestRecord = matchedRecords.reduce((oldest, record) => new Date(record.completedAt) < new Date(oldest.completedAt) ? record : oldest);
  return {
    workouts: recoveredWorkouts,
    routineStartedAt: oldestRecord.completedAt,
    routineChangeDeferred: true,
  };
}

function normalizeExercise(exercise: Exercise): Exercise {
  return { ...exercise, name: canonicalExerciseName(exercise), sets: exercise.sets.map((set) => ({ weight: set.weight, reps: set.reps, completed: set.completed })) };
}

const EQUIPMENT: Equipment[] = ["barbell", "dumbbell", "cable", "machine", "smith-machine", "bodyweight", "resistance-band", "kettlebell"];
const GOALS: TrainingStyle[] = ["strength", "hypertrophy", "general-fitness", "muscular-endurance"];
const EXPERIENCE: ExperienceLevel[] = ["beginner", "intermediate", "advanced"];

function isCoachingProfile(value: unknown): value is CoachingProfile {
  return isRecord(value)
    && GOALS.includes(value.goal as TrainingStyle)
    && EXPERIENCE.includes(value.experience as ExperienceLevel)
    && Number.isInteger(value.sessionMinutes)
    && (value.sessionMinutes as number) >= 20
    && (value.sessionMinutes as number) <= 180
    && Array.isArray(value.availableEquipment)
    && value.availableEquipment.every((item) => EQUIPMENT.includes(item))
    && Array.isArray(value.preferredExerciseIds)
    && value.preferredExerciseIds.every((item) => typeof item === "string")
    && Array.isArray(value.excludedExerciseIds)
    && value.excludedExerciseIds.every((item) => typeof item === "string")
    && (value.coachingStyle === undefined || value.coachingStyle === "balanced" || value.coachingStyle === "classic-physique");
}

function isWorkout(value: unknown): value is Workout {
  return isRecord(value)
    && typeof value.id === "string"
    && typeof value.title === "string"
    && typeof value.focus === "string"
    && Array.isArray(value.exercises)
    && value.exercises.every((exercise) => isExercise(exercise));
}

function isExercise(value: unknown, allowUntrackedReps = false): value is Exercise {
  return isRecord(value)
    && typeof value.id === "string"
    && typeof value.name === "string"
    && isFiniteNumber(value.targetSets)
    && Array.isArray(value.repRange)
    && value.repRange.length === 2
    && value.repRange.every(isFiniteNumber)
    && isFiniteNumber(value.lastWeight)
    && isFiniteNumber(value.lastReps)
    && (value.selectionReason === undefined || typeof value.selectionReason === "string")
    && (value.loadingType === undefined || value.loadingType === "pin-loaded" || value.loadingType === "plate-loaded")
    && (value.loadIncrement === undefined || (isFiniteNumber(value.loadIncrement) && value.loadIncrement > 0))
    && (value.restSeconds === undefined || (Number.isInteger(value.restSeconds) && (value.restSeconds as number) >= 15 && (value.restSeconds as number) <= 600))
    && (value.restSecondsMax === undefined || (Number.isInteger(value.restSecondsMax) && (value.restSecondsMax as number) >= 15 && (value.restSecondsMax as number) <= 600))
    && (value.rirRange === undefined || (Array.isArray(value.rirRange) && value.rirRange.length === 2 && value.rirRange.every((item) => isFiniteNumber(item) && item >= 0 && item <= 10)))
    && (value.programmedWorkingSets === undefined || typeof value.programmedWorkingSets === "boolean")
    && (value.workingSetCount === undefined || (Number.isInteger(value.workingSetCount) && (value.workingSetCount as number) >= 1 && (value.workingSetCount as number) <= (allowUntrackedReps ? 20 : 6)))
    && (value.supersetId === undefined || typeof value.supersetId === "string")
    && (value.deadliftCalculator === undefined || (allowUntrackedReps && value.id === CONVENTIONAL_DEADLIFT_ID && isDeadliftCalculatorInput(value.deadliftCalculator)))
    && (value.deadliftPlanLogged === undefined || (allowUntrackedReps && value.id === CONVENTIONAL_DEADLIFT_ID && value.deadliftPlanLogged === true))
    && Array.isArray(value.sets)
    && value.sets.every((set) => isRecord(set)
      && isFiniteNumber(set.weight)
      && (isFiniteNumber(set.reps) || (allowUntrackedReps && set.reps === null))
      && typeof set.completed === "boolean"
    );
}

function isActiveSession(value: unknown, allowSummary = false): value is ActiveSession {
  return isRecord(value)
    && typeof value.id === "string"
    && typeof value.workoutId === "string"
    && typeof value.workoutTitle === "string"
    && typeof value.focus === "string"
    && typeof value.startedAt === "string"
    && (value.deload === undefined || typeof value.deload === "boolean")
    && (value.readiness === undefined || isReadiness(value.readiness))
    && (value.estimatedDurationMinutes === undefined || isDurationRange(value.estimatedDurationMinutes))
    && (value.strengthPriority === undefined || typeof value.strengthPriority === "string")
    && isValidLogFormat(value.exerciseLogFormat, allowSummary)
    && Array.isArray(value.exercises)
    && value.exercises.every((exercise) => isExercise(exercise, value.exerciseLogFormat === "exercise-summary-v1"));
}

function isValidLogFormat(value: unknown, allowSummary: boolean): value is ExerciseLogFormat | undefined {
  return value === undefined || value === "legacy-set-v1" || (allowSummary && value === "exercise-summary-v1");
}

function isRecordVolume(record: Record<string, unknown>): boolean {
  if (record.exerciseLogFormat !== "exercise-summary-v1") return isFiniteNumber(record.volume);
  const hasUntrackedCompletedReps = (record.exercises as Exercise[]).some((exercise) => exercise.sets.some((set) => set.completed && set.reps === null));
  return hasUntrackedCompletedReps ? record.volume === null : isFiniteNumber(record.volume);
}

function isDurationRange(value: unknown): value is [number, number] {
  return Array.isArray(value) && value.length === 2 && value.every((item) => Number.isInteger(item) && item > 0);
}

function isReadiness(value: unknown): boolean {
  return isRecord(value)
    && isScaleValue(value.energy)
    && isScaleValue(value.sleep)
    && isScaleValue(value.soreness)
    && Number.isInteger(value.score)
    && (value.score as number) >= 0
    && (value.score as number) <= 100
    && (value.level === "ready" || value.level === "moderate" || value.level === "low");
}

function isScaleValue(value: unknown): boolean {
  return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 5;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}
