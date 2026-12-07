import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

export async function triggerHaptic(
  type: "light" | "medium" | "success" | "warning" | "error" = "light"
): Promise<void> {
  if (Platform.OS === "web") {
    return;
  }

  try {
    switch (type) {
      case "success":
        await Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Success
        );
        break;
      case "warning":
        await Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Warning
        );
        break;
      case "error":
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        break;
      case "medium":
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        break;
      default:
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        break;
    }
  } catch {
    // Abaikan jika perangkat tidak mendukung getaran haptik
  }
}
