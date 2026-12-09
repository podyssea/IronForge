import * as Notifications from "expo-notifications";

const REMINDER_ID = "ironforge-workout-reminder";
const REMINDER_HOUR = 21;

export type WorkoutReminderStatus = { enabled: boolean; permissionBlocked: boolean };

export async function readWorkoutReminder(): Promise<WorkoutReminderStatus> {
  const [requests, permission] = await Promise.all([
    Notifications.getAllScheduledNotificationsAsync(),
    Notifications.getPermissionsAsync(),
  ]);
  return {
    enabled: requests.some((request) => request.identifier === REMINDER_ID),
    permissionBlocked: !permission.granted && !permission.canAskAgain,
  };
}

export async function setWorkoutReminder(enabled: boolean): Promise<WorkoutReminderStatus> {
  if (!enabled) {
    await Notifications.cancelScheduledNotificationAsync(REMINDER_ID);
    return { enabled: false, permissionBlocked: false };
  }

  const current = await Notifications.getPermissionsAsync();
  const permission = !current.granted && current.canAskAgain
    ? await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true } })
    : current;
  if (!permission.granted) return { enabled: false, permissionBlocked: true };

  await Notifications.scheduleNotificationAsync({
    identifier: REMINDER_ID,
    content: {
      title: "Log your workout",
      body: "Trained today? Open IronForge to log it.",
      sound: true,
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: REMINDER_HOUR, minute: 0 },
  });
  return { enabled: true, permissionBlocked: false };
}
