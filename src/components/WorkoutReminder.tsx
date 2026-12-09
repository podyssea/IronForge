import { useEffect, useRef, useState } from "react";
import { AppState, Linking, Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { readWorkoutReminder, setWorkoutReminder, type WorkoutReminderStatus } from "../device/workoutReminder";

export function WorkoutReminder() {
  const [status, setStatus] = useState<WorkoutReminderStatus>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const changing = useRef(false);
  const revision = useRef(0);

  useEffect(() => {
    let subscribed = true;
    async function refresh() {
      if (changing.current) return;
      const read = ++revision.current;
      try {
        const next = await readWorkoutReminder();
        if (subscribed && read === revision.current) {
          setStatus(next);
          setError(undefined);
        }
      } catch {
        if (subscribed && read === revision.current) {
          setError("Couldn’t check the reminder. Switch it on to try again.");
        }
      }
    }
    void refresh();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    return () => { subscribed = false; subscription.remove(); };
  }, []);

  async function toggle(enabled: boolean) {
    if (changing.current) return;
    changing.current = true;
    revision.current += 1;
    setBusy(true);
    setError(undefined);
    try {
      setStatus(await setWorkoutReminder(enabled));
    } catch {
      setError("Couldn’t update the reminder. Try again.");
    } finally {
      changing.current = false;
      setBusy(false);
    }
  }

  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <View style={styles.copy}>
          <Text style={styles.title}>Workout reminder</Text>
          <Text style={styles.detail}>Daily at 21:00</Text>
        </View>
        <Switch accessibilityLabel="Workout reminder, daily at 21:00" value={status?.enabled ?? false}
          disabled={busy || (!status && !error)} onValueChange={(enabled) => void toggle(enabled)}
          hitSlop={{ top: 8, bottom: 8 }} trackColor={{ true: "#d8ff38", false: "#424b41" }} />
      </View>
      {status?.permissionBlocked && (
        <Pressable accessibilityRole="button" style={styles.settings} onPress={() => {
          void Linking.openSettings().catch(() => setError("Open IronForge in iPhone Settings to allow notifications."));
        }}>
          <Text style={styles.settingsText}>Allow notifications in Settings</Text>
        </Pressable>
      )}
      {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#1a1f1a", borderRadius: 8, paddingHorizontal: 13, paddingVertical: 10, gap: 4, marginTop: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
  copy: { flex: 1, gap: 4 },
  title: { color: "#f2f4ef", fontSize: 15, fontWeight: "800" },
  detail: { color: "#aab3a7", fontSize: 13 },
  settings: { minHeight: 44, alignSelf: "flex-start", justifyContent: "center" },
  settingsText: { color: "#d8ff38", fontSize: 14, fontWeight: "700" },
  error: { color: "#ffd6cf", fontSize: 14 },
});
