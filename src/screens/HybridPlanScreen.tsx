import { useEffect, useState } from "react";
import { AppState, Pressable, StyleSheet, Text, View } from "react-native";
import {
  LIFT_SLOTS, SATURDAY_STAGES, completedPlanLiftSlots, firstRunSaturday, planLocalDate, planWeek, primaryRunCount, runningPlanWeek, runningWeek,
  type HybridPlanState, type PlanEnrollment, type PlanRun,
} from "../domain/hybridPlan";
import { NumberPicker } from "../components/NumberPicker";
import type { SessionRecord, Workout } from "../domain/training";

type Props = {
  plan: HybridPlanState;
  workouts: Workout[];
  records: SessionRecord[];
  onActivate: (workoutIds: string[]) => Promise<boolean>;
  onRemap: (workoutIds: string[]) => Promise<boolean>;
  onOpenWorkout: (workoutId: string) => void;
  saving: boolean;
  onRunCompletion: (week: number, completed: boolean) => Promise<boolean>;
  onScheduleRunning: (date: string | undefined) => Promise<boolean>;
  onFinishRunning: () => void;
  onEnd: () => void;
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
  const enrollmentRuns = plan.runs.filter((run) => run.enrollmentId === enrollment?.id && run.completed);
  const weekLifts = enrollment ? completedPlanLiftSlots(enrollment.id, week, records) : new Set();
  const missingWorkout = enrollment?.workoutIds.some((id) => !workouts.some((workout) => workout.id === id));
  const showEnrollmentChooser = () => {
    setArchiveId(undefined);
    setSelectedWeek(undefined);
    setShowArchive(true);
  };

  return (
    <View style={styles.page}>
      <Text accessibilityRole="header" style={styles.title}>Hypertrophy &amp; athleticism</Text>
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
          <Text style={styles.copy}>Link your four-day lifting split. You can choose when to start running separately.</Text>
          <MappingEditor workouts={workouts} ids={workouts.map((workout) => workout.id)} action="Use this lifting split" onSave={props.onActivate} />
          <RunningPreview />
          {archived.length > 0 && <Action label="Past plans" onPress={showEnrollmentChooser} />}
        </>
      ) : (
        <>
          {enrollment.endedAt && <Action label={active ? "Back to active plan" : "Back to plan setup"} onPress={() => { setArchiveId(undefined); setSelectedWeek(undefined); }} />}
          <View style={styles.weekBar}>
            <Action label="‹" accessibilityLabel="Previous week" disabled={week <= 1} onPress={() => setSelectedWeek(week - 1)} />
            <View style={styles.weekTitle}>
              <Text accessibilityRole="header" style={styles.heading}>Lifting week {week}</Text>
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
          <View style={styles.card}><Text style={styles.heading}>Wednesday · Recovery</Text><Text style={styles.copy}>Optional relaxed walk or mobility</Text></View>
          {LIFT_SLOTS.slice(2).map((slot, index) => <LiftRow key={slot.id} label={slot.label}
            workout={workouts.find((workout) => workout.id === enrollment.workoutIds[index + 2])}
            complete={weekLifts.has(slot.id)} canOpen={current} onOpen={props.onOpenWorkout} />)}
          {canEdit && <RunningSection key={enrollment.id} enrollment={enrollment} runs={plan.runs} now={now} {...props} />}
          <View style={styles.card}><Text style={styles.heading}>Sunday · Recovery</Text><Text style={styles.copy}>Rest from structured training</Text></View>
          {!canEdit && enrollmentRuns.length > 0 && <RunHistory runs={enrollmentRuns} />}
          {current && <Action label="End lifting plan" onPress={props.onEnd} />}
          {archived.length > 0 && <Action label="Past plans" onPress={showEnrollmentChooser} />}
        </>
      )}
    </View>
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

function formatPlanDate(value: string) {
  return new Date(value + "T12:00:00Z").toLocaleDateString(undefined, {
    weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  });
}

function RunningDatePicker({ value, onChange, now }: { value: string; onChange: (date: string) => void; now: Date }) {
  const [year, month, day] = value.split("-").map(Number);
  const maxDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  const select = (y: number, m: number, d: number) => onChange(
    [y, m, Math.min(d, maxDay(y, m))].map((part, index) => String(part).padStart(index === 0 ? 4 : 2, "0")).join("-"),
  );
  const options = (length: number, start = 1) => Array.from({ length }, (_, index) => ({
    value: start + index, label: String(start + index),
  }));
  return <View style={styles.dateFields}>
    <NumberPicker label="Running start day" value={day} options={options(maxDay(year, month))} onChange={(d) => select(year, month, d)} />
    <NumberPicker label="Running start month" value={month} options={options(12).map((option) => ({
      ...option, label: new Date(2000, option.value - 1, 1).toLocaleDateString(undefined, { month: "short" }),
    }))} onChange={(m) => select(year, m, day)} />
    <NumberPicker label="Running start year" value={year} options={options(5, now.getFullYear())} onChange={(y) => select(y, month, day)}
      allowCustom customPlaceholder="Year" validateCustom={(y) => Number.isInteger(y) && y >= now.getFullYear() && y <= 9998} />
  </View>;
}

function RunHistory({ runs }: { runs: PlanRun[] }) {
  const [open, setOpen] = useState(false);
  return <View style={styles.card}>
    <Action label="Logged runs" expanded={open} onPress={() => setOpen(!open)} />
    {open && [...runs].sort((a, b) => b.date.localeCompare(a.date)).map((run) => (
      <Text key={run.id} style={styles.copy}>{formatPlanDate(run.date)} · {run.slot === "wednesday-optional" ? "Previous plan optional run" : `Stage ${run.stage}`}</Text>
    ))}
  </View>;
}

function runningPrescription(stage: typeof SATURDAY_STAGES[number]) {
  const workout = stage.workout;
  if ("continuousMinutes" in workout) return {
    text: `${workout.continuousMinutes} min continuous easy jog`, minutes: 10 + workout.continuousMinutes,
  };
  return {
    text: `${formatInterval(workout.jogSeconds)} jog + ${formatInterval(workout.walkSeconds)} walk × ${workout.repeats}`,
    minutes: 10 + (workout.jogSeconds + workout.walkSeconds) * workout.repeats / 60,
  };
}

function RunningPreview() {
  const [open, setOpen] = useState(false);
  return <View style={styles.card}>
    <Action label="View 16-week running progression" expanded={open} onPress={() => setOpen(!open)} />
    {open && SATURDAY_STAGES.map((stage, index) => {
      const { text, minutes } = runningPrescription(stage);
      return <View key={index} style={styles.card}>
        <Text style={styles.heading}>Weeks {index * 2 + 1}–{index * 2 + 2}</Text>
        <Text style={styles.copy}>{text} · {minutes} min total · Jog {stage.speed} km/h</Text>
      </View>;
    })}
  </View>;
}

function RunningSection({ enrollment, runs, now, saving, onScheduleRunning, onRunCompletion, onAdvance, onReturnToStage, onFinishRunning }: {
  enrollment: PlanEnrollment; runs: PlanRun[]; now: Date;
} & Pick<Props, "saving" | "onScheduleRunning" | "onRunCompletion" | "onAdvance" | "onReturnToStage" | "onFinishRunning">) {
  const [date, setDate] = useState<string>();
  const [error, setError] = useState(false);
  const [returning, setReturning] = useState(false);
  const today = planLocalDate(now);
  const start = enrollment.runningStart;
  const firstRun = start && firstRunSaturday(start);
  const previewSaturday = date && firstRunSaturday(date);
  const week = runningWeek(enrollment, now);
  const logged = runs.filter((run) => run.enrollmentId === enrollment.id && run.completed);
  const currentRun = start && logged.find((run) => run.runningStart === start && run.week === week);
  const checked = Boolean(currentRun);
  const loggedInEarlierStage = Boolean(currentRun && currentRun.attempt !== enrollment.attempt);
  const runsBeforeCurrent = currentRun ? runs.filter((run) => run !== currentRun) : runs;
  const prescriptionWeek = runningPlanWeek(enrollment, runsBeforeCurrent);
  const completed = primaryRunCount(enrollment, runs);
  const stage = SATURDAY_STAGES[enrollment.stage - 1];
  const { text: prescription, minutes } = runningPrescription(stage);

  async function saveDate(next: string | undefined) {
    setError(false);
    if (await onScheduleRunning(next)) setDate(undefined);
    else setError(true);
  }

  return <>
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.heading}>Saturday · Running progression</Text>
      {enrollment.runningFinished ? <>
        <Text style={styles.done}>Running programme completed. Your lifting split continues.</Text>
        <Text style={styles.copy}>As tolerated, add up to 5 minutes every 1–2 weeks. Cap the treadmill session at 5 km including walking, and leave room for the cool-down.</Text>
      </> : week === undefined ? <>
        <Text style={styles.copy}>{start && firstRun ? `Running starts ${formatPlanDate(start)}. First planned run ${formatPlanDate(firstRun)}.` : "Running is off. Start the 16-week progression whenever you’re ready."}</Text>
        {date ? <>
          <RunningDatePicker value={date} now={now} onChange={setDate} />
          {date < today ? <Text style={styles.notice}>Choose today or a future date.</Text> : previewSaturday && <Text style={styles.copy}>First planned run {formatPlanDate(previewSaturday)}</Text>}
          <Action label="Save running start date" primary disabled={saving || date < today} onPress={() => void saveDate(date)} />
          <Action label="Cancel" onPress={() => { setDate(undefined); setError(false); }} />
        </> : <>
          <Action label={start ? "Change running start date" : "Choose running start date"} primary onPress={() => setDate(start ?? today)} />
          {start && <Action label="Keep running off for now" disabled={saving} onPress={() => void saveDate(undefined)} />}
        </>}
      </> : <>
        <Text style={styles.heading}>Running week {prescriptionWeek} of 16</Text>
        <Text style={styles.prescription}>{prescription}</Text>
        <Text style={styles.copy}>{minutes} min total · 0% incline · Jog {stage.speed} km/h at a conversational effort</Text>
        <Text style={styles.copy}>Walk at 3.5–4.5 km/h. Walk 5 min before and after the main block. Cap the session at 5 km including walking.</Text>
        {"continuousMinutes" in stage.workout && <Text style={styles.copy}>Keep run–walk intervals if 25 minutes continuous is too much.</Text>}
        {firstRun && today < firstRun && <Text style={styles.copy}>First planned run {formatPlanDate(firstRun)}</Text>}
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked, disabled: saving || loggedInEarlierStage }} disabled={saving || loggedInEarlierStage}
          style={[styles.runCheck, checked && styles.selected]} onPress={async () => {
            setError(!await onRunCompletion(week, !checked));
          }}>
          <View style={[styles.checkMark, checked && styles.checkMarkDone]}>{checked && <Text style={styles.primaryText}>✓</Text>}</View>
          <Text style={styles.actionText}>{loggedInEarlierStage ? "This week’s run is already logged" : "Run done"}</Text>
        </Pressable>
        {loggedInEarlierStage && <Text style={styles.copy}>Use this prescription for your next Saturday run.</Text>}
        <Text style={styles.copy}>Windsurfing can occasionally replace Saturday’s run.</Text>
        <Text style={styles.copy}>Advance once both runs felt comfortable and you recovered within 24–48 hours. Repeat a week as needed.</Text>
        {completed >= 2 && (enrollment.stage === SATURDAY_STAGES.length
          ? <Action label="Finish running programme" onPress={onFinishRunning} primary />
          : <Action label="Advance running progression" onPress={onAdvance} primary />)}
        {enrollment.stage > 1 && <Action label="Return to an earlier stage" expanded={returning} onPress={() => setReturning(!returning)} />}
        {returning && SATURDAY_STAGES.slice(0, enrollment.stage - 1).map((_, index) =>
          <Action key={index} label={`Weeks ${index * 2 + 1}–${index * 2 + 2}`} onPress={() => { setReturning(false); onReturnToStage(index + 1); }} />)}
      </>}
      {error && <Text accessibilityRole="alert" style={styles.notice}>Couldn’t save the running update. Try again.</Text>}
    </View>
    <RunningPreview />
    {logged.length > 0 && <RunHistory runs={logged} />}
  </>;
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
  dateFields: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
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
