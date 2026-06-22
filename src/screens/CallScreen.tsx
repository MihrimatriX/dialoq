import React, { useState, useEffect, useRef, useCallback } from "react";
import { StyleSheet, Text, View, TouchableOpacity, Alert } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { WebView, WebViewMessageEvent } from "react-native-webview";
import { Audio } from "expo-av";
import { Colors, Spacing, Typography } from "../theme/colors";
import { useApp } from "../context/AppContext";
import AudioVisualizer from "../components/AudioVisualizer";
import ScreenWrapper from "../components/ScreenWrapper";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { RootStackParamList } from "../navigation/AppNavigator";

type CallScreenProps = NativeStackScreenProps<RootStackParamList, "CallScreen">;

const getCallHtml = (
  roomId: string | null,
  partnerId: string | undefined,
  isInitiator: boolean | undefined,
): string => `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Vadiden Connection</title>
  <style>
    body { background: #090A10; color: #fff; font-family: sans-serif; text-align: center; padding: 20px; margin: 0; }
    #status { font-weight: bold; color: #8B5CF6; font-size: 13px; }
  </style>
</head>
<body>
  <div id="status">Başlatılıyor...</div>
  <audio id="remoteAudio" autoplay playsinline></audio>

  <script>
    const roomId = "${roomId}";
    const partnerId = "${partnerId}";
    const isInitiator = ${isInitiator};

    const statusEl = document.getElementById('status');
    const rtcConfig = {
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' }
      ]
    };

    let localStream;
    let pc;
    let isMuted = false;
    let hasStartedNegotiation = false;
    let pendingCandidates = [];

    async function flushCandidates() {
      const queued = pendingCandidates.splice(0);
      for (const candidate of queued) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (err) {
          console.warn('Queued ICE candidate skipped:', err.message);
        }
      }
    }

    async function addCandidateSafe(candidate) {
      if (!candidate) return;
      if (!pc.remoteDescription) {
        pendingCandidates.push(candidate);
        return;
      }
      await pc.addIceCandidate(new RTCIceCandidate(candidate));
    }

    async function setRemoteDescriptionSafe(description) {
      await pc.setRemoteDescription(new RTCSessionDescription(description));
      await flushCandidates();
    }

    function post(type, payload = {}) {
      window.ReactNativeWebView.postMessage(JSON.stringify({ type, ...payload }));
    }

    function setStatus(text) {
      statusEl.innerText = text;
    }

    window.setMuted = (muted) => {
      isMuted = muted;
      if (localStream) {
        localStream.getAudioTracks().forEach(track => { track.enabled = !muted; });
      }
    };

    window.handleRemoteSignal = async ({ signal }) => {
      try {
        if (signal.type === 'ready') {
          if (isInitiator && !hasStartedNegotiation) {
            hasStartedNegotiation = true;
            setStatus('Bağlantı başlatılıyor...');
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            post('webrtc-signal', {
              callRoomId: roomId,
              targetId: partnerId,
              signal: { type: 'offer', sdp: offer }
            });
          } else if (!isInitiator) {
            post('webrtc-signal', {
              callRoomId: roomId,
              targetId: partnerId,
              signal: { type: 'ready' }
            });
          }
        } else if (signal.type === 'offer') {
          await setRemoteDescriptionSafe(signal.sdp);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          post('webrtc-signal', {
            callRoomId: roomId,
            targetId: partnerId,
            signal: { type: 'answer', sdp: answer }
          });
        } else if (signal.type === 'answer') {
          await setRemoteDescriptionSafe(signal.sdp);
        } else if (signal.type === 'candidate') {
          await addCandidateSafe(signal.candidate);
        }
      } catch (err) {
        console.error('Signal handling error:', err);
        post('webrtc-error', { message: err.message });
      }
    };

    async function init() {
      try {
        setStatus('Mikrofon açılıyor...');
        localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });

        pc = new RTCPeerConnection(rtcConfig);
        localStream.getTracks().forEach(track => pc.addTrack(track, localStream));

        pc.onicecandidate = (e) => {
          if (e.candidate) {
            post('webrtc-signal', {
              callRoomId: roomId,
              targetId: partnerId,
              signal: { type: 'candidate', candidate: e.candidate }
            });
          }
        };

        pc.ontrack = (e) => {
          setStatus('Ses bağlantısı kuruldu');
          const remoteAudio = document.getElementById('remoteAudio');
          remoteAudio.srcObject = e.streams[0];
          remoteAudio.play().catch(err => console.error('Audio play failed:', err));
          post('audio-connected');
        };

        pc.onconnectionstatechange = () => {
          if (pc.connectionState === 'connected') {
            post('audio-connected');
          } else if (pc.connectionState === 'failed') {
            post('webrtc-error', { message: 'Bağlantı başarısız oldu' });
          }
        };

        setStatus('Sinyal bekleniyor...');
        post('webrtc-ready');
        post('webrtc-signal', {
          callRoomId: roomId,
          targetId: partnerId,
          signal: { type: 'ready' }
        });
      } catch (err) {
        setStatus('Hata: ' + err.message);
        post('webrtc-error', { message: err.message });
      }
    }

    init();
  </script>
</body>
</html>
`;

export default function CallScreen({ navigation }: CallScreenProps) {
  const {
    callState,
    endMatchCall,
    extendMatchCall,
    sendFriendRequest,
    toggleMuteState,
    setCallState,
    emitWebRTCSignal,
    subscribeWebRTCSignals,
    setAudioConnected,
    resetCallState,
  } = useApp();

  const {
    callRoomId,
    partner,
    timeLeft,
    isMuted,
    partnerMuted,
    status,
    friendStatus,
    partnerId,
    isInitiator,
    audioConnected,
  } = callState;

  const [isSpeakerOn, setIsSpeakerOn] = useState<boolean>(true);
  const webViewRef = useRef<WebView>(null);

  const forwardSignalToWebView = useCallback((payload: any) => {
    const script = `
      if (window.handleRemoteSignal) {
        window.handleRemoteSignal(${JSON.stringify(payload)});
      }
      true;
    `;
    webViewRef.current?.injectJavaScript(script);
  }, []);

  useEffect(() => {
    if (!callRoomId) return undefined;
    return subscribeWebRTCSignals(forwardSignalToWebView);
  }, [callRoomId, subscribeWebRTCSignals, forwardSignalToWebView]);

  useEffect(() => {
    async function setupAudio() {
      try {
        const { status: audioStatus } = await Audio.requestPermissionsAsync();
        if (audioStatus !== "granted") {
          Alert.alert(
            "Mikrofon İzni Gerekli",
            "Görüşme yapabilmeniz için uygulamanın cihaz mikrofonuna erişimi olmalıdır.",
            [{ text: "Tamam" }],
          );
          return;
        }

        await Audio.setAudioModeAsync({
          allowsRecordingIOS: true,
          playsInSilentModeIOS: true,
          playThroughEarpieceAndroid: !isSpeakerOn,
          shouldDuckAndroid: true,
          staysActiveInBackground: false,
        });
      } catch (err) {
        console.error("Audio setup error:", err);
      }
    }
    setupAudio();
  }, [isSpeakerOn]);

  useEffect(() => {
    const script = `if (window.setMuted) { window.setMuted(${isMuted}); } true;`;
    webViewRef.current?.injectJavaScript(script);
  }, [isMuted]);

  useEffect(() => {
    if (status === "ended") {
      Alert.alert(
        "Görüşme Sonlandı",
        "Görüşme bitti ya da karşı taraf ayrıldı.",
        [
          {
            text: "Tamam",
            onPress: () => {
              resetCallState();
              navigation.goBack();
            },
          },
        ],
      );
      return undefined;
    }

    if (timeLeft <= 0 && status === "connected") {
      if (callRoomId) endMatchCall(callRoomId);
      Alert.alert("Süre Bitti", "Görüşme süresi sona erdi.", [
        {
          text: "Tamam",
          onPress: () => {
            resetCallState();
            navigation.goBack();
          },
        },
      ]);
      return undefined;
    }

    const timerInterval = setInterval(() => {
      if (timeLeft > 0 && status === "connected") {
        setCallState((prev) => ({
          ...prev,
          timeLeft: prev.timeLeft - 1,
        }));
      }
    }, 1000);

    return () => clearInterval(timerInterval);
  }, [
    timeLeft,
    status,
    callRoomId,
    endMatchCall,
    navigation,
    setCallState,
    resetCallState,
  ]);

  const handleWebViewMessage = (event: WebViewMessageEvent) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);

      if (data.type === "webrtc-signal") {
        emitWebRTCSignal(data.callRoomId, data.targetId, data.signal);
      } else if (data.type === "audio-connected") {
        setAudioConnected(true);
      } else if (data.type === "webrtc-error") {
        console.error("WebRTC error:", data.message);
      }
    } catch (err) {
      console.error("WebView message parse error:", err);
    }
  };

  const handleEndCall = () => {
    if (callRoomId) endMatchCall(callRoomId);
    resetCallState();
    navigation.goBack();
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins < 10 ? "0" : ""}${mins}:${secs < 10 ? "0" : ""}${secs}`;
  };

  if (!partner) {
    return (
      <ScreenWrapper edges={["top", "bottom", "left", "right"]}>
        <View style={styles.connectingContainer}>
          <Text style={styles.connectingText}>Bağlantı bekleniyor...</Text>
        </View>
      </ScreenWrapper>
    );
  }

  const htmlContent = getCallHtml(callRoomId, partnerId, isInitiator);
  const connectionLabel = audioConnected
    ? "Canlı ses bağlantısı"
    : "Ses hattı kuruluyor...";

  return (
    <ScreenWrapper
      edges={["top", "bottom", "left", "right"]}
      style={styles.container}
    >
      <View style={styles.glowOrb} />
      <View style={styles.glowOrbSecondary} />

      <WebView
        {...({
          ref: webViewRef,
          source: { html: htmlContent, baseUrl: "http://localhost" },
          style: styles.hiddenWebView,
          originWhitelist: ["*"],
          allowsInlineMediaPlayback: true,
          mediaPlaybackRequiresUserAction: false,
          domStorageEnabled: true,
          javaScriptEnabled: true,
          onPermissionRequest: (event: any) => {
            event.nativeEvent.request.grant(
              event.nativeEvent.request.resources,
            );
          },
          onMessage: handleWebViewMessage,
        } as any)}
      />

      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={handleEndCall}>
          <Ionicons name="close" size={24} color={Colors.text} />
        </TouchableOpacity>
        <Text style={styles.callType}>Bire Bir Eşleşme</Text>
        <View style={styles.headerRightSpacer} />
      </View>

      <View style={styles.profileSection}>
        <View style={styles.avatarBorder}>
          <LinearGradient
            colors={Colors.gradients.primary}
            style={styles.avatarGradient}
          >
            <Text style={styles.avatarEmoji}>{partner.avatar || "✨"}</Text>
          </LinearGradient>
          {audioConnected && (
            <View style={styles.liveBadge}>
              <View style={styles.liveDot} />
              <Text style={styles.liveText}>CANLI</Text>
            </View>
          )}
        </View>

        <Text style={[Typography.h2, styles.nameText]}>{partner.name}</Text>
        <View style={styles.professionBadge}>
          <Text style={styles.professionText}>{partner.profession}</Text>
        </View>
        <Text style={styles.bioText} numberOfLines={2}>
          "{partner.bio}"
        </Text>
      </View>

      <View style={styles.timerSection}>
        <View
          style={[
            styles.connectionPill,
            audioConnected && styles.connectionPillActive,
          ]}
        >
          <Ionicons
            name={audioConnected ? "radio" : "hourglass-outline"}
            size={14}
            color={audioConnected ? Colors.success : Colors.warning}
          />
          <Text
            style={[
              styles.connectionText,
              audioConnected && styles.connectionTextActive,
            ]}
          >
            {connectionLabel}
          </Text>
        </View>

        {status === "connected" ? (
          <>
            <Text style={styles.timerLabel}>KALAN SÜRE</Text>
            <Text style={styles.timerText}>{formatTime(timeLeft)}</Text>
            <AudioVisualizer
              isActive={audioConnected && !partnerMuted}
              color={Colors.accent}
            />
            {partnerMuted && (
              <Text style={styles.partnerMuteText}>
                Karşı tarafın mikrofonu kapalı
              </Text>
            )}
          </>
        ) : (
          <View style={styles.connectingInner}>
            <AudioVisualizer isActive color={Colors.primary} />
          </View>
        )}
      </View>

      <View style={styles.controlsSection}>
        <View style={styles.actionButtonsRow}>
          <TouchableOpacity
            style={[styles.actionBtn, styles.extendBtn]}
            onPress={() => callRoomId && extendMatchCall(callRoomId)}
            disabled={!audioConnected}
          >
            <Ionicons name="time-outline" size={20} color="#fff" />
            <Text style={styles.actionBtnText}>+30 sn</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.actionBtn,
              friendStatus === "added"
                ? styles.friendAddedBtn
                : styles.friendBtn,
            ]}
            onPress={() => callRoomId && sendFriendRequest(callRoomId)}
            disabled={
              !audioConnected ||
              friendStatus === "requested" ||
              friendStatus === "added"
            }
          >
            <Ionicons
              name={
                friendStatus === "added" ? "checkmark-circle" : "person-add"
              }
              size={20}
              color="#fff"
            />
            <Text style={styles.actionBtnText}>
              {friendStatus === "none" && "Arkadaş Ekle"}
              {friendStatus === "requested" && "Gönderildi"}
              {friendStatus === "received" && "Kabul Et"}
              {friendStatus === "added" && "Arkadaş"}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.mediaControlsRow}>
          <TouchableOpacity
            style={[styles.mediaBtn, isMuted && styles.mediaBtnActive]}
            onPress={() => callRoomId && toggleMuteState(callRoomId, !isMuted)}
          >
            <Ionicons
              name={isMuted ? "mic-off" : "mic"}
              size={24}
              color={isMuted ? Colors.accent : Colors.text}
            />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.mediaBtn, styles.hangUpBtn]}
            onPress={handleEndCall}
          >
            <Ionicons
              name="call"
              size={28}
              color="#fff"
              style={styles.hangUpIcon}
            />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.mediaBtn, !isSpeakerOn && styles.mediaBtnActive]}
            onPress={() => setIsSpeakerOn(!isSpeakerOn)}
          >
            <Ionicons
              name={isSpeakerOn ? "volume-high" : "volume-mute"}
              size={24}
              color={!isSpeakerOn ? Colors.accent : Colors.text}
            />
          </TouchableOpacity>
        </View>
      </View>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: Spacing.lg,
    justifyContent: "space-between",
  },
  hiddenWebView: {
    width: 0,
    height: 0,
    position: "absolute",
    opacity: 0,
  },
  glowOrb: {
    position: "absolute",
    top: "20%",
    left: "10%",
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: Colors.accentGlow,
    opacity: 0.8,
    zIndex: 0,
  },
  glowOrbSecondary: {
    position: "absolute",
    bottom: "18%",
    right: "-10%",
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: Colors.primaryGlow,
    opacity: 0.6,
    zIndex: 0,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: Spacing.sm,
    zIndex: 1,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.surface,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: Colors.border,
  },
  callType: {
    ...Typography.bodySecondary,
    fontWeight: "700",
    color: Colors.textSecondary,
    letterSpacing: 1,
  },
  headerRightSpacer: {
    width: 44,
  },
  profileSection: {
    alignItems: "center",
    marginTop: Spacing.md,
    zIndex: 1,
  },
  avatarBorder: {
    width: 130,
    height: 130,
    borderRadius: 65,
    padding: 3,
    backgroundColor: Colors.border,
    marginBottom: Spacing.md,
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 16,
  },
  avatarGradient: {
    width: "100%",
    height: "100%",
    borderRadius: 65,
    justifyContent: "center",
    alignItems: "center",
  },
  avatarEmoji: {
    fontSize: 60,
  },
  liveBadge: {
    position: "absolute",
    bottom: -6,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.surfaceElevated,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: Colors.success,
    gap: 4,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.success,
  },
  liveText: {
    color: Colors.success,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
  },
  nameText: {
    fontSize: 26,
    marginBottom: Spacing.xs,
  },
  professionBadge: {
    backgroundColor: Colors.surfaceElevated,
    borderRadius: 10,
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: Spacing.md,
  },
  professionText: {
    color: Colors.primary,
    fontSize: 13,
    fontWeight: "700",
  },
  bioText: {
    ...Typography.bodySecondary,
    textAlign: "center",
    fontStyle: "italic",
    paddingHorizontal: Spacing.xl,
    lineHeight: 18,
  },
  timerSection: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: 130,
    zIndex: 1,
  },
  connectionPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: Colors.surface,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: Spacing.md,
  },
  connectionPillActive: {
    borderColor: "rgba(16, 185, 129, 0.4)",
    backgroundColor: "rgba(16, 185, 129, 0.1)",
  },
  connectionText: {
    color: Colors.warning,
    fontSize: 12,
    fontWeight: "600",
  },
  connectionTextActive: {
    color: Colors.success,
  },
  timerLabel: {
    fontSize: 10,
    fontWeight: "700",
    color: Colors.textSecondary,
    letterSpacing: 1.5,
    marginBottom: 4,
  },
  timerText: {
    fontSize: 36,
    fontWeight: "800",
    color: Colors.text,
    fontVariant: ["tabular-nums"],
    marginBottom: Spacing.sm,
  },
  partnerMuteText: {
    fontSize: 11,
    color: Colors.accent,
    fontWeight: "600",
    marginTop: 4,
  },
  connectingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  connectingInner: {
    alignItems: "center",
    justifyContent: "center",
  },
  connectingText: {
    ...Typography.bodySecondary,
    fontWeight: "600",
    color: Colors.primary,
  },
  controlsSection: {
    zIndex: 1,
    paddingBottom: Spacing.sm,
  },
  actionButtonsRow: {
    flexDirection: "row",
    justifyContent: "center",
    gap: Spacing.md,
    marginBottom: Spacing.lg,
  },
  actionBtn: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: Spacing.md,
    borderRadius: 14,
    gap: 6,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 3,
  },
  extendBtn: {
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  friendBtn: {
    backgroundColor: Colors.primary,
  },
  friendAddedBtn: {
    backgroundColor: Colors.success,
  },
  actionBtnText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "700",
  },
  mediaControlsRow: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: Spacing.xl,
  },
  mediaBtn: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Colors.surface,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: Colors.border,
  },
  mediaBtnActive: {
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.accent,
  },
  hangUpBtn: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: Colors.error,
    borderColor: "transparent",
    shadowColor: Colors.error,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 6,
  },
  hangUpIcon: {
    transform: [{ rotate: "135deg" }],
  },
});
