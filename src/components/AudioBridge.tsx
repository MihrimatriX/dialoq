import React, { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { StyleSheet } from "react-native";
import { WebView, WebViewMessageEvent } from "react-native-webview";
import {
  AudioBridgeHandle,
  AudioBridgeProps,
  parseBridgeMessage,
  READY_MESSAGE,
} from "./AudioBridge.types";

/**
 * Invisible WebView that hosts the WebRTC audio engine. React Native has no
 * built-in RTCPeerConnection, so the audio runs in the platform browser engine.
 */
const AudioBridge = forwardRef<AudioBridgeHandle, AudioBridgeProps>(
  function AudioBridge({ html, onMessage }, ref) {
    const webViewRef = useRef<WebView<{}>>(null);
    const readyRef = useRef(false);
    const queueRef = useRef<string[]>([]);
    const onMessageRef = useRef(onMessage);
    onMessageRef.current = onMessage;

    // A new document means a fresh page that has to boot again.
    useEffect(() => {
      readyRef.current = false;
    }, [html]);

    useImperativeHandle(
      ref,
      () => ({
        inject(script: string) {
          if (readyRef.current && webViewRef.current) {
            webViewRef.current.injectJavaScript(`${script};true;`);
          } else {
            queueRef.current.push(script);
          }
        },
      }),
      [],
    );

    const handleMessage = (event: WebViewMessageEvent) => {
      const message = parseBridgeMessage(event.nativeEvent.data);
      if (!message) return;
      if (message.type === READY_MESSAGE) {
        readyRef.current = true;
        const queued = queueRef.current.splice(0);
        queued.forEach((script) => webViewRef.current?.injectJavaScript(`${script};true;`));
        return;
      }
      onMessageRef.current(message);
    };

    return (
      <WebView
        ref={webViewRef}
        source={{ html, baseUrl: "http://localhost" }}
        style={styles.hidden}
        originWhitelist={["*"]}
        javaScriptEnabled
        domStorageEnabled
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        // iOS: the app-level microphone permission already covers this page.
        mediaCapturePermissionGrantType="grant"
        onMessage={handleMessage}
      />
    );
  },
);

const styles = StyleSheet.create({
  hidden: {
    position: "absolute",
    width: 1,
    height: 1,
    opacity: 0,
  },
});

export default AudioBridge;
