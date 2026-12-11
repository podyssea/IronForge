import { Pressable, StyleSheet, Text, View } from "react-native";
import type { AccessoryItem } from "../domain/hybridPlan";

type Props = {
  items: AccessoryItem[];
  placement?: AccessoryItem["placement"];
  onToggle?: (id: string, index: number) => void;
};

function targetLabel({ target }: AccessoryItem): string {
  if (target.kind === "carry") return `${target.metres} m`;
  const amount = target.kind === "hold" ? `${target.minimumSeconds ? `${target.minimumSeconds}–` : ""}${target.seconds} sec` : `${target.count} reps`;
  return target.perSide ? `${amount} per side` : amount;
}

export function PlanAccessories({ items, placement, onToggle }: Props) {
  const visible = items.filter((item) => (!placement || item.placement === placement) && (onToggle || item.checks.some(Boolean)));
  if (!visible.length) return null;
  const title = placement === "before" ? "After warm-up, before lifting" : placement === "after" ? "After lifting" : "Functional and core work";
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      {onToggle && <Text style={styles.detail}>Keep loads light and stop short of failure. Rest 60–90 seconds between controlled sets.</Text>}
      {visible.map((item) => {
        const target = targetLabel(item);
        const count = item.checks.filter(Boolean).length;
        return (
          <View key={item.id} style={styles.item}>
            <Text style={styles.name}>{item.name}{item.optional && " · Optional"}</Text>
            <Text style={styles.detail}>{onToggle ? `${item.sets} sets × ${target}` : `${count} of ${item.sets} sets · ${target}`}</Text>
            {onToggle && item.cue && <Text style={styles.detail}>{item.cue}</Text>}
            {onToggle && (
              <View style={styles.sets}>
                {item.checks.map((checked, index) => (
                  <Pressable key={index} accessibilityRole="checkbox" accessibilityLabel={`${item.name}, set ${index + 1}, ${target}`}
                    accessibilityState={{ checked }} onPress={() => onToggle(item.id, index)} style={[styles.set, checked && styles.checked]}>
                    <Text style={[styles.setText, checked && styles.checkedText]}>{checked ? "✓ " : ""}Set {index + 1}</Text>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { backgroundColor: "#191e19", borderRadius: 8, padding: 14, gap: 6, marginVertical: 8 },
  title: { color: "#d8ff38", fontSize: 15, fontWeight: "800" },
  item: { borderTopWidth: 1, borderColor: "#343c33", paddingTop: 10, marginTop: 4, gap: 4 },
  name: { color: "#f2f4ef", fontSize: 16, fontWeight: "700" },
  detail: { color: "#aab3a7", fontSize: 14 },
  sets: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 5 },
  set: { minHeight: 44, minWidth: 64, justifyContent: "center", alignItems: "center", paddingHorizontal: 10, borderWidth: 1, borderColor: "#768171", borderRadius: 6 },
  checked: { backgroundColor: "#d8ff38", borderColor: "#d8ff38" },
  setText: { color: "#f2f4ef", fontSize: 14, fontWeight: "700" },
  checkedText: { color: "#15190f" },
});
