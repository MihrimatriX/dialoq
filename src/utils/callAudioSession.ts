import { Platform } from "react-native";
import {
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
} from "expo-audio";
import { showAlert } from "./alert";

/**
 * Asks for the microphone permission and configures the native audio session
 * for voice. On web the browser handles both when the audio page calls
 * getUserMedia, so there is nothing to do here.
 */
export async function setupVoiceAudioSession(options?: {
  routeThroughEarpiece?: boolean;
  deniedMessage?: string;
}): Promise<boolean> {
  if (Platform.OS === "web") return true;

  const { granted } = await requestRecordingPermissionsAsync();
  if (!granted) {
    showAlert(
      "Mikrofon İzni Gerekli",
      options?.deniedMessage ||
        "Sesli görüşme için uygulamanın mikrofona erişimi olmalıdır. Ayarlardan izin verebilirsin.",
      [{ text: "Tamam" }],
    );
    return false;
  }

  await setAudioModeAsync({
    allowsRecording: true,
    playsInSilentMode: true,
    shouldRouteThroughEarpiece: options?.routeThroughEarpiece ?? false,
    interruptionMode: "duckOthers",
    shouldPlayInBackground: false,
  });

  return true;
}
