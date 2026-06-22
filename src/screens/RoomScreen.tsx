import React, { useEffect, useRef, useCallback, useState } from "react";
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ScrollView,
  Alert,
  ActivityIndicator,
} from "react-native";
import { WebView, WebViewMessageEvent } from "react-native-webview";
import { Audio } from "expo-av";
import { Ionicons } from "@expo/vector-icons";
import { Colors, Spacing, Typography } from "../theme/colors";
import { useApp } from "../context/AppContext";
import ScreenWrapper from "../components/ScreenWrapper";
import AudioVisualizer from "../components/AudioVisualizer";
import { getRoomWebRtcHtml } from "../utils/roomWebRtcHtml";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { RootStackParamList } from "../navigation/AppNavigator";
import { RoomParticipant } from "../types";

type RoomScreenProps = NativeStackScreenProps<RootStackParamList, "RoomScreen">;

interface ParticipantAvatarProps {
  participant: RoomParticipant;
  isSpeaker: boolean;
  isMe: boolean;
  size?: number;
}

function ParticipantAvatar({
  participant,
  isSpeaker,
  isMe,
  size = 72,
}: ParticipantAvatarProps) {
  return (
    <View style={styles.participantItem}>
      <View
        style={[
          styles.participantAvatar,
          { width: size, height: size, borderRadius: size / 2 },
          isSpeaker && styles.speakerAvatar,
          isMe && styles.meAvatar,
        ]}
      >
        <Text style={[styles.participantEmoji, { fontSize: size * 0.45 }]}>
          {participant.avatar}
        </Text>
        {isSpeaker && (
          <View style={styles.micBadge}>
            <Ionicons name="mic" size={10} color="#fff" />
          </View>
        )}
      </View>
      <Text style={styles.participantName} numberOfLines={1}>
        {isMe ? "Sen" : participant.name}
      </Text>
      <Text style={styles.participantProf} numberOfLines={1}>
        {participant.profession}
      </Text>
    </View>
  );
}

export default function RoomScreen({ navigation }: RoomScreenProps) {
  const {
    user,
    socketId,
    currentRoom,
    roomError,
    leaveVoiceRoom,
    requestStage,
    leaveStageSeat,
    approveHandRaise,
    emitRoomWebRTCSignal,
    subscribeRoomWebRTCSignals,
  } = useApp();

  const webViewRef = useRef<WebView>(null);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [audioReady, setAudioReady] = useState<boolean>(false);

  const mySocketId = socketId ?? "";

  const isSpeaker = currentRoom?.activeSpeakers?.some(
    (s) => s.id === mySocketId,
  );
  const isListener = currentRoom?.listeners?.some((l) => l.id === mySocketId);
  const isHost = currentRoom?.activeSpeakers?.[0]?.id === mySocketId;
  const hasRaisedHand = currentRoom?.handRaises?.some(
    (h) => h.id === mySocketId,
  );

  const forwardSignalToWebView = useCallback((payload: any) => {
    const script = `
      if (window.handleRoomSignal) {
        window.handleRoomSignal(${JSON.stringify(payload)});
      }
      true;
    `;
    webViewRef.current?.injectJavaScript(script);
  }, []);

  useEffect(() => {
    if (!currentRoom?.id) return undefined;
    return subscribeRoomWebRTCSignals(forwardSignalToWebView);
  }, [currentRoom?.id, subscribeRoomWebRTCSignals, forwardSignalToWebView]);

  useEffect(() => {
    if (!currentRoom?.activeSpeakers || !mySocketId) return;
    const speakersJson = JSON.stringify(currentRoom.activeSpeakers);
    const script = `
      if (window.updateSpeakers) {
        window.updateSpeakers(${speakersJson});
      }
      true;
    `;
    webViewRef.current?.injectJavaScript(script);
  }, [currentRoom?.activeSpeakers, mySocketId]);

  useEffect(() => {
    async function setupAudio() {
      try {
        const { status } = await Audio.requestPermissionsAsync();
        if (status !== "granted") {
          Alert.alert("Mikrofon İzni", "Konuşmak için mikrofon izni gerekli.");
          return;
        }
        await Audio.setAudioModeAsync({
          allowsRecordingIOS: true,
          playsInSilentModeIOS: true,
          playThroughEarpieceAndroid: false,
          shouldDuckAndroid: true,
        });
      } catch (err) {
        console.error("Room audio setup error:", err);
      }
    }
    setupAudio();
  }, []);

  useEffect(() => {
    const script = `if (window.setMuted) { window.setMuted(${isMuted}); } true;`;
    webViewRef.current?.injectJavaScript(script);
  }, [isMuted]);

  useEffect(() => {
    if (roomError) {
      Alert.alert("Oda Hatası", roomError, [
        { text: "Tamam", onPress: () => navigation.goBack() },
      ]);
    }
  }, [roomError, navigation]);

  const handleWebViewMessage = (event: WebViewMessageEvent) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data.type === "room-webrtc-signal") {
        emitRoomWebRTCSignal(data.roomId, data.targetId, data.signal);
      } else if (data.type === "room-audio-ready") {
        setAudioReady(true);
      } else if (data.type === "room-error") {
        console.error("Room WebRTC error:", data.message);
      }
    } catch (err) {
      console.error("Room WebView message error:", err);
    }
  };

  const handleLeave = () => {
    if (currentRoom) leaveVoiceRoom(currentRoom.id);
    navigation.goBack();
  };

  const handleStageAction = () => {
    if (!currentRoom) return;
    if (isSpeaker) {
      leaveStageSeat(currentRoom.id);
      setIsMuted(false);
    } else {
      requestStage(currentRoom.id);
    }
  };

  if (!currentRoom) {
    return (
      <ScreenWrapper edges={["top", "bottom", "left", "right"]}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={Colors.primary} />
          <Text style={styles.loadingText}>Odaya bağlanılıyor...</Text>
        </View>
      </ScreenWrapper>
    );
  }

  const htmlContent = getRoomWebRtcHtml(currentRoom.id, mySocketId);

  return (
    <ScreenWrapper
      edges={["top", "bottom", "left", "right"]}
      style={styles.container}
    >
      <WebView
        {...({
          ref: webViewRef,
          source: { html: htmlContent, baseUrl: "http://localhost" },
          style: styles.hiddenWebView,
          originWhitelist: ["*"],
          allowsInlineMediaPlayback: true,
          mediaPlaybackRequiresUserAction: false,
          javaScriptEnabled: true,
          onPermissionRequest: (event: any) => {
            event.nativeEvent.request.grant(
              event.nativeEvent.request.resources,
            );
          },
          onMessage: handleWebViewMessage,
        } as any)}
      />

      <View style={styles.topBar}>
        <TouchableOpacity style={styles.leaveBtn} onPress={handleLeave}>
          <Ionicons name="chevron-down" size={22} color={Colors.text} />
          <Text style={styles.leaveText}>Ayrıl</Text>
        </TouchableOpacity>
        <View style={styles.roomMeta}>
          <Text style={styles.topicLabel}>
            {currentRoom.topicEmoji} {currentRoom.topic}
          </Text>
          <Text style={styles.roomTitle} numberOfLines={2}>
            {currentRoom.title}
          </Text>
        </View>
        <View style={styles.countBadge}>
          <Ionicons name="people" size={14} color={Colors.primary} />
          <Text style={styles.countText}>{currentRoom.totalCount}</Text>
        </View>
      </View>

      <ScrollView
        style={styles.scrollArea}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.stageSection}>
          <View style={styles.sectionHeader}>
            <Ionicons name="mic" size={16} color={Colors.primary} />
            <Text style={styles.sectionTitle}>
              KÜRSÜ ({currentRoom.activeSpeakers.length}/8)
            </Text>
            {audioReady && isSpeaker && (
              <View style={styles.audioLivePill}>
                <AudioVisualizer
                  isActive={!isMuted}
                  color={Colors.success}
                  barCount={4}
                />
              </View>
            )}
          </View>

          <View style={styles.speakersGrid}>
            {currentRoom.activeSpeakers.map((speaker) => (
              <ParticipantAvatar
                key={speaker.id}
                participant={speaker}
                isSpeaker
                isMe={speaker.id === mySocketId}
              />
            ))}
            {currentRoom.activeSpeakers.length === 0 && (
              <Text style={styles.emptyStageText}>Kürsüde kimse yok</Text>
            )}
          </View>
        </View>

        {isHost && currentRoom.handRaises.length > 0 && (
          <View style={styles.handRaiseSection}>
            <Text style={styles.sectionTitle}>EL KALDIRANLAR</Text>
            {currentRoom.handRaises.map((person) => (
              <View key={person.id} style={styles.handRaiseRow}>
                <Text style={styles.handRaiseEmoji}>{person.avatar}</Text>
                <View style={styles.handRaiseInfo}>
                  <Text style={styles.handRaiseName}>{person.name}</Text>
                  <Text style={styles.handRaiseProf}>{person.profession}</Text>
                </View>
                <TouchableOpacity
                  style={styles.approveBtn}
                  onPress={() => approveHandRaise(currentRoom.id, person.id)}
                >
                  <Ionicons name="arrow-up-circle" size={18} color="#fff" />
                  <Text style={styles.approveBtnText}>Al</Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}

        <View style={styles.listenersSection}>
          <View style={styles.sectionHeader}>
            <Ionicons name="ear" size={16} color={Colors.textSecondary} />
            <Text style={styles.sectionTitle}>
              DİNLEYİCİLER ({currentRoom.listenersCount})
            </Text>
          </View>
          <View style={styles.listenersGrid}>
            {currentRoom.listeners.map((listener) => (
              <ParticipantAvatar
                key={listener.id}
                participant={listener}
                isSpeaker={false}
                isMe={listener.id === mySocketId}
                size={56}
              />
            ))}
            {currentRoom.listeners.length === 0 && (
              <Text style={styles.emptyListenersText}>Henüz dinleyici yok</Text>
            )}
          </View>
        </View>
      </ScrollView>

      <View style={styles.bottomBar}>
        {isSpeaker ? (
          <>
            <TouchableOpacity
              style={[styles.bottomBtn, isMuted && styles.bottomBtnActive]}
              onPress={() => setIsMuted(!isMuted)}
            >
              <Ionicons
                name={isMuted ? "mic-off" : "mic"}
                size={22}
                color={isMuted ? Colors.accent : Colors.text}
              />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.stageDownBtn}
              onPress={handleStageAction}
            >
              <Ionicons
                name="arrow-down-circle"
                size={20}
                color={Colors.warning}
              />
              <Text style={styles.stageDownText}>Kürsüden İn</Text>
            </TouchableOpacity>
          </>
        ) : (
          <TouchableOpacity
            style={[
              styles.raiseHandBtn,
              hasRaisedHand && styles.raiseHandBtnWaiting,
            ]}
            onPress={handleStageAction}
            disabled={hasRaisedHand}
          >
            <Ionicons
              name={hasRaisedHand ? "hourglass" : "hand-left"}
              size={22}
              color="#fff"
            />
            <Text style={styles.raiseHandText}>
              {hasRaisedHand ? "Onay Bekleniyor..." : "El Kaldır & Konuş"}
            </Text>
          </TouchableOpacity>
        )}

        <View style={styles.roleBadge}>
          <Text style={styles.roleText}>
            {isSpeaker ? "🎙️ Konuşmacı" : isListener ? "👂 Dinleyici" : "..."}
          </Text>
        </View>
      </View>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: Spacing.lg,
  },
  hiddenWebView: {
    width: 0,
    height: 0,
    position: "absolute",
    opacity: 0,
  },
  loadingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: {
    color: Colors.primary,
    fontWeight: "600",
  },
  topBar: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: Spacing.md,
    gap: Spacing.sm,
  },
  leaveBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.surface,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 2,
  },
  leaveText: {
    color: Colors.text,
    fontSize: 13,
    fontWeight: "600",
  },
  roomMeta: {
    flex: 1,
  },
  topicLabel: {
    color: Colors.textSecondary,
    fontSize: 11,
    fontWeight: "600",
    marginBottom: 2,
  },
  roomTitle: {
    ...Typography.h3,
    fontSize: 16,
    lineHeight: 22,
  },
  countBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.primaryGlow,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 4,
    borderWidth: 1,
    borderColor: "rgba(139, 92, 246, 0.3)",
  },
  countText: {
    color: Colors.primary,
    fontSize: 13,
    fontWeight: "700",
  },
  scrollArea: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: Spacing.md,
  },
  stageSection: {
    backgroundColor: Colors.surface,
    borderRadius: 24,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: Spacing.md,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: Spacing.md,
  },
  sectionTitle: {
    fontSize: 10,
    fontWeight: "700",
    color: Colors.textSecondary,
    letterSpacing: 1.2,
    flex: 1,
  },
  audioLivePill: {
    width: 48,
    height: 20,
  },
  speakersGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.md,
    justifyContent: "flex-start",
  },
  participantItem: {
    alignItems: "center",
    width: 80,
  },
  participantAvatar: {
    backgroundColor: Colors.surfaceElevated,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    borderColor: Colors.border,
    marginBottom: 6,
  },
  speakerAvatar: {
    borderColor: Colors.primary,
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
  },
  meAvatar: {
    borderColor: Colors.accent,
  },
  micBadge: {
    position: "absolute",
    bottom: -2,
    right: -2,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: Colors.primary,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    borderColor: Colors.surface,
  },
  participantEmoji: {
    fontSize: 32,
  },
  participantName: {
    color: Colors.text,
    fontSize: 11,
    fontWeight: "700",
    textAlign: "center",
    maxWidth: 80,
  },
  participantProf: {
    color: Colors.textMuted,
    fontSize: 9,
    textAlign: "center",
    maxWidth: 80,
  },
  emptyStageText: {
    color: Colors.textMuted,
    fontSize: 13,
    fontStyle: "italic",
  },
  handRaiseSection: {
    backgroundColor: Colors.surface,
    borderRadius: 20,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: Spacing.md,
  },
  handRaiseRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
    gap: Spacing.sm,
  },
  handRaiseEmoji: {
    fontSize: 24,
  },
  handRaiseInfo: {
    flex: 1,
  },
  handRaiseName: {
    color: Colors.text,
    fontSize: 14,
    fontWeight: "600",
  },
  handRaiseProf: {
    color: Colors.textSecondary,
    fontSize: 11,
  },
  approveBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.primary,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 4,
  },
  approveBtnText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "700",
  },
  listenersSection: {
    backgroundColor: Colors.surface,
    borderRadius: 24,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  listenersGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.sm,
  },
  emptyListenersText: {
    color: Colors.textMuted,
    fontSize: 13,
    fontStyle: "italic",
  },
  bottomBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.xs,
  },
  bottomBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: Colors.surface,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: Colors.border,
  },
  bottomBtnActive: {
    borderColor: Colors.accent,
    backgroundColor: Colors.surfaceElevated,
  },
  stageDownBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Colors.surface,
    borderRadius: 16,
    paddingVertical: 14,
    gap: 6,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  stageDownText: {
    color: Colors.warning,
    fontSize: 14,
    fontWeight: "700",
  },
  raiseHandBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Colors.primary,
    borderRadius: 16,
    paddingVertical: 16,
    gap: 8,
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 6,
  },
  raiseHandBtnWaiting: {
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.border,
    shadowOpacity: 0,
    elevation: 0,
  },
  raiseHandText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "700",
  },
  roleBadge: {
    backgroundColor: Colors.surfaceElevated,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  roleText: {
    color: Colors.textSecondary,
    fontSize: 11,
    fontWeight: "600",
  },
});
