import { Alert, AlertButton, Platform } from "react-native";

/**
 * Alert.alert is a no-op on react-native-web, which would leave flows that
 * continue from a button callback (e.g. "Görüşme Sonlandı" -> go back) stuck.
 * On web this falls back to the browser's alert/confirm dialogs.
 */
export function showAlert(title: string, message?: string, buttons?: AlertButton[]) {
  if (Platform.OS !== "web") {
    Alert.alert(title, message, buttons);
    return;
  }

  const text = message ? `${title}\n\n${message}` : title;
  const cancel = buttons?.find((b) => b.style === "cancel");
  const confirm = buttons?.find((b) => b.style !== "cancel");

  if (buttons && buttons.length > 1) {
    const accepted = window.confirm(text);
    (accepted ? confirm : cancel)?.onPress?.();
  } else {
    window.alert(text);
    buttons?.[0]?.onPress?.();
  }
}
