import { useState } from "react";
import { AccessibilityInfo, Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { PlanAccessories } from "../components/PlanAccessories";
import { MissedWorkoutFlow } from "../components/MissedWorkoutFlow";
import { WorkoutReminder } from "../components/WorkoutReminder";
import { compareSessionExercises, formatDuration, groupRecordsByWeek } from "../domain/sessionJournal";
import { displayExerciseWeight, exerciseWeightLabel, Exercise, isWorkingSet, SessionRecord, WeightUnit, Workout } from "../domain/training";
import { calendarDateForRecord, SaveBackfill } from "../domain/workoutBackfill";

type HistoryScreenProps = {
  records: SessionRecord[];
  workouts: Workout[];
  activeSessionExists: boolean;
  storageError: string | null;
  onSaveBackfill: SaveBackfill;
  onBackfillStateChange: (state: { active: boolean; dirty: boolean }) => void;
  onRequestScrollTop: () => void;
  onReturnToActiveWorkout: () => void;
  onUpdateNotes: (recordId: string, notes: string) => void;
  onUpdateExerciseName: (recordId: string, exerciseId: string, name: string) => void;
  onDelete: (recordId: string) => void;
  weightUnit: WeightUnit;
  onRepeat: (record: SessionRecord, deload?: boolean) => void;
};

export function HistoryScreen({ records, workouts, activeSessionExists, storageError, onSaveBackfill, onBackfillStateChange, onRequestScrollTop, onReturnToActiveWorkout, onUpdateNotes, onUpdateExerciseName, onDelete, weightUnit, onRepeat }: HistoryScreenProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [backfillOpen, setBackfillOpen] = useState(false);
  const selected = records.find((record) => record.id === selectedId);
  const confirmDelete = (recordId: string, afterDelete?: () => void) => Alert.alert("Delete workout?", "This removes the session from your journal and totals. Current program loads will not be changed.", [{ text: "Keep session", style: "cancel" }, { text: "Delete", style: "destructive", onPress: () => { onDelete(recordId); afterDelete?.(); } }]);
  if (selected) return <SessionDetail record={selected} records={records} weightUnit={weightUnit} onBack={() => setSelectedId(null)} onRepeat={() => onRepeat(selected)} onRepeatDeload={() => onRepeat(selected, true)} onNotes={(notes) => onUpdateNotes(selected.id, notes)} onExerciseName={(exerciseId, name) => onUpdateExerciseName(selected.id, exerciseId, name)} onDelete={() => confirmDelete(selected.id, () => setSelectedId(null))} />;
  if (backfillOpen) return <MissedWorkoutFlow workouts={workouts} records={records} weightUnit={weightUnit} storageError={storageError} onSave={onSaveBackfill} onDirtyChange={(dirty) => onBackfillStateChange({ active: true, dirty })} onRequestScrollTop={onRequestScrollTop} onReturnToActiveWorkout={onReturnToActiveWorkout} onSaved={(_recordId, performedOn, completedSets) => { setBackfillOpen(false); onBackfillStateChange({ active: false, dirty: false }); AccessibilityInfo.announceForAccessibility(`Workout saved for ${performedOn}, ${completedSets} sets logged`); }} onCancel={() => { setBackfillOpen(false); onBackfillStateChange({ active: false, dirty: false }); onRequestScrollTop(); }} />;

  const weeklyGroups = groupRecordsByWeek(records);
  return <><Text style={styles.kicker}>WORKOUT JOURNAL</Text><Text accessibilityRole="header" style={styles.title}>History</Text>
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: activeSessionExists }} accessibilityLabel="Log missed workout" accessibilityHint="Choose a past date and copy a planned or previous workout" disabled={activeSessionExists} onPress={() => { setBackfillOpen(true); onBackfillStateChange({ active: true, dirty: false }); onRequestScrollTop(); }} style={[styles.backfillEntry, activeSessionExists && styles.backfillEntryDisabled]}><View style={styles.backfillCopy}><Text style={styles.backfillTitle}>＋ LOG MISSED WORKOUT</Text><Text style={styles.backfillText}>{activeSessionExists ? "Finish the active workout before adding a missed one" : "Add every set on a past date"}</Text></View><Text style={styles.backfillArrow}>→</Text></Pressable>
    <WorkoutReminder />
    {records.length === 0 ? <View style={styles.empty}><Text style={styles.emptyTitle}>No workouts saved yet</Text><Text style={styles.emptyText}>Finish a workout and it will appear here with every set, your notes, and performance changes.</Text></View> : <>
      <View style={styles.historyStat}><Text style={styles.historyNumber}>{records.length}</Text><Text style={styles.historyLabel}>WORKOUTS COMPLETED</Text></View>
      {weeklyGroups.map((group) => <View key={group.key}><Text style={styles.sectionLabel}>{group.label}</Text>{group.records.map((record) => <View key={record.id} style={styles.historyCard}><Pressable onPress={() => setSelectedId(record.id)} style={styles.historyOpenArea}><View style={styles.cardCopy}><Text style={styles.historyTitle}>{record.workoutTitle.split(" · ").pop()}</Text>{record.deload ? <Text style={styles.deloadTag}>DELOAD · 75%</Text> : null}{record.entryMode === "backfill" ? <Text style={styles.backfillTag}>PAST ENTRY</Text> : null}<Text style={styles.historyDate}>{formatRecordDate(record)} · {record.exercises.filter((exercise) => exercise.sets.some((set) => set.completed)).length} exercises</Text>{record.notes ? <Text numberOfLines={1} style={styles.notePreview}>{record.notes}</Text> : null}</View><Text style={styles.open}>OPEN →</Text></Pressable><Pressable accessibilityLabel={`Delete ${record.workoutTitle}`} onPress={() => confirmDelete(record.id)} style={styles.quickDelete}><Text style={styles.quickDeleteText}>DELETE</Text></Pressable></View>)}</View>)}</>}
  </>;
}

function SessionDetail({ record, records, weightUnit, onBack, onRepeat, onRepeatDeload, onNotes, onExerciseName, onDelete }: { record: SessionRecord; records: SessionRecord[]; weightUnit: WeightUnit; onBack: () => void; onRepeat: () => void; onRepeatDeload: () => void; onNotes: (notes: string) => void; onExerciseName: (exerciseId: string, name: string) => void; onDelete: () => void }) {
  const [editingExerciseId, setEditingExerciseId] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState("");
  const comparisons = compareSessionExercises(record, records);
  const completedSets = record.exercises.reduce((total, exercise) => total + exercise.sets.filter((set) => set.completed).length, 0);
  const totalSets = record.exercises.reduce((total, exercise) => total + exercise.sets.length, 0);
  return <><Pressable onPress={onBack} style={styles.back}><Text style={styles.backText}>← BACK TO HISTORY</Text></Pressable><Text style={styles.kicker}>JOURNAL ENTRY</Text><Text style={styles.title}>{record.workoutTitle.split(" · ").pop()}</Text>{record.deload ? <Text style={styles.deloadTag}>DELOAD · 75%</Text> : null}{record.entryMode === "backfill" ? <Text style={styles.backfillTag}>PAST ENTRY</Text> : null}<Text style={styles.detailDate}>{formatRecordDate(record)} · {record.entryMode === "backfill" ? "Time unavailable" : record.startedAt ? `${formatTime(record.startedAt)}–${formatTime(record.completedAt)}` : formatTime(record.completedAt)}</Text>
    <View style={styles.detailStats}><Stat value={`${completedSets}/${totalSets}`} label="SETS" /><Stat value={formatDuration(record.durationSeconds)} label="DURATION" /></View>
    <Pressable onPress={onRepeat} style={styles.repeat}><Text style={styles.repeatText}>↻ REPEAT THIS WORKOUT</Text></Pressable>
    <Pressable onPress={onRepeatDeload} style={styles.repeatDeload}><Text style={styles.repeatDeloadText}>DELOAD REPEAT · 75%</Text></Pressable>
    <View style={styles.notes}><Text style={styles.notesLabel}>SESSION NOTES</Text><TextInput value={record.notes ?? ""} onChangeText={onNotes} placeholder="Add notes about this workout" placeholderTextColor="#687067" multiline style={styles.notesInput} /></View>
    <Text style={styles.sectionLabel}>EXERCISES & SETS</Text>{record.exercises.map((exercise) => { const comparison = comparisons.get(exercise.id); const editing = editingExerciseId === exercise.id; return <View key={exercise.id} style={styles.exerciseCard}>{editing ? <View style={styles.nameEditor}><TextInput autoFocus value={nameDraft} onChangeText={setNameDraft} placeholder="Exercise name" placeholderTextColor="#687067" style={styles.nameInput} /><View style={styles.nameActions}><Pressable onPress={() => setEditingExerciseId(null)} style={styles.nameCancel}><Text style={styles.nameCancelText}>CANCEL</Text></Pressable><Pressable disabled={!nameDraft.trim()} onPress={() => { onExerciseName(exercise.id, nameDraft); setEditingExerciseId(null); }} style={[styles.nameSave, !nameDraft.trim() && styles.nameSaveDisabled]}><Text style={styles.nameSaveText}>SAVE NAME</Text></Pressable></View></View> : <View style={styles.exerciseTop}><View style={styles.exerciseCopy}><Text style={styles.exerciseName}>{exercise.name}</Text><Pressable onPress={() => { setNameDraft(exercise.name); setEditingExerciseId(exercise.id); }} style={styles.editName}><Text style={styles.editNameText}>EDIT NAME</Text></Pressable></View><Text style={styles.exerciseCount}>{exercise.sets.filter((set) => set.completed).length}/{exercise.sets.length}</Text></View>}{exercise.sets.map((set, index) => <View key={index} style={[styles.setRow, !set.completed && styles.skippedRow]}><Text style={[styles.setIndex, isWorkingSet(exercise, index) && styles.workingSet]}>SET {index + 1} · {record.exerciseLogFormat === "exercise-summary-v1" ? "WORK" : isWorkingSet(exercise, index) ? "WORK" : "WARM"}</Text><Text style={styles.setValue}>{displayExerciseWeight(set.weight, exercise, weightUnit)} {exerciseWeightLabel(exercise, weightUnit)}{set.reps !== null ? ` × ${set.reps}` : ""}</Text><Text style={[styles.setStatus, !set.completed && styles.skipped]}>{set.completed ? "DONE" : "SKIPPED"}</Text></View>)}<Text style={styles.comparison}>{comparison?.previousFound ? comparisonText(comparison.weightChange, comparison.repChange, exercise, weightUnit) : "First recorded performance for this exercise"}</Text></View>; })}
    {record.plan && <PlanAccessories items={record.plan.items} />}
    <Pressable onPress={onDelete} style={styles.delete}><Text style={styles.deleteText}>DELETE JOURNAL ENTRY</Text></Pressable>
  </>;
}

function Stat({ value, label }: { value: string; label: string }) {
  return <View style={styles.stat}><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>;
}

function comparisonText(weight: number, reps: number | null, exercise: Exercise, unit: WeightUnit): string {
  const parts = [`${signed(displayExerciseWeight(weight, exercise, unit))} ${exerciseWeightLabel(exercise, unit)}`];
  if (reps !== null) parts.push(`${signed(reps)} reps`);
  return `Vs previous: ${parts.join(" · ")}`;
}

function signed(value: number): string { return value > 0 ? `+${value}` : String(value); }
function formatDate(value: string): string { return new Date(value).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }); }
function formatRecordDate(record: SessionRecord): string { const value = calendarDateForRecord(record); if (!value) return "Date unavailable"; const [year, month, day] = value.split("-").map(Number); return new Date(year, month - 1, day).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" }); }
function formatTime(value: string): string { return new Date(value).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }); }

const styles = StyleSheet.create({
  kicker: { color: "#8d958c", fontSize: 10, fontWeight: "800", letterSpacing: 1.5, marginTop: 30 }, title: { color: "#f8faf5", fontSize: 34, fontWeight: "800", marginTop: 4 },
  backfillEntry: { minHeight: 58, borderRadius: 9, borderWidth: 1, borderColor: "#d8ff38", paddingHorizontal: 14, paddingVertical: 10, marginTop: 16, flexDirection: "row", alignItems: "center" }, backfillEntryDisabled: { opacity: .42, borderColor: "#667063" }, backfillCopy: { flex: 1, paddingRight: 8 }, backfillTitle: { color: "#d8ff38", fontSize: 10, fontWeight: "900", letterSpacing: .8 }, backfillText: { color: "#aab3a7", fontSize: 10, lineHeight: 15, marginTop: 4 }, backfillArrow: { color: "#d8ff38", fontSize: 20, fontWeight: "900" },
  empty: { backgroundColor: "#1a1f1a", borderRadius: 10, padding: 22, marginTop: 20 }, emptyTitle: { color: "#f4f6f1", fontSize: 17, fontWeight: "800" }, emptyText: { color: "#8d958b", fontSize: 12, lineHeight: 18, marginTop: 8 },
  historyStat: { backgroundColor: "#1a1f1a", borderRadius: 10, marginTop: 18, padding: 18 }, historyNumber: { color: "#d8ff38", fontSize: 34, fontWeight: "900" }, historyLabel: { color: "#7d857c", fontSize: 9, fontWeight: "900", letterSpacing: 1, marginTop: 3 },
  sectionLabel: { color: "#90988e", fontSize: 10, fontWeight: "900", letterSpacing: 1.2, marginTop: 26, marginBottom: 8 },
  historyCard: { backgroundColor: "#1a1f1a", borderRadius: 9, marginTop: 8, overflow: "hidden" }, historyOpenArea: { padding: 15, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, cardCopy: { flex: 1, paddingRight: 10 }, historyTitle: { color: "#eff2ed", fontSize: 15, fontWeight: "800" }, historyDate: { color: "#858d83", fontSize: 11, marginTop: 5 }, notePreview: { color: "#aab3a7", fontSize: 10, fontStyle: "italic", marginTop: 6 }, open: { color: "#818a7f", fontSize: 8, fontWeight: "900" }, quickDelete: { borderTopWidth: 1, borderTopColor: "#342e2b", minHeight: 36, alignItems: "center", justifyContent: "center" }, quickDeleteText: { color: "#d78073", fontSize: 8, fontWeight: "900", letterSpacing: .8 },
  deloadTag: { alignSelf: "flex-start", color: "#15190f", backgroundColor: "#d8ff38", borderRadius: 4, paddingHorizontal: 6, paddingVertical: 3, fontSize: 8, fontWeight: "900", letterSpacing: .7, marginTop: 7 },
  backfillTag: { alignSelf: "flex-start", color: "#d8ff38", borderColor: "#6d7d31", borderWidth: 1, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 3, fontSize: 8, fontWeight: "900", letterSpacing: .7, marginTop: 7 },
  back: { alignSelf: "flex-start", marginTop: 22, paddingVertical: 6 }, backText: { color: "#d8ff38", fontSize: 9, fontWeight: "900", letterSpacing: .8 }, detailDate: { color: "#91998f", fontSize: 11, marginTop: 7 },
  detailStats: { flexDirection: "row", gap: 7, marginTop: 17 }, stat: { flex: 1, backgroundColor: "#1a1f1a", borderRadius: 8, paddingVertical: 13, paddingHorizontal: 8 }, statValue: { color: "#f0f3ed", fontSize: 13, fontWeight: "900" }, statLabel: { color: "#788176", fontSize: 8, fontWeight: "900", marginTop: 4 },
  notes: { backgroundColor: "#1a1f1a", borderRadius: 9, padding: 14, marginTop: 14 }, notesLabel: { color: "#90988e", fontSize: 9, fontWeight: "900", letterSpacing: .8 }, notesInput: { color: "#eef1eb", fontSize: 12, lineHeight: 18, minHeight: 58, textAlignVertical: "top", marginTop: 7 },
  exerciseCard: { backgroundColor: "#1a1f1a", borderRadius: 9, padding: 14, marginTop: 9 }, exerciseTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 9 }, exerciseCopy: { flex: 1, paddingRight: 10 }, exerciseName: { color: "#eff2ed", fontSize: 15, fontWeight: "800" }, exerciseCount: { color: "#d8ff38", fontSize: 14, fontWeight: "900" }, editName: { alignSelf: "flex-start", marginTop: 8, paddingVertical: 4, paddingRight: 10 }, editNameText: { color: "#d8ff38", fontSize: 8, fontWeight: "900", letterSpacing: .7 }, nameEditor: { marginBottom: 10 }, nameInput: { minHeight: 43, borderWidth: 1, borderColor: "#667063", borderRadius: 6, color: "#f0f3ed", paddingHorizontal: 11, fontSize: 14, fontWeight: "700" }, nameActions: { flexDirection: "row", gap: 7, marginTop: 7 }, nameCancel: { flex: 1, minHeight: 35, borderWidth: 1, borderColor: "#5e685b", borderRadius: 6, alignItems: "center", justifyContent: "center" }, nameCancelText: { color: "#aeb5ad", fontSize: 8, fontWeight: "900" }, nameSave: { flex: 1, minHeight: 35, borderRadius: 6, backgroundColor: "#d8ff38", alignItems: "center", justifyContent: "center" }, nameSaveDisabled: { opacity: .35 }, nameSaveText: { color: "#15190f", fontSize: 8, fontWeight: "900" },
  setRow: { flexDirection: "row", alignItems: "center", borderTopWidth: 1, borderTopColor: "#2b312b", minHeight: 39 }, skippedRow: { opacity: .48 }, setIndex: { color: "#8e978c", fontSize: 7, fontWeight: "900", width: "27%" }, workingSet: { color: "#d8ff38" }, setValue: { color: "#e5e9e2", fontSize: 12, fontWeight: "700", width: "40%" }, setStatus: { color: "#b9c99b", fontSize: 9, fontWeight: "800", flex: 1, textAlign: "right" }, skipped: { color: "#9b7770" }, comparison: { color: "#b9c99b", fontSize: 9, lineHeight: 14, marginTop: 10 },
  delete: { height: 45, borderRadius: 8, borderWidth: 1, borderColor: "#8b4e44", alignItems: "center", justifyContent: "center", marginTop: 24 }, deleteText: { color: "#e28b7d", fontSize: 9, fontWeight: "900", letterSpacing: .8 },
  repeat: { height: 48, borderRadius: 8, backgroundColor: "#d8ff38", alignItems: "center", justifyContent: "center", marginTop: 12 }, repeatText: { color: "#15190f", fontSize: 10, fontWeight: "900", letterSpacing: .8 },
  repeatDeload: { height: 44, borderRadius: 8, borderWidth: 1, borderColor: "#d8ff38", alignItems: "center", justifyContent: "center", marginTop: 8 }, repeatDeloadText: { color: "#d8ff38", fontSize: 9, fontWeight: "900", letterSpacing: .8 },
});
