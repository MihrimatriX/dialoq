import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { StyleSheet, Text, View, TouchableOpacity } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { Colors, Spacing, Typography } from "../theme/colors";
import { setupVoiceAudioSession } from "../utils/callAudioSession";
import { getCallWebRtcHtml } from "../utils/callWebRtcHtml";
import { showAlert } from "../utils/alert";
import { useApp } from "../context/AppContext";
import AudioVisualizer from "../components/AudioVisualizer";
import AudioBridge from "../components/AudioBridge";
import { AudioBridgeHandle, toScriptLiteral } from "../components/AudioBridge.types";
import ScreenWrapper from "../components/ScreenWrapper";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { RootStackParamList } from "../navigation/AppNavigator";
import { CallEndReason } from "../types";

type CallScreenProps = NativeStackScreenProps<RootStackParamList, "CallScreen">;

/** Give up if the audio link is not up by then (blocked NAT, no TURN, ...). */
const CONNECT_TIMEOUT_MS = 25_000;

const END_MESSAGES: Record<Exclude<CallEndReason, "self">, [string, string]> = {
  partnerLeft: ["Görüşme Sonlandı", "Karşı taraf görüşmeden ayrıldı."],
  timeout: ["Süre Bitti", "Görüşme süresi sona erdi."],
  connectionLost: ["Bağlantı Koptu", "Sunucuyla bağlantı kesildi, görüşme sonlandırıldı."],
  failed: [
    "Ses Bağlantısı Kurulamadı",
    "Ağınız doğrudan ses bağlantısına izin vermiyor olabilir. Farklı bir ağda tekrar deneyin.",
  ],
};

const formatTime = (seconds: number) => {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins < 10 ? "0" : ""}${mins}:${secs < 10 ? "0" : ""}${secs}`;
};

export default function CallScreen({ navigation }: CallScreenProps) {
  const {
    callState,
    endMatchCall,
    extendMatchCall,
    sendFriendRequest,
    toggleMuteState,
    reportAndBlockPartner,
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
    endReason,
    friendStatus,
    partnerId,
    isInitiator,
    audioConnected,
  } = callState;

  const [isSpeakerOn, setIsSpeakerOn] = useState<boolean>(true);
  const [micError, setMicError] = useState<string | null>(null);
  const bridgeRef = useRef<AudioBridgeHandle>(null);
  const endAlertShownRef = useRef(false);

  // Latest call identity for the unmount cleanup below.
  const liveCallRef = useRef<{ id: string | null; active: boolean }>({ id: null, active: false });
  liveCallRef.current = { id: callRoomId, active: Boolean(callRoomId) && status !== "ended" };

  const html = useMemo(
    () =>
      callRoomId && partnerId
        ? getCallWebRtcHtml({ callRoomId, partnerId, isInitiator: Boolean(isInitiator) })
        : null,
    [callRoomId, partnerId, isInitiator],
  );

  // Leaving the screen any other way than the hang-up button (Android back,
  // gestures, app navigation) must still end the call for the partner.
  useEffect(
    () => () => {
      const { id, active } = liveCallRef.current;
      if (id && active) endMatchCall(id);
      resetCallState();
    },
    [endMatchCall, resetCallState],
  );

  useEffect(() => {
    if (!callRoomId) return undefined;
    return subscribeWebRTCSignals((payload) => {
      bridgeRef.current?.inject(`window.handleRemoteSignal(${toScriptLiteral(payload)})`);
    });
  }, [callRoomId, subscribeWebRTCSignals]);

  useEffect(() => {
    setupVoiceAudioSession({ routeThroughEarpiece: !isSpeakerOn }).catch((err) =>
      console.warn("Audio setup error:", err),
    );
  }, [isSpeakerOn]);

  useEffect(() => {
    bridgeRef.current?.inject(`window.setMuted(${isMuted ? "true" : "false"})`);
  }, [isMuted]);

  // Countdown runs only while audio is live.
  useEffect(() => {
    if (status !== "connected") return undefined;
    const interval = setInterval(() => {
      setCallState((prev) =>
        prev.status === "connected" && prev.timeLeft > 0
          ? { ...prev, timeLeft: prev.timeLeft - 1 }
          : prev,
      );
    }, 1000);
    return () => clearInterval(interval);
  }, [status, setCallState]);

  useEffect(() => {
    if (status === "connected" && timeLeft <= 0 && callRoomId) {
      endMatchCall(callRoomId, "timeout");
    }
  }, [status, timeLeft, callRoomId, endMatchCall]);

  useEffect(() => {
    if (status !== "connecting" || audioConnected || !callRoomId) return undefined;
    const timer = setTimeout(() => endMatchCall(callRoomId, "failed"), CONNECT_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [status, audioConnected, callRoomId, endMatchCall]);

  // Exactly one dialog per call, whatever ended it.
  useEffect(() => {
    if (status !== "ended" || endAlertShownRef.current) return;
    endAlertShownRef.current = true;
    if (!endReason || endReason === "self") return;
    const [title, message] = END_MESSAGES[endReason];
    showAlert(title, message, [
      {
        text: "Tamam",
        onPress: () => {
          if (navigation.canGoBack()) navigation.goBack();
        },
      },
    ]);
  }, [status, endReason, navigation]);

  const handleBridgeMessage = useCallback(
    (message: { type: string; [key: string]: any }) => {
      switch (message.type) {
        case "webrtc-signal":
          emitWebRTCSignal(message.callRoomId, message.targetId, message.signal);
          break;
        case "audio-connected":
          setAudioConnected(true);
          break;
        case "audio-disconnected":
          setAudioConnected(false);
          break;
        case "audio-failed":
          if (callRoomId) endMatchCall(callRoomId, "failed");
          break;
        case "mic-error":
          setMicError(message.message || "Mikrofon kullanılamıyor");
          break;
        case "webrtc-error":
          console.warn("WebRTC error:", message.message);
          break;
      }
    },
    [callRoomId, emitWebRTCSignal, endMatchCall, setAudioConnected],
  );

  const handleEndCall = () => {
    if (callRoomId) endMatchCall(callRoomId);
    if (navigation.canGoBack()) navigation.goBack();
  };

  const handleReport = () => {
    if (!partner || !callRoomId) return;
    showAlert(
      "Şikayet Et ve Engelle",
      `${partner.name} şikayet edilip engellensin mi? Görüşme sonlanır ve bir daha eşleşmezsiniz.`,
      [
        { text: "Vazgeç", style: "cancel" },
        {
          text: "Şikayet Et",
          style: "destructive",
          onPress: () => {
            reportAndBlockPartner(callRoomId, partner);
            if (navigation.isFocused() && navigation.canGoBack()) navigation.goBack();
          },
        },
      ],
    );
  };

  if (!partner || !callRoomId || !html) {
    return (
      <ScreenWrapper edges={["top", "bottom", "left", "right"]}>
        <View style={styles.connectingContainer}>
          <Text style={styles.connectingText}>Aktif görüşme yok</Text>
          <TouchableOpacity style={styles.fallbackBtn} onPress={handleEndCall}>
            <Text style={styles.fallbackBtnText}>Geri Dön</Text>
          </TouchableOpacity>
        </View>
      </ScreenWrapper>
    );
  }

  const connectionLabel = audioConnected
    ? "Canlı ses bağlantısı"
    : status === "connected"
      ? "Bağlantı zayıf, yeniden bağlanıyor..."
      : "Ses hattı kuruluyor...";
  const callActive = status !== "ended";

  return (
    <ScreenWrapper edges={["top", "bottom", "left", "right"]} style={styles.container}>
      <View style={styles.glowOrb} />
      <View style={styles.glowOrbSecondary} />

      <AudioBridge ref={bridgeRef} html={html} onMessage={handleBridgeMessage} />

      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={handleEndCall}
          accessibilityLabel="Görüşmeyi kapat"
        >
          <Ionicons name="close" size={24} color={Colors.text} />
        </TouchableOpacity>
        <Text style={styles.callType}>Bire Bir Eşleşme</Text>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={handleReport}
          accessibilityLabel="Şikayet et ve engelle"
        >
          <Ionicons name="flag-outline" size={20} color={Colors.textSecondary} />
        </TouchableOpacity>
      </View>

      <View style={styles.profileSection}>
        <View style={styles.avatarBorder}>
          <LinearGradient colors={Colors.gradients.primary} style={styles.avatarGradient}>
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
        {!!partner.bio && (
          <Text style={styles.bioText} numberOfLines={2}>
            "{partner.bio}"
          </Text>
        )}
      </View>

      <View style={styles.timerSection}>
        <View style={[styles.connectionPill, audioConnected && styles.connectionPillActive]}>
          <Ionicons
            name={audioConnected ? "radio" : "hourglass-outline"}
            size={14}
            color={audioConnected ? Colors.success : Colors.warning}
          />
          <Text style={[styles.connectionText, audioConnected && styles.connectionTextActive]}>
            {connectionLabel}
          </Text>
        </View>

        {status === "connected" ? (
          <>
            <Text style={styles.timerLabel}>KALAN SÜRE</Text>
            <Text style={styles.timerText}>{formatTime(timeLeft)}</Text>
            <AudioVisualizer isActive={audioConnected && !partnerMuted} color={Colors.accent} />
            {partnerMuted && (
              <Text style={styles.partnerMuteText}>Karşı tarafın mikrofonu kapalı</Text>
            )}
          </>
        ) : (
          <View style={styles.connectingInner}>
            <AudioVisualizer isActive={callActive} color={Colors.primary} />
          </View>
        )}

        {micError && (
          <Text style={styles.micErrorText}>
            Mikrofonun açılamadı — karşı tarafı duyabilirsin ama o seni duyamaz.
          </Text>
        )}
      </View>

      <View style={styles.controlsSection}>
        <View style={styles.actionButtonsRow}>
          <TouchableOpacity
            style={[styles.actionBtn, styles.extendBtn, !audioConnected && styles.actionBtnDisabled]}
            onPress={() => extendMatchCall(callRoomId)}
            disabled={!audioConnected}
          >
            <Ionicons name="time-outline" size={20} color="#fff" />
            <Text style={styles.actionBtnText}>+30 sn</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.actionBtn,
              friendStatus === "added" ? styles.friendAddedBtn : styles.friendBtn,
              !audioConnected && friendStatus !== "added" && styles.actionBtnDisabled,
            ]}
            onPress={() => sendFriendRequest(callRoomId)}
            disabled={!audioConnected || friendStatus === "requested" || friendStatus === "added"}
          >
            <Ionicons
              name={friendStatus === "added" ? "checkmark-circle" : "person-add"}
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
            onPress={() => toggleMuteState(callRoomId, !isMuted)}
            accessibilityLabel={isMuted ? "Mikrofonu aç" : "Mikrofonu kapat"}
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
            accessibilityLabel="Görüşmeyi bitir"
          >
            <Ionicons name="call" size={28} color="#fff" style={styles.hangUpIcon} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.mediaBtn, !isSpeakerOn && styles.mediaBtnActive]}
            onPress={() => setIsSpeakerOn(!isSpeakerOn)}
            accessibilityLabel={isSpeakerOn ? "Ahizeye geç" : "Hoparlöre geç"}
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
  fallbackBtn: {
    marginTop: Spacing.lg,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderRadius: 14,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  fallbackBtnText: {
    color: Colors.text,
    fontWeight: "700",
  },
  micErrorText: {
    marginTop: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    textAlign: "center",
    fontSize: 12,
    color: Colors.warning,
    fontWeight: "600",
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
  actionBtnDisabled: {
    opacity: 0.45,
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
