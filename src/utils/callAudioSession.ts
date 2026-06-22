import { Alert } from 'react-native';
import {
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
} from 'expo-audio';

export async function setupVoiceAudioSession(options?: {
  routeThroughEarpiece?: boolean;
  deniedMessage?: string;
}): Promise<boolean> {
  const { granted } = await requestRecordingPermissionsAsync();
  if (!granted) {
    Alert.alert(
      'Mikrofon İzni Gerekli',
      options?.deniedMessage ||
        'Sesli görüşme için uygulamanın mikrofona erişimi olmalıdır.',
      [{ text: 'Tamam' }]
    );
    return false;
  }

  await setAudioModeAsync({
    allowsRecording: true,
    playsInSilentMode: true,
    shouldRouteThroughEarpiece: options?.routeThroughEarpiece ?? false,
    interruptionMode: 'duckOthers',
    shouldPlayInBackground: false,
  });

  return true;
}
