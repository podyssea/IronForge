import { beforeEach, describe, expect, it, vi } from "vitest";
import { PermissionStatus } from "expo-modules-core";
import {
  cancelScheduledNotificationAsync, getAllScheduledNotificationsAsync, getPermissionsAsync,
  requestPermissionsAsync, scheduleNotificationAsync,
} from "expo-notifications";
import { readWorkoutReminder, setWorkoutReminder } from "./workoutReminder";

vi.mock("expo-notifications", () => ({
  SchedulableTriggerInputTypes: { DAILY: "daily" },
  getPermissionsAsync: vi.fn(),
  requestPermissionsAsync: vi.fn(),
  scheduleNotificationAsync: vi.fn(),
  getAllScheduledNotificationsAsync: vi.fn(),
  cancelScheduledNotificationAsync: vi.fn(),
}));
vi.mock("expo-modules-core", () => ({
  PermissionStatus: { GRANTED: "granted", DENIED: "denied", UNDETERMINED: "undetermined" },
}));

const granted = { status: PermissionStatus.GRANTED, granted: true, canAskAgain: true, expires: "never" } as const;
const denied = { status: PermissionStatus.DENIED, granted: false, canAskAgain: false, expires: "never" } as const;

describe("workout reminder", () => {
  beforeEach(() => vi.resetAllMocks());

  it("uses one repeating 21:00 notification identifier for every enable", async () => {
    vi.mocked(getPermissionsAsync).mockResolvedValue(granted);
    await expect(setWorkoutReminder(true)).resolves.toEqual({ enabled: true, permissionBlocked: false });
    await setWorkoutReminder(true);
    expect(scheduleNotificationAsync).toHaveBeenCalledTimes(2);
    expect(scheduleNotificationAsync).toHaveBeenCalledWith(expect.objectContaining({
      identifier: "ironforge-workout-reminder",
      trigger: { type: "daily", hour: 21, minute: 0 },
    }));
    expect(requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it("requests permission only when it can and handles denial without scheduling", async () => {
    vi.mocked(getPermissionsAsync).mockResolvedValueOnce({ ...denied, status: PermissionStatus.UNDETERMINED, canAskAgain: true }).mockResolvedValueOnce(denied);
    vi.mocked(requestPermissionsAsync).mockResolvedValue(denied);
    await expect(setWorkoutReminder(true)).resolves.toEqual({ enabled: false, permissionBlocked: true });
    await expect(setWorkoutReminder(true)).resolves.toEqual({ enabled: false, permissionBlocked: true });
    expect(requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it("reads the schedule independently of permissions and cancels only the workout reminder", async () => {
    vi.mocked(getPermissionsAsync).mockResolvedValue(denied);
    vi.mocked(getAllScheduledNotificationsAsync).mockResolvedValue([{
      identifier: "ironforge-workout-reminder", trigger: null,
      content: {
        title: "Log your workout", subtitle: null, body: null, data: {}, categoryIdentifier: null,
        sound: null, launchImageName: null, badge: null, attachments: [], threadIdentifier: null,
      },
    }]);
    await expect(readWorkoutReminder()).resolves.toEqual({ enabled: true, permissionBlocked: true });
    await expect(setWorkoutReminder(false)).resolves.toEqual({ enabled: false, permissionBlocked: false });
    expect(cancelScheduledNotificationAsync).toHaveBeenCalledWith("ironforge-workout-reminder");
  });
});
