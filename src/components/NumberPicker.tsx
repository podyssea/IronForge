import { useRef, useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

export type NumberOption = { value: number; label: string };

export function NumberPicker({ label, value, options, disabled, allowCustom = false, onChange, onCustomChange, valueLabel, customPlaceholder = "Custom weight", validateCustom }: {
  label: string;
  value: number;
  options: NumberOption[];
  startingValue?: number;
  disabled?: boolean;
  allowCustom?: boolean;
  onChange: (value: number) => void;
  onCustomChange?: (value: number) => void;
  valueLabel?: string;
  customPlaceholder?: string;
  validateCustom?: (value: number) => boolean;
}) {
  const [open, setOpen] = useState(false);
  const [customValue, setCustomValue] = useState("");
  const [customOpen, setCustomOpen] = useState(false);
  const optionScroll = useRef<ScrollView>(null);
  const selected = options.find((option) => option.value === value) ?? { value, label: String(value) };
  const pickerDisabled = disabled || (options.length <= 1 && !allowCustom);
  const denseOptions = options.length > 6;
  const veryDenseOptions = options.length > 80;
  const parsedCustomValue = Number(customValue.replace(",", "."));
  const customValueIsValid = customValue.trim().length > 0 && Number.isFinite(parsedCustomValue) && parsedCustomValue >= 0
    && (!validateCustom || validateCustom(parsedCustomValue));
  const applyCustomValue = () => {
    if (!customValueIsValid) return;
    (onCustomChange ?? onChange)(parsedCustomValue);
    setCustomValue("");
    setOpen(false);
    setCustomOpen(false);
  };
  const close = () => {
    setOpen(false);
    setCustomOpen(false);
  };
  return <>
    <Pressable disabled={pickerDisabled} accessibilityRole="button"
      accessibilityState={{ disabled: pickerDisabled, expanded: open }}
      accessibilityLabel={`${label}: ${valueLabel ?? selected.label}`} onPress={() => setOpen(true)}
      style={[styles.trigger, disabled && styles.triggerDisabled]}>
      <Text style={[styles.triggerText, disabled && styles.triggerTextDisabled]}>{valueLabel ?? selected.label}</Text>
      {!pickerDisabled && <Text style={styles.chevron}>⌄</Text>}
    </Pressable>
    {open && <Modal transparent animationType="fade" onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.keyboardAvoider}>
          <Pressable style={styles.sheet} onPress={(event) => event.stopPropagation()}>
            <View style={styles.header}>
              <Text accessibilityRole="header" style={styles.title}>{label}</Text>
              <Pressable accessibilityRole="button" onPress={close} style={styles.close}><Text style={styles.closeText}>Done</Text></Pressable>
            </View>
            {options.length > 0 && (
              <ScrollView ref={optionScroll} style={styles.options} keyboardShouldPersistTaps="handled">
                <View style={[styles.optionGrid, !denseOptions && styles.optionGridShort]}>
                  {options.map((option) => (
                    <Pressable key={`${option.value}:${option.label}`} accessibilityRole="button"
                      accessibilityState={{ selected: option.value === value }} onPress={() => { onChange(option.value); close(); }}
                      onLayout={option.value === value && denseOptions ? ({ nativeEvent }) => {
                        const y = nativeEvent.layout.y;
                        if (y > 180) requestAnimationFrame(() => optionScroll.current?.scrollTo({ y: y - 100, animated: false }));
                      } : undefined}
                      style={[styles.option, veryDenseOptions ? styles.optionVeryDense : denseOptions ? styles.optionDense : styles.optionShort,
                        option.value === value && styles.optionActive]}>
                      <Text style={[styles.optionText, option.value === value && styles.optionTextActive]}>
                        {option.value === value ? "✓ " : ""}{option.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </ScrollView>
            )}
            {allowCustom && (customOpen || options.length === 0 ? (
              <View style={styles.customRow}>
                <TextInput accessibilityLabel={customPlaceholder} value={customValue} onChangeText={setCustomValue}
                  onSubmitEditing={applyCustomValue} placeholder={customPlaceholder} placeholderTextColor="#aab3a7"
                  keyboardType="decimal-pad" returnKeyType="done" style={styles.customInput} />
                <Pressable accessibilityRole="button" disabled={!customValueIsValid} onPress={applyCustomValue}
                  style={[styles.customButton, !customValueIsValid && styles.customButtonDisabled]}>
                  <Text style={styles.customButtonText}>Use</Text>
                </Pressable>
              </View>
            ) : <Pressable accessibilityRole="button" onPress={() => setCustomOpen(true)} style={styles.customTrigger}>
              <Text style={styles.closeText}>{customPlaceholder}</Text>
            </Pressable>)}
          </Pressable>
        </KeyboardAvoidingView>
      </Pressable>
    </Modal>}
  </>;
}

const styles = StyleSheet.create({
  trigger: { minHeight: 44, minWidth: 44, flexDirection: "row", alignItems: "center", gap: 5 },
  triggerDisabled: { opacity: .55 },
  triggerText: { color: "#f5f7f2", fontSize: 16, fontWeight: "800", flexShrink: 1 },
  triggerTextDisabled: { color: "#8a9288" },
  chevron: { color: "#aab3a7", fontSize: 15 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,.72)" },
  keyboardAvoider: { flex: 1, width: "100%", justifyContent: "center", paddingHorizontal: 10, paddingVertical: 18 },
  sheet: { width: "100%", maxWidth: 520, maxHeight: "92%", alignSelf: "center", backgroundColor: "#1a1f1a", borderRadius: 12, padding: 12, gap: 8 },
  header: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { flex: 1, color: "#f5f7f2", fontSize: 16, fontWeight: "900" },
  close: { minHeight: 44, minWidth: 44, justifyContent: "center", alignItems: "center", paddingHorizontal: 8 },
  closeText: { color: "#d8ff38", fontSize: 14, fontWeight: "800" },
  customTrigger: { minHeight: 44, justifyContent: "center", alignItems: "flex-start", paddingHorizontal: 8 },
  customRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  customInput: { flex: 1, minHeight: 44, borderWidth: 1, borderColor: "#768171", borderRadius: 7, padding: 8, color: "#f5f7f2", fontSize: 16 },
  customButton: { minWidth: 52, minHeight: 44, padding: 6, borderRadius: 7, backgroundColor: "#d8ff38", alignItems: "center", justifyContent: "center" },
  customButtonDisabled: { opacity: .4 },
  customButtonText: { color: "#15200e", fontSize: 14, fontWeight: "900" },
  options: { maxHeight: 350, flexGrow: 0, flexShrink: 1 },
  optionGrid: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  optionGridShort: { flexWrap: "nowrap" },
  option: { minHeight: 44, paddingVertical: 5, paddingHorizontal: 3, borderWidth: 1, borderColor: "#586452", borderRadius: 6, alignItems: "center", justifyContent: "center" },
  optionDense: { width: "15.5%" },
  optionVeryDense: { width: "13%" },
  optionShort: { flex: 1 },
  optionActive: { backgroundColor: "#25301f", borderColor: "#d8ff38" },
  optionText: { color: "#dce1db", fontSize: 14, fontWeight: "700", textAlign: "center" },
  optionTextActive: { color: "#d8ff38" },
});
