import { useEffect, useState } from "react";
import { AppState, Pressable, StyleSheet, Text, View } from "react-native";
import {
  LIFT_SLOTS, SATURDAY_STAGES, completedPlanLiftSlots, planWeek, primaryRunCount, wednesdayPrescription,
  type HybridPlanState, type PlanEnrollment, type PlanRun, type RunSlot,
} from "../domain/hybridPlan";
import type { SessionRecord, Workout } from "../domain/training";

type Props = {
  plan: HybridPlanState;
  workouts: Workout[];
  records: SessionRecord[];
  onActivate: (workoutIds: string[]) => Promise<boolean>;
  onRemap: (workoutIds: string[]) => Promise<boolean>;
  onOpenWorkout: (workoutId: string) => void;
  saving: boolean;
  onRunCompletion: (slot: RunSlot, week: number, completed: boolean) => Promise<boolean>;
  onEnd: (finished: boolean) => void;
  onAdvance: () => void;
  onReturnToStage: (stage: number) => void;
};

function workoutTitle(workout: Workout): string {
  return workout.title.split(" · ").at(-1) ?? workout.title;
}

export function HybridPlanScreen(props: Props) {
  const { plan, records, workouts } = props;
  const [now, setNow] = useState(() => new Date());
  const [archiveId, setArchiveId] = useState<string>();
  const [showArchive, setShowArchive] = useState(false);
  const [selectedWeek, setSelectedWeek] = useState<number>();
  const [returning, setReturning] = useState(false);
  const [remapping, setRemapping] = useState(false);

  useEffect(() => {
    const refresh = () => setNow(new Date());
    const timer = setInterval(refresh, 30_000);
    const subscription = AppState.addEventListener("change", (status) => { if (status === "active") refresh(); });
    return () => { clearInterval(timer); subscription.remove(); };
  }, []);

  const active = plan.enrollments.find((entry) => !entry.endedAt);
  const archived = plan.enrollments.filter((entry) => entry.endedAt).reverse();
  const enrollment = archiveId ? archived.find((entry) => entry.id === archiveId) : active;
  const canEdit = Boolean(enrollment && !enrollment.endedAt);
  const lastWeek = enrollment ? enrollment.endedWeek ?? planWeek(enrollment, now) : 1;
  const week = Math.min(selectedWeek ?? lastWeek, lastWeek);
  const current = Boolean(canEdit && week === lastWeek);
  const weekRuns = enrollment ? plan.runs.filter((run) => run.enrollmentId === enrollment.id && run.week === week) : [];
  const weekLifts = enrollment ? completedPlanLiftSlots(enrollment.id, week, records) : new Set();
  const missingWorkout = enrollment?.workoutIds.some((id) => !workouts.some((workout) => workout.id === id));
  const showEnrollmentChooser = () => {
    setArchiveId(undefined);
    setSelectedWeek(undefined);
    setShowArchive(true);
    setReturning(false);
  };

  return (
    <View style={styles.page}>
      <Text accessibilityRole="header" style={styles.title}>Hypertrophy + running</Text>
      {showArchive ? (
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>Past plans</Text>
          {archived.map((entry) => (
            <Action key={entry.id} label={`Plan started ${new Date(entry.startedAt).toLocaleDateString()}`} onPress={() => {
              setArchiveId(entry.id);
              setShowArchive(false);
              setSelectedWeek(undefined);
            }} />
          ))}
          <Action label="Back to plan" onPress={() => setShowArchive(false)} />
        </View>
      ) : !enrollment ? (
        <>
          <Text style={styles.copy}>Start the 16-week plan with your current four-day routine. Review which workout to use on each lifting day.</Text>
          <MappingEditor workouts={workouts} ids={workouts.map((workout) => workout.id)} action="Start plan" onSave={props.onActivate} />
          {archived.length > 0 && <Action label="Past plans" onPress={showEnrollmentChooser} />}
        </>
      ) : (
        <>
          {enrollment.endedAt && <Action label={active ? "Back to active plan" : "Back to plan setup"} onPress={() => { setArchiveId(undefined); setSelectedWeek(undefined); }} />}
          <View style={styles.weekBar}>
            <Action label="‹" accessibilityLabel="Previous week" disabled={week <= 1} onPress={() => setSelectedWeek(week - 1)} />
            <View style={styles.weekTitle}>
              <Text accessibilityRole="header" style={styles.heading}>Week {week}</Text>
              <Text style={styles.copy}>{current ? "Current week" : enrollment.endedAt ? "Past plan" : "Past week"}</Text>
              <Text style={[weekLifts.size === LIFT_SLOTS.length ? styles.done : styles.copy, styles.weekCount]}>
                {weekLifts.size} of {LIFT_SLOTS.length} lifting workouts complete
              </Text>
            </View>
            <Action label="›" accessibilityLabel="Next week" disabled={week >= lastWeek} onPress={() => setSelectedWeek(week + 1 === lastWeek ? undefined : week + 1)} />
          </View>
          {remapping && canEdit && <MappingEditor workouts={workouts} ids={enrollment.workoutIds} action="Save workout mapping" onSave={async (ids) => {
            const saved = await props.onRemap(ids);
            if (saved) setRemapping(false);
            return saved;
          }} onCancel={() => setRemapping(false)} />}
          {missingWorkout && canEdit && !remapping && <Action label="Reassign missing workouts" onPress={() => setRemapping(true)} />}
          {LIFT_SLOTS.slice(0, 2).map((slot, index) => <LiftRow key={slot.id} label={slot.label}
            workout={workouts.find((workout) => workout.id === enrollment.workoutIds[index])}
            complete={weekLifts.has(slot.id)} canOpen={current} onOpen={props.onOpenWorkout} />)}
          <RunCard key={`${enrollment.id}-${week}-wednesday`} slot="wednesday-optional" enrollment={enrollment} current={current}
            run={weekRuns.find((run) => run.slot === "wednesday-optional")} week={week} saving={props.saving} onCompletion={props.onRunCompletion} />
          {LIFT_SLOTS.slice(2).map((slot, index) => <LiftRow key={slot.id} label={slot.label}
            workout={workouts.find((workout) => workout.id === enrollment.workoutIds[index + 2])}
            complete={weekLifts.has(slot.id)} canOpen={current} onOpen={props.onOpenWorkout} />)}
          <RunCard key={`${enrollment.id}-${week}-saturday`} slot="saturday-primary" enrollment={enrollment} current={current}
            run={weekRuns.find((run) => run.slot === "saturday-primary")} week={week} saving={props.saving} onCompletion={props.onRunCompletion} />
          <View style={styles.card}><Text style={styles.heading}>Sunday · Rest</Text>{current && <Text style={styles.copy}>Optional relaxed walk</Text>}</View>
          {current && (
            <View style={styles.card}>
              <Progression enrollment={enrollment} runs={plan.runs} onAdvance={props.onAdvance} onFinish={() => props.onEnd(true)} />
              {enrollment.stage > 1 && <Action label="Return to an earlier stage" expanded={returning} onPress={() => setReturning(!returning)} />}
              {returning && <View style={styles.dropdownOptions}>
                {SATURDAY_STAGES.slice(0, enrollment.stage - 1).map((_, index) => (
                  <Action key={index} label={`Stage ${index + 1}`} onPress={() => { setReturning(false); props.onReturnToStage(index + 1); }} />
                ))}
              </View>}
              <Action label="End plan" onPress={() => props.onEnd(false)} />
            </View>
          )}
          {archived.length > 0 && <Action label="Past plans" onPress={showEnrollmentChooser} />}
        </>
      )}
    </View>
  );
}

function Progression({ enrollment, runs, onAdvance, onFinish }: { enrollment: PlanEnrollment; runs: PlanRun[]; onAdvance: () => void; onFinish: () => void }) {
  const completed = primaryRunCount(enrollment, runs);
  const lastStage = enrollment.stage === SATURDAY_STAGES.length;
  return (
    <>
      <Text accessibilityRole="header" style={styles.heading}>Running stage {enrollment.stage} of {SATURDAY_STAGES.length}</Text>
      <Text style={styles.copy}>{completed < 2 ? `${completed} of 2 Saturday runs logged for this stage.` : "Two Saturday runs logged. Stay here as long as you need."}</Text>
      {completed >= 2 && <>
        <Text style={styles.copy}>Move on when both runs felt comfortable and you had no pain or excessive soreness for 24–48 hours. Increase speed or duration one at a time.</Text>
        {lastStage ? <>
          <Text style={styles.copy}>If 25 minutes feels comfortable, the plan suggests adding up to 5 minutes every 1–2 weeks within the 5 km total cap. If you choose a full 5 km continuous run, warm up and cool down separately.</Text>
          <Action label="Finish programme" onPress={onFinish} primary />
        </> : <Action label="Advance" onPress={onAdvance} primary />}
      </>}
    </>
  );
}

function LiftRow({ label, workout, complete, canOpen, onOpen }: { label: string; workout?: Workout; complete: boolean; canOpen: boolean; onOpen: Props["onOpenWorkout"] }) {
  const status = complete ? "Completed" : !canOpen ? "No workout logged" : workout ? "Planned" : "Workout unavailable";
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.heading}>{label}{workout ? ` · ${workoutTitle(workout)}` : ""}</Text>
      <Text style={complete ? styles.done : styles.copy}>{status}</Text>
      {canOpen && workout && <Action label="Open workout" accessibilityLabel={`Open ${label} workout`} onPress={() => onOpen(workout.id)} />}
    </View>
  );
}

function MappingEditor({ workouts, ids, action, onSave, onCancel }: { workouts: Workout[]; ids: string[]; action: string; onSave: (ids: string[]) => Promise<boolean>; onCancel?: () => void }) {
  const [mapping, setMapping] = useState(() => [...ids]);
  const [editing, setEditing] = useState<number>();
  const valid = mapping.length === LIFT_SLOTS.length && new Set(mapping).size === LIFT_SLOTS.length
    && mapping.every((id) => workouts.some((workout) => workout.id === id));
  return (
    <View style={styles.card}>
      {LIFT_SLOTS.map((slot, index) => {
        const workout = workouts.find((item) => item.id === mapping[index]);
        return <View key={slot.id}>
          <Action label={`${slot.label} · ${workout ? workoutTitle(workout) : "Choose workout"}`} expanded={editing === index}
            onPress={() => setEditing(editing === index ? undefined : index)} />
          {editing === index && <View style={styles.dropdownOptions}>
            {workouts.map((option) => <Action key={option.id} label={workoutTitle(option)} selected={mapping[index] === option.id} onPress={() => {
              const next = [...mapping];
              const other = next.indexOf(option.id);
              if (other >= 0) next[other] = next[index];
              next[index] = option.id;
              setMapping(next);
              setEditing(undefined);
            }} />)}
          </View>}
        </View>;
      })}
      <Action label={action} onPress={() => void onSave(mapping)} primary disabled={!valid} />
      {onCancel && <Action label="Cancel" onPress={onCancel} />}
    </View>
  );
}

function RunCard({ slot, enrollment, current, run, week, saving, onCompletion }: {
  slot: RunSlot; enrollment: PlanEnrollment; current: boolean; run?: PlanRun; week: number;
  saving: boolean; onCompletion: Props["onRunCompletion"];
}) {
  const [saveError, setSaveError] = useState(false);
  const saturday = slot === "saturday-primary";
  const stage = SATURDAY_STAGES[enrollment.stage - 1];
  const wednesday = wednesdayPrescription(enrollment.stage);
  const workout = stage.workout;
  const continuous = "continuousMinutes" in workout;
  const plannedMinutes = 10 + (continuous ? workout.continuousMinutes : (workout.jogSeconds + workout.walkSeconds) * workout.repeats / 60);
  const interval = continuous ? `${workout.continuousMinutes} min continuous easy jog`
    : `${formatInterval(workout.jogSeconds)} jog / ${formatInterval(workout.walkSeconds)} walk × ${workout.repeats}`;
  const checked = run?.completed ?? false;
  const canCheck = current && (saturday || Boolean(wednesday.speed) || checked);
  const nextStage = checked && run?.attempt !== enrollment.attempt;
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.heading}>{saturday ? "Saturday · Primary run" : "Wednesday · Optional"}</Text>
      {current ? <>
        {nextStage && <Text style={styles.copy}>Prescription for next week</Text>}
        <Text style={styles.prescription}>{saturday ? interval : wednesday.workout}</Text>
        {saturday ? <>
          <Text style={styles.copy}>Stage {enrollment.stage} · {plannedMinutes} min total · Jog {stage.speed} km/h</Text>
          <Text style={styles.copy}>5 min warm-up walk at 3.5–4.5 km/h and 5 min cool-down walk. Treadmill incline 0%.{!continuous && " Recovery walks at 4–4.5 km/h."}</Text>
          <Text style={styles.copy}>Keep a conversational effort. Cap the total at 5 km, including walking.</Text>
        </> : wednesday.speed && <>
          <Text style={styles.copy}>Jog {wednesday.speed} km/h. Walk 5 min before and after.</Text>
          <Text style={styles.copy}>Start this optional run once Saturday feels comfortable. Keep it easier and skip it if you’re still sore or it affects your lifting.</Text>
        </>}
        {canCheck && <Pressable accessibilityRole="checkbox" accessibilityLabel={saturday ? "Primary run done" : "Optional run done"}
          accessibilityState={{ checked, disabled: saving }} disabled={saving} style={[styles.runCheck, checked && styles.selected]}
          onPress={async () => {
            setSaveError(false);
            if (!await onCompletion(slot, week, !checked)) setSaveError(true);
          }}>
          <View style={[styles.checkMark, checked && styles.checkMarkDone]}>{checked && <Text style={styles.primaryText}>✓</Text>}</View>
          <Text style={styles.actionText}>Run done</Text>
        </Pressable>}
        {saveError && <Text accessibilityRole="alert" style={styles.notice}>Couldn’t update the check. Try again on the current week.</Text>}
      </> : <Text style={checked ? styles.done : styles.copy}>{checked ? `Completed · Stage ${run?.stage}` : "Not marked done"}</Text>}
    </View>
  );
}

function formatInterval(seconds: number): string {
  return seconds < 60 ? `${seconds} sec` : `${seconds / 60} min`;
}

function Action({ label, onPress, accessibilityLabel, disabled, primary, expanded, selected }: {
  label: string; onPress: () => void; accessibilityLabel?: string; disabled?: boolean; primary?: boolean; expanded?: boolean; selected?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{ disabled, expanded, selected }}
      disabled={disabled} onPress={onPress} style={[styles.action, primary && styles.primary, selected && styles.selected, disabled && styles.disabled]}>
      <Text style={[styles.actionText, primary && styles.primaryText]}>{selected && "✓ "}{label}{expanded !== undefined && (expanded ? "  ⌃" : "  ⌄")}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { marginTop: 22, gap: 12 },
  title: { color: "#f2f4ef", fontSize: 28, fontWeight: "900" },
  heading: { color: "#f2f4ef", fontSize: 17, fontWeight: "800" },
  copy: { color: "#aab3a7", fontSize: 15 },
  prescription: { color: "#f2f4ef", fontSize: 17, fontWeight: "700" },
  card: { backgroundColor: "#191e19", borderRadius: 8, padding: 14, gap: 8 },
  weekBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  weekTitle: { flex: 1, alignItems: "center" },
  weekCount: { textAlign: "center", marginTop: 4 },
  done: { color: "#d8ff38", fontSize: 15, fontWeight: "700" },
  notice: { color: "#ffcd9b", fontSize: 15 },
  action: { minHeight: 44, minWidth: 44, justifyContent: "center", alignItems: "center", borderWidth: 1, borderColor: "#586452", borderRadius: 6, paddingVertical: 8, paddingHorizontal: 12 },
  primary: { backgroundColor: "#d8ff38", borderColor: "#d8ff38" },
  selected: { borderColor: "#d8ff38" },
  disabled: { opacity: 0.45 },
  actionText: { color: "#f2f4ef", fontSize: 15, fontWeight: "700", textAlign: "center" },
  primaryText: { color: "#15190f" },
  dropdownOptions: { gap: 4, paddingLeft: 12, marginVertical: 6 },
  runCheck: { minHeight: 48, paddingVertical: 8, paddingHorizontal: 10, borderWidth: 1, borderColor: "#768171", borderRadius: 6, flexDirection: "row", alignItems: "center", gap: 10 },
  checkMark: { width: 24, height: 24, borderRadius: 4, borderWidth: 1, borderColor: "#aab3a7", alignItems: "center", justifyContent: "center" },
  checkMarkDone: { backgroundColor: "#d8ff38", borderColor: "#d8ff38" },
});
