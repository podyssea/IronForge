import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import { Alert, KeyboardAvoidingView, LayoutChangeEvent, Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from "react-native";
import { ActiveSession, addWorkoutExercise, applySessionPerformance, applyWarmupLoads, canonicalExerciseName, completeActiveSession, completeExerciseSummary, editWorkoutRoutine, fillManualSplitDays, initialFourDaySplit, isExerciseSummarySessionComplete, isSessionComplete, LoadingType, MANUAL_SPLIT_DAY_COUNT, moveWorkoutExercise, removeWorkoutExercise, reopenExerciseSummary, repeatExerciseSummarySession, replaceWorkoutExercise, resizeActiveExerciseSets, RoutineEdit, SessionRecord, setValidationError, SetLog, startDeloadExerciseSummarySession, startExerciseSummarySession, summaryExerciseSetCount, updateExercisePrescription, updateExerciseSet, updateExerciseSummary, Workout } from "./src/domain/training";
import { ExerciseDefinition } from "./src/domain/exerciseLibrary";
import { deleteSessionRecord, renameSessionExercise } from "./src/domain/sessionJournal";
import { HistoryScreen } from "./src/screens/HistoryScreen";
import { HybridPlanScreen } from "./src/screens/HybridPlanScreen";
import { WorkoutScreen } from "./src/screens/WorkoutScreen";
import { advanceStage, assignPlanWorkout, createEnrollment, creditBackfilledWorkout, planWeek, primaryRunCount, returnToStage, scheduleRunning, SATURDAY_STAGES, setPlanRunCompleted, toggleAccessorySet, type HybridPlanState, type PlanEnrollment } from "./src/domain/hybridPlan";
import { AppState, loadAppState, saveAppState } from "./src/storage/appStorage";
import { AppSettings, DEFAULT_APP_SETTINGS, normalizeProgramPreferences, PreviousRoutine, ProgramPreferences } from "./src/storage/migrations";
import { CoachingDecision, CoachingProfile, DEFAULT_COACHING_PROFILE, fixedTrainingProfile } from "./src/domain/coaching";
import type { TemporaryTrainingPlan } from "./src/domain/temporaryPlan";
import type { RoutineScroll } from "./src/components/RoutineExerciseList";
import { finalizeWorkoutBackfill, insertSessionRecord, SaveBackfillResult, sortSessionRecords, WorkoutBackfillDraft } from "./src/domain/workoutBackfill";

const APP_VIEWS = ["log", "plan", "history"] as const;
type AppView = typeof APP_VIEWS[number];
const EMPTY_HYBRID_PLAN: HybridPlanState = { enrollments: [], runs: [] };

export default function App() {
  const [workouts, setWorkouts] = useState<Workout[]>(initialFourDaySplit);
  const [selected, setSelected] = useState(0);
  const [records, setRecords] = useState<SessionRecord[]>([]);
  const [view, setView] = useState<AppView>("log");
  const [program, setProgram] = useState<ProgramPreferences>(() => normalizeProgramPreferences({ trainingDays: MANUAL_SPLIT_DAY_COUNT, phase: "hypertrophy" }));
  const [activeSession, setActiveSession] = useState<ActiveSession | null>(null);
  const [coachingProfile, setCoachingProfile] = useState<CoachingProfile>(DEFAULT_COACHING_PROFILE);
  const [coachingDecisions, setCoachingDecisions] = useState<CoachingDecision[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [replacementExerciseId, setReplacementExerciseId] = useState<string | null>(null);
  const [addingExercise, setAddingExercise] = useState(false);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [deloadWorkoutIds, setDeloadWorkoutIds] = useState<Set<string>>(() => new Set());
  const [temporaryPlans, setTemporaryPlans] = useState<TemporaryTrainingPlan[]>([]);
  const [previousRoutine, setPreviousRoutine] = useState<PreviousRoutine | null>(null);
  const [hybridPlan, setHybridPlan] = useState(EMPTY_HYBRID_PLAN);
  const [saving, setSaving] = useState(false);
  const saveInProgress = useRef(false);
  const [backfillNavigation, setBackfillNavigation] = useState({ active: false, dirty: false });
  const workoutScroll = useRef<ScrollView>(null);
  const workoutScrollOffset = useRef(0);
  const [workoutScrollEnabled, setWorkoutScrollEnabled] = useState(true);
  const routineScroll: RoutineScroll = {
    offset: () => workoutScrollOffset.current,
    scrollTo: (y) => workoutScroll.current?.scrollTo({ y, animated: false }),
    setEnabled: setWorkoutScrollEnabled,
    measure: (callback) => workoutScroll.current?.getNativeScrollRef()?.measure((_x, _y, _width, height, _pageX, pageY) => callback(pageY, height)),
  };
  const exerciseOffsets = useRef<Record<string, number>>({});
  const pendingFocusedExerciseId = useRef<string | null>(null);
  const recordsRef = useRef<SessionRecord[]>([]);
  const persistenceQueue = useRef<Promise<void>>(Promise.resolve());

  function enqueueAppStateSave(state: AppState): Promise<void> {
    const next = persistenceQueue.current.catch(() => undefined).then(() => saveAppState(state));
    persistenceQueue.current = next;
    return next;
  }

  useEffect(() => {
    loadAppState().then((state) => {
      setWorkouts(fillManualSplitDays(state.workouts));
      setTemporaryPlans(state.temporaryPlans);
      setPreviousRoutine(state.previousRoutine);
      setHybridPlan(state.hybridPlan ?? EMPTY_HYBRID_PLAN);
      const sortedRecords = sortSessionRecords(state.records);
      recordsRef.current = sortedRecords;
      setRecords(sortedRecords);
      setProgram({ ...state.program, trainingDays: MANUAL_SPLIT_DAY_COUNT });
      setActiveSession(state.activeSession);
      setCoachingProfile(fixedTrainingProfile(state.coachingProfile));
      setCoachingDecisions(state.coachingDecisions);
      setSettings({ ...DEFAULT_APP_SETTINGS });
      if (state.activeSession) {
        const workoutIndex = state.workouts.findIndex((item) => item.id === state.activeSession?.workoutId);
        if (workoutIndex >= 0 && workoutIndex < MANUAL_SPLIT_DAY_COUNT) setSelected(workoutIndex);
      }
      setLoaded(true);
    }).catch((error: unknown) => {
      console.warn("GymJournal: unable to load saved data.", error);
      setStorageError("Saved data could not be loaded. Using the default routine.");
      setLoaded(true);
    });
  }, []);

  useEffect(() => {
    if (!loaded) return;
    enqueueAppStateSave(appState())
      .then(() => setStorageError(null))
      .catch((error: unknown) => {
        console.warn("GymJournal: unable to save app data.", error);
        setStorageError("Changes could not be saved. Check available device storage.");
      });
  }, [workouts, records, program, activeSession, coachingProfile, coachingDecisions, settings, temporaryPlans, previousRoutine, hybridPlan, loaded]);

  useEffect(() => { recordsRef.current = records; }, [records]);

  // Keep extra workouts from older splits in storage while showing four editable days.
  const visibleWorkouts = workouts.slice(0, MANUAL_SPLIT_DAY_COUNT);
  const planEnrollment = hybridPlan.enrollments.find((enrollment) => !enrollment.endedAt);
  const sessionTemporaryPlan = activeSession && !workouts.some((workout) => workout.id === activeSession.workoutId)
    ? temporaryPlans.find((plan) => plan.workouts.some((workout) => workout.id === activeSession.workoutId))
    : undefined;
  const selectedWorkoutIndex = selected < visibleWorkouts.length ? selected : 0;
  const workout = visibleWorkouts[selectedWorkoutIndex];
  const displayedWorkout: Workout = activeSession ? { id: activeSession.workoutId, title: activeSession.workoutTitle, focus: activeSession.focus, estimatedDurationMinutes: activeSession.estimatedDurationMinutes, strengthPriority: activeSession.strengthPriority, exercises: activeSession.exercises } : workout;
  const summaryMode = activeSession?.exerciseLogFormat === "exercise-summary-v1";
  const completedSets = displayedWorkout.exercises.reduce((sum, exercise) => sum + exercise.sets.filter((set, index) => set.completed && (summaryMode || !setValidationError(set, exercise, index))).length, 0);
  const totalSets = displayedWorkout.exercises.reduce((sum, exercise) => sum + (summaryMode ? summaryExerciseSetCount(exercise) : exercise.targetSets), 0);
  function updateRoutineWorkouts(update: (current: Workout[]) => Workout[]) {
    if (sessionTemporaryPlan) {
      setTemporaryPlans((current) => current.map((plan) => plan.id === sessionTemporaryPlan.id ? { ...plan, workouts: update(plan.workouts) } : plan));
    } else {
      setWorkouts(update);
    }
  }

  function updateSet(exerciseId: string, setIndex: number, changes: Partial<SetLog>) {
    setActiveSession((current) => current ? {
      ...current,
      exercises: current.exercises.map((exercise) => exercise.id !== exerciseId ? exercise : updateExerciseSet(exercise, setIndex, changes)),
    } : current);
  }

  function setLoadingType(exerciseId: string, loadingType: LoadingType) {
    updateRoutineWorkouts((current) => current.map((item) => ({
      ...item,
      exercises: item.exercises.map((exercise) => exercise.id === exerciseId && !exercise.loadingType ? { ...exercise, loadingType } : exercise),
    })));
    setActiveSession((current) => !current ? current : {
      ...current,
      exercises: current.exercises.map((exercise) => exercise.id === exerciseId && !exercise.loadingType ? { ...exercise, loadingType } : exercise),
    });
  }

  function setThreeByThreeWorkingLoad(exerciseId: string, weight: number) {
    if (activeSession) {
      setActiveSession((current) => !current ? current : {
        ...current,
        exercises: current.exercises.map((exercise) => {
          if (exercise.id !== exerciseId) return exercise;
          return applyWarmupLoads({ ...exercise, lastWeight: weight, lastReps: 3 }, weight);
        }),
      });
      return;
    }
    updateRoutineWorkouts((current) => current.map((item) => item.id !== workout.id ? item : {
      ...item,
      exercises: item.exercises.map((exercise) => exercise.id !== exerciseId ? exercise : applyWarmupLoads({ ...exercise, lastWeight: weight, lastReps: 3 }, weight)),
    }));
  }

  function scrollToExercise(exerciseId: string, animated: boolean) {
    const offset = exerciseOffsets.current[exerciseId];
    if (offset === undefined) return;
    requestAnimationFrame(() => workoutScroll.current?.scrollTo({ y: Math.max(0, offset - 12), animated }));
  }

  function focusExercise(exerciseId: string | null) {
    pendingFocusedExerciseId.current = exerciseId;
    setActiveSession((current) => current ? { ...current, focusedExerciseId: exerciseId ?? undefined } : current);
    if (exerciseId) scrollToExercise(exerciseId, true);
  }

  function registerExerciseLayout(exerciseId: string, event: LayoutChangeEvent) {
    exerciseOffsets.current[exerciseId] = event.nativeEvent.layout.y;
    if (activeSession?.focusedExerciseId === exerciseId || pendingFocusedExerciseId.current === exerciseId) {
      scrollToExercise(exerciseId, false);
      if (pendingFocusedExerciseId.current === exerciseId) pendingFocusedExerciseId.current = null;
    }
  }

  function addExerciseSet(exerciseId: string) {
    if (activeSession) {
      setActiveSession((current) => !current ? current : {
        ...current,
        exercises: current.exercises.map((exercise) => exercise.id === exerciseId ? resizeActiveExerciseSets(exercise, exercise.targetSets + 1) : exercise),
      });
      return;
    }
    updateRoutineWorkouts((current) => current.map((item) => item.id !== workout.id ? item : {
      ...item,
      exercises: item.exercises.map((exercise) => exercise.id === exerciseId ? updateExercisePrescription(exercise, { targetSets: exercise.targetSets + 1 }) : exercise),
    }));
  }

  function removeExerciseSet(exerciseId: string) {
    if (activeSession) {
      setActiveSession((current) => !current ? current : {
        ...current,
        exercises: current.exercises.map((exercise) => exercise.id === exerciseId ? resizeActiveExerciseSets(exercise, exercise.targetSets - 1) : exercise),
      });
      return;
    }
    updateRoutineWorkouts((current) => current.map((item) => item.id !== workout.id ? item : {
      ...item,
      exercises: item.exercises.map((exercise) => exercise.id === exerciseId ? updateExercisePrescription(exercise, { targetSets: exercise.targetSets - 1 }) : exercise),
    }));
  }

  function editRoutine(edit: RoutineEdit) {
    if (activeSession) return;
    updateRoutineWorkouts((current) => editWorkoutRoutine(current, workout.id, edit, records));
  }

  function moveExercise(exerciseId: string, direction: -1 | 1) {
    const targetWorkoutId = activeSession?.workoutId ?? workout.id;
    updateRoutineWorkouts((current) => current.map((item) => item.id === targetWorkoutId ? moveWorkoutExercise(item, exerciseId, direction) : item));
    setActiveSession((current) => current ? { ...current, exercises: moveWorkoutExercise({ id: current.workoutId, title: current.workoutTitle, focus: current.focus, exercises: current.exercises }, exerciseId, direction).exercises } : current);
  }

  function cancelWorkout() {
    Alert.alert("Cancel workout?", "Your changes from this active session will be discarded.", [
      { text: "Keep training", style: "cancel" },
      { text: "Cancel workout", style: "destructive", onPress: () => setActiveSession(null) },
    ]);
  }

  function finishWorkout() {
    if (!activeSession) return;
    if (!completedSets) return Alert.alert(summaryMode ? "Complete an exercise first" : "Log a set first", summaryMode ? "Confirm at least one exercise before finishing this workout." : "Mark your completed sets to finish this workout.");
    const complete = summaryMode ? isExerciseSummarySessionComplete(activeSession) : isSessionComplete(activeSession.exercises);
    if (!complete) {
      return Alert.alert("Finish partial workout?", `${completedSets} of ${totalSets} sets are complete. Only completed sets count toward your latest performance.`, [
        { text: "Keep training", style: "cancel" },
        { text: "Finish anyway", onPress: saveFinishedWorkout },
      ]);
    }
    saveFinishedWorkout();
  }

  function changeExerciseSummary(exerciseId: string, changes: Parameters<typeof updateExerciseSummary>[2]) {
    setActiveSession((current) => current ? updateExerciseSummary(current, exerciseId, changes) : current);
  }

  function finishExerciseSummary(exerciseId: string) {
    setActiveSession((current) => current ? completeExerciseSummary(current, exerciseId) : current);
  }

  function reopenSummary(exerciseId: string) {
    setActiveSession((current) => current ? reopenExerciseSummary(current, exerciseId) : current);
  }

  async function saveFinishedWorkout() {
    if (!activeSession || saveInProgress.current || recordsRef.current.some((record) => record.id === activeSession.id)) return;
    const record = completeActiveSession(activeSession);
    const nextRecords = sortSessionRecords([record, ...recordsRef.current]);
    const nextWorkouts = sessionTemporaryPlan ? workouts : applySessionPerformance(workouts, activeSession);
    const nextTemporaryPlans = sessionTemporaryPlan ? temporaryPlans.map((plan) => plan.id === sessionTemporaryPlan.id
      ? { ...plan, workouts: applySessionPerformance(plan.workouts, activeSession) } : plan) : temporaryPlans;
    const saved = await commitAppChanges({ records: nextRecords, workouts: nextWorkouts, temporaryPlans: nextTemporaryPlans, activeSession: null }, () => {
      recordsRef.current = nextRecords;
      setRecords(nextRecords);
      setWorkouts(nextWorkouts);
      setTemporaryPlans(nextTemporaryPlans);
      setActiveSession(null);
    });
    if (!saved) return;
    Alert.alert("Workout saved", `${completedSets} sets logged`);
    setView("history");
  }

  function openReplacement(exerciseId: string) {
    setAddingExercise(false);
    setReplacementExerciseId((current) => current === exerciseId ? null : exerciseId);
  }

  function openExerciseAddition() {
    setReplacementExerciseId(null);
    setAddingExercise((current) => !current);
  }

  function chooseAddition(definition: ExerciseDefinition) {
    const targetWorkoutId = activeSession?.workoutId ?? workout.id;
    if (activeSession) {
      const temporaryWorkoutId = `active-${activeSession.id}`;
      const activeWorkout: Workout = { id: temporaryWorkoutId, title: activeSession.workoutTitle, focus: activeSession.focus, exercises: activeSession.exercises };
      const updatedActive = addWorkoutExercise([...(sessionTemporaryPlan?.workouts ?? workouts), activeWorkout], temporaryWorkoutId, definition, records).find((item) => item.id === temporaryWorkoutId);
      if (updatedActive) setActiveSession((current) => {
        if (!current) return current;
        const exercises = current.exerciseLogFormat === "exercise-summary-v1"
          ? updatedActive.exercises.map((exercise) => current.exercises.some((item) => item.id === exercise.id) ? exercise : startExerciseSummarySession({ ...updatedActive, exercises: [exercise] }, records).exercises[0])
          : updatedActive.exercises;
        return { ...current, exercises };
      });
    }
    updateRoutineWorkouts((current) => addWorkoutExercise(current, targetWorkoutId, definition, records));
    setAddingExercise(false);
    Alert.alert("Exercise added", `${canonicalExerciseName(definition)} was added to this workout as a separate exercise.`);
  }

  function requestExerciseRemoval(exerciseId: string) {
    const exercise = displayedWorkout.exercises.find((item) => item.id === exerciseId);
    if (displayedWorkout.exercises.length <= 1) return Alert.alert("Exercise required", "A workout must contain at least one exercise.");
    Alert.alert("Remove exercise?", `${exercise?.name ?? "This exercise"} will be removed from this workout.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: () => {
        const targetWorkoutId = activeSession?.workoutId ?? workout.id;
        updateRoutineWorkouts((current) => removeWorkoutExercise(current, targetWorkoutId, exerciseId));
        setActiveSession((current) => {
          if (!current || current.exercises.length <= 1) return current;
          const exercises = current.exercises.filter((item) => item.id !== exerciseId);
          return { ...current, focusedExerciseId: current.focusedExerciseId === exerciseId ? exercises[0]?.id : current.focusedExerciseId, exercises };
        });
      } },
    ]);
  }

  function applyReplacement(replacement: ExerciseDefinition) {
    if (!replacementExerciseId) return;
    if (activeSession) {
      const temporaryWorkoutId = `active-${activeSession.id}`;
      const activeWorkout: Workout = { id: temporaryWorkoutId, title: activeSession.workoutTitle, focus: activeSession.focus, exercises: activeSession.exercises };
      const replacedActiveWorkout = replaceWorkoutExercise([...(sessionTemporaryPlan?.workouts ?? workouts), activeWorkout], temporaryWorkoutId, replacementExerciseId, replacement, records).find((item) => item.id === temporaryWorkoutId);
      if (replacedActiveWorkout) {
        setActiveSession((current) => !current ? current : {
          ...current,
          focusedExerciseId: current.focusedExerciseId === replacementExerciseId ? replacement.id : current.focusedExerciseId,
          exercises: current.exerciseLogFormat === "exercise-summary-v1"
            ? replacedActiveWorkout.exercises.map((exercise) => exercise.id === replacement.id ? startExerciseSummarySession({ ...replacedActiveWorkout, exercises: [exercise] }, records).exercises[0] : exercise)
            : replacedActiveWorkout.exercises,
        });
      }
      updateRoutineWorkouts((current) => replaceWorkoutExercise(current, activeSession.workoutId, replacementExerciseId, replacement, records));
    } else {
      updateRoutineWorkouts((current) => replaceWorkoutExercise(current, workout.id, replacementExerciseId, replacement, records));
    }
    setReplacementExerciseId(null);
    setAddingExercise(false);
  }

  function chooseReplacement(replacement: ExerciseDefinition) {
    if (!replacementExerciseId) return;
    const replaced = displayedWorkout.exercises.find((exercise) => exercise.id === replacementExerciseId);
    if (replaced?.sets.some((set) => set.completed)) {
      Alert.alert("Replace logged exercise?", `Completed sets for ${replaced.name} will be cleared when it is replaced with ${replacement.name}.`, [
        { text: "Keep exercise", style: "cancel" },
        { text: "Replace", style: "destructive", onPress: () => applyReplacement(replacement) },
      ]);
      return;
    }
    applyReplacement(replacement);
  }

  function updateRecordNotes(recordId: string, notes: string) {
    setRecords((current) => current.map((record) => record.id === recordId ? { ...record, notes } : record));
  }

  function updateRecordExerciseName(recordId: string, exerciseId: string, name: string) {
    setRecords((current) => renameSessionExercise(current, recordId, exerciseId, canonicalExerciseName({ id: exerciseId, name })));
  }

  function beginWorkout() {
    if (activeSession || saveInProgress.current || !workout.exercises.length) return;
    const now = new Date();
    const deload = deloadWorkoutIds.has(workout.id);
    const session = deload ? startDeloadExerciseSummarySession(workout, records, now) : startExerciseSummarySession(workout, records, now);
    setActiveSession({ ...session, plan: assignPlanWorkout(planEnrollment, workout.id, now) });
    if (deload) setDeloadWorkoutIds((current) => {
      const next = new Set(current);
      next.delete(workout.id);
      return next;
    });
  }

  function toggleDeload() {
    setDeloadWorkoutIds((current) => {
      const next = new Set(current);
      if (next.has(workout.id)) next.delete(workout.id);
      else next.add(workout.id);
      return next;
    });
  }

  function repeatWorkout(record: SessionRecord, deload = false) {
    if (activeSession) {
      setView("log");
      return Alert.alert("Workout in progress", "Finish or cancel your active workout before repeating a saved session.");
    }
    const now = new Date();
    const repeated = repeatExerciseSummarySession(record, records, now, workouts, deload);
    const workoutIndex = visibleWorkouts.findIndex((item) => item.id === repeated.workoutId);
    if (workoutIndex >= 0) setSelected(workoutIndex);
    setActiveSession({ ...repeated, plan: assignPlanWorkout(planEnrollment, repeated.workoutId, now) });
    setReplacementExerciseId(null);
    setAddingExercise(false);
    setView("log");
    Alert.alert(deload ? "Deload ready" : "Workout ready", `${record.workoutTitle.split(" · ").pop()} has been rebuilt using the latest normal working weight recorded for each exercise${deload ? ", reduced to 75%" : ""}.`);
  }

  async function saveBackfill(draft: WorkoutBackfillDraft): Promise<SaveBackfillResult> {
    if (activeSession) return { ok: false, error: { code: "ACTIVE_SESSION_CONFLICT", message: "Finish your active workout before saving a missed one." } };
    const finalized = finalizeWorkoutBackfill(draft);
    if (!finalized.ok) return finalized;
    const inserted = insertSessionRecord(recordsRef.current, creditBackfilledWorkout(planEnrollment, finalized.value));
    if (!inserted.ok) return inserted;
    const saved = await commitAppChanges({ records: inserted.value }, () => {
      recordsRef.current = inserted.value;
      setRecords(inserted.value);
    });
    if (!saved) {
      return { ok: false, error: { code: "STORAGE_WRITE_FAILED", message: "The missed workout could not be saved. Check device storage and try again." } };
    }
    return { ok: true, value: { recordId: finalized.value.id } };
  }

  function appState(): AppState {
    return { workouts, records, program, activeSession, coachingProfile, coachingDecisions, settings, temporaryPlans, previousRoutine, hybridPlan };
  }

  async function commitAppChanges(changes: Partial<AppState>, apply: () => void): Promise<boolean> {
    if (saveInProgress.current) return false;
    saveInProgress.current = true;
    setSaving(true);
    try {
      await enqueueAppStateSave({ ...appState(), ...changes });
      apply();
      setStorageError(null);
      return true;
    } catch {
      setStorageError("Changes could not be saved. Check available device storage and try again.");
      return false;
    } finally {
      saveInProgress.current = false;
      setSaving(false);
    }
  }

  function savePlan(next: HybridPlanState) {
    return commitAppChanges({ hybridPlan: next }, () => setHybridPlan(next));
  }

  function saveEnrollment(next: PlanEnrollment) {
    return savePlan({ ...hybridPlan, enrollments: hybridPlan.enrollments.map((entry) => entry.id === next.id ? next : entry) });
  }

  async function activatePlan(workoutIds: string[]) {
    if (planEnrollment || !workoutIds.every((id) => visibleWorkouts.some((workoutDay) => workoutDay.id === id))) return false;
    const enrollment = createEnrollment(workoutIds, new Date());
    if (!enrollment) return false;
    return savePlan({ ...hybridPlan, enrollments: [...hybridPlan.enrollments, enrollment] });
  }

  async function remapPlan(workoutIds: string[]) {
    if (!planEnrollment || !workoutIds.every((id) => visibleWorkouts.some((workoutDay) => workoutDay.id === id))) return false;
    if (!createEnrollment(workoutIds, new Date())) return false;
    return saveEnrollment({ ...planEnrollment, workoutIds });
  }

  function openPlanWorkout(workoutId: string) {
    if (saveInProgress.current) return;
    if (activeSession && activeSession.workoutId !== workoutId) {
      Alert.alert("Workout in progress", "Finish or cancel your active workout before starting another.", [
        { text: "Stay here", style: "cancel" }, { text: "Resume workout", onPress: () => selectView("log") },
      ]);
      return;
    }
    const index = visibleWorkouts.findIndex((entry) => entry.id === workoutId);
    if (index >= 0) setSelected(index);
    selectView("log");
  }

  function togglePlanSet(id: string, index: number) {
    if (saveInProgress.current) return;
    setActiveSession((current) => current?.plan ? { ...current, plan: toggleAccessorySet(current.plan, id, index) } : current);
  }

  async function saveRunCompletion(week: number, completed: boolean) {
    if (!planEnrollment || saveInProgress.current) return false;
    const now = new Date();
    const runs = setPlanRunCompleted(planEnrollment, hybridPlan.runs, week, completed, now);
    if (!runs) return false;
    return runs === hybridPlan.runs || savePlan({ ...hybridPlan, runs });
  }

  function advancePlanStage() {
    if (!planEnrollment) return;
    const next = advanceStage(planEnrollment, hybridPlan.runs);
    if (next) void saveEnrollment(next);
  }

  function returnToPlanStage(stage: number) {
    if (!planEnrollment) return;
    const next = returnToStage(planEnrollment, stage);
    if (next) void saveEnrollment(next);
  }

  async function saveRunningStart(date: string | undefined) {
    if (!planEnrollment) return false;
    const next = scheduleRunning(planEnrollment, date, new Date());
    return next ? saveEnrollment(next) : false;
  }

  function finishRunning() {
    if (!planEnrollment?.runningStart || planEnrollment.runningFinished
      || planEnrollment.stage !== SATURDAY_STAGES.length || primaryRunCount(planEnrollment, hybridPlan.runs) < 2) return;
    void saveEnrollment({ ...planEnrollment, runningFinished: true });
  }

  function endPlan() {
    if (!planEnrollment) return;
    Alert.alert("End this lifting plan?", "You can review your logged activity in Past plans.", [
      { text: "Keep plan", style: "cancel" },
      { text: "End plan", style: "destructive", onPress: () => {
        const now = new Date();
        void saveEnrollment({ ...planEnrollment, endedAt: now.toISOString(), endedWeek: planWeek(planEnrollment, now) });
      } },
    ]);
  }

  function selectView(nextView: AppView) {
    if (saveInProgress.current) return;
    const change = () => {
      setBackfillNavigation({ active: false, dirty: false });
      setReplacementExerciseId(null);
      setAddingExercise(false);
      setView(nextView);
      workoutScrollOffset.current = 0;
      workoutScroll.current?.scrollTo({ y: 0, animated: false });
    };
    if (nextView !== "history" && backfillNavigation.active && backfillNavigation.dirty) {
      Alert.alert("Discard this missed workout?", "Your set changes and notes will be lost.", [{ text: "Keep editing", style: "cancel" }, { text: "Discard", style: "destructive", onPress: change }]);
      return;
    }
    change();
  }

  if (!loaded) return <SafeAreaView style={styles.safe}><StatusBar style="light" /><View accessibilityRole="progressbar" style={styles.loading}><Text style={styles.loadingTitle}>GYMJOURNAL</Text><Text style={styles.loadingText}>Loading your workouts…</Text></View></SafeAreaView>;

  return <SafeAreaView style={styles.safe}><StatusBar style="light" />
    <KeyboardAvoidingView style={styles.keyboard} behavior={Platform.OS === "ios" ? "padding" : "height"}>
    {saving && <Text accessibilityRole="progressbar" style={styles.saveStatus}>Saving…</Text>}
    <ScrollView ref={workoutScroll} scrollEnabled={workoutScrollEnabled && !saving} pointerEvents={saving ? "none" : "auto"}
      accessibilityElementsHidden={saving && view !== "plan"} importantForAccessibility={saving && view !== "plan" ? "no-hide-descendants" : "auto"}
      onScroll={view === "log" && !activeSession ? (event) => { workoutScrollOffset.current = event.nativeEvent.contentOffset.y; } : undefined}
      scrollEventThrottle={16} contentContainerStyle={styles.page} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
      {storageError && <View style={styles.storageError}><Text style={styles.storageErrorText}>{storageError}</Text></View>}
      <View style={styles.viewTabs}>{APP_VIEWS.map((item) => <Pressable key={item} accessibilityRole="tab" accessibilityState={{ selected: view === item }} onPress={() => selectView(item)} style={[styles.viewTab, view === item && styles.viewTabActive]}><Text style={[styles.viewTabText, view === item && styles.viewTabTextActive]}>{item.toUpperCase()}</Text></Pressable>)}</View>
      {view === "plan" ? <HybridPlanScreen plan={hybridPlan} workouts={visibleWorkouts} records={records} onActivate={activatePlan} onRemap={remapPlan} onOpenWorkout={openPlanWorkout} saving={saving} onRunCompletion={saveRunCompletion} onScheduleRunning={saveRunningStart} onFinishRunning={finishRunning} onAdvance={advancePlanStage} onReturnToStage={returnToPlanStage} onEnd={endPlan} /> : view === "history" ? <HistoryScreen records={records} workouts={visibleWorkouts} activeSessionExists={Boolean(activeSession)} storageError={storageError} onSaveBackfill={saveBackfill} onBackfillStateChange={setBackfillNavigation} onRequestScrollTop={() => workoutScroll.current?.scrollTo({ y: 0, animated: false })} onReturnToActiveWorkout={() => selectView("log")} weightUnit={settings.weightUnit} onRepeat={repeatWorkout} onUpdateNotes={updateRecordNotes} onUpdateExerciseName={updateRecordExerciseName} onDelete={(recordId) => setRecords((current) => deleteSessionRecord(current, recordId))} /> : <WorkoutScreen workouts={visibleWorkouts} selectedWorkoutIndex={activeSession ? visibleWorkouts.findIndex((day) => day.id === activeSession.workoutId) : selectedWorkoutIndex} displayedWorkout={displayedWorkout} activeSession={activeSession} deloadEnabled={deloadWorkoutIds.has(workout.id)} onDeloadToggle={toggleDeload} onSelect={setSelected} onBegin={beginWorkout} onEditRoutine={editRoutine} setupScroll={routineScroll} onSetChange={updateSet} onFinish={finishWorkout} onAccessoryToggle={togglePlanSet} onCancel={cancelWorkout} onReplaceExercise={openReplacement} replacementExerciseId={replacementExerciseId} preferredExerciseIds={coachingProfile.preferredExerciseIds} onChooseReplacement={chooseReplacement} onCancelReplacement={() => setReplacementExerciseId(null)} onRemoveExercise={requestExerciseRemoval} onAddExercise={openExerciseAddition} addingExercise={addingExercise} onChooseAddition={chooseAddition} onCancelAddition={() => setAddingExercise(false)} onLoadingType={setLoadingType} onAddSet={addExerciseSet} onRemoveSet={removeExerciseSet} onMoveExercise={moveExercise} onNotesChange={(notes) => setActiveSession((current) => current ? { ...current, notes } : current)} weightUnit={settings.weightUnit} defaultRestSeconds={settings.defaultRestSeconds} onFocusedExerciseChange={focusExercise} onExerciseLayout={registerExerciseLayout} onWorkingLoadChange={setThreeByThreeWorkingLoad} onSummaryChange={changeExerciseSummary} onSummaryComplete={finishExerciseSummary} onSummaryReopen={reopenSummary} />}
    </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#101311" }, keyboard: { flex: 1 }, page: { padding: 20, paddingBottom: 42 },
  loading: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }, loadingTitle: { color: "#d8ff38", fontSize: 18, fontWeight: "900", letterSpacing: 1.2 }, loadingText: { color: "#aab3a7", fontSize: 12, marginTop: 8 },
  saveStatus: { color: "#d8ff38", fontSize: 14, fontWeight: "700", paddingHorizontal: 20, paddingTop: 6 },
  storageError: { backgroundColor: "#3b211d", borderColor: "#d36b5b", borderWidth: 1, borderRadius: 7, padding: 11, marginTop: 10 }, storageErrorText: { color: "#ffd6cf", fontSize: 11, lineHeight: 16, fontWeight: "700" },
  viewTabs: { flexDirection: "row", backgroundColor: "#1a1f1a", borderRadius: 8, padding: 4, marginTop: 22, gap: 4 }, viewTab: { flex: 1, alignItems: "center", justifyContent: "center", minHeight: 44, paddingVertical: 10, borderRadius: 5 }, viewTabActive: { backgroundColor: "#d8ff38" }, viewTabText: { color: "#848c82", fontSize: 9, fontWeight: "900", letterSpacing: .5 }, viewTabTextActive: { color: "#15190f" },
});
