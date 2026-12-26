import React, { useEffect, useRef, useCallback, useMemo, useState } from "react";
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Modal,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Colors, Spacing, Typography } from "../theme/colors";
import { setupVoiceAudioSession } from "../utils/callAudioSession";
import { showAlert } from "../utils/alert";
import { useApp } from "../context/AppContext";
import ScreenWrapper from "../components/ScreenWrapper";
import AudioVisualizer from "../components/AudioVisualizer";
import AudioBridge from "../components/AudioBridge";
import { AudioBridgeHandle, toScriptLiteral } from "../components/AudioBridge.types";
import { getRoomWebRtcHtml } from "../utils/roomWebRtcHtml";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { RootStackParamList } from "../navigation/AppNavigator";
import { RoomParticipant } from "../types";

type RoomScreenProps = NativeStackScreenProps<RootStackParamList, "RoomScreen">;

const DEFAULT_MAX_SPEAKERS = 8;

interface ParticipantAvatarProps {
  participant: RoomParticipant;
  isSpeaker: boolean;
  isMe: boolean;
  isModerator?: boolean;
  handRaised?: boolean;
  size?: number;
  /** Set only for people the moderator can manage. */
  onPress?: () => void;
}

function ParticipantAvatar({
  participant,
  isSpeaker,
  isMe,
  isModerator = false,
  handRaised = false,
  size = 72,
  onPress,
}: ParticipantAvatarProps) {
  return (
    <TouchableOpacity
      style={styles.participantItem}
      onPress={onPress}
      disabled={!onPress}
      accessibilityLabel={onPress ? `${participant.name} kişisini yönet` : undefined}
    >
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
            <Ionicons name={isModerator ? "star" : "mic"} size={10} color="#fff" />
          </View>
        )}
        {handRaised && (
          <View style={[styles.micBadge, styles.handBadge]}>
            <Text style={styles.handBadgeText}>✋</Text>
          </View>
        )}
      </View>
      <Text style={styles.participantName} numberOfLines={1}>
        {isMe ? "Sen" : participant.name}
      </Text>
      <Text style={styles.participantProf} numberOfLines={1}>
        {isModerator ? "Moderatör" : participant.profession}
      </Text>
    </TouchableOpacity>
  );
}

export default function RoomScreen({ navigation }: RoomScreenProps) {
  const {
    socketId,
    currentRoom,
    roomError,
    leaveVoiceRoom,
    requestStage,
    lowerHand,
    leaveStageSeat,
    approveHandRaise,
    removeFromStage,
    removeFromRoom,
    emitRoomWebRTCSignal,
    subscribeRoomWebRTCSignals,
  } = useApp();

  const bridgeRef = useRef<AudioBridgeHandle>(null);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [audioReady, setAudioReady] = useState<boolean>(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [peerStatus, setPeerStatus] = useState({ connected: 0, expected: 0 });
  const [managedId, setManagedId] = useState<string | null>(null);

  const mySocketId = socketId ?? "";
  const roomId = currentRoom?.id ?? null;

  // Room the user is in, for the unmount cleanup (Android back, gestures).
  const joinedRoomRef = useRef<string | null>(roomId);
  joinedRoomRef.current = roomId;
  useEffect(
    () => () => {
      if (joinedRoomRef.current) leaveVoiceRoom(joinedRoomRef.current);
    },
    [leaveVoiceRoom],
  );

  const speakers = currentRoom?.activeSpeakers ?? [];
  const listeners = currentRoom?.listeners ?? [];
  const handRaises = currentRoom?.handRaises ?? [];
  const maxSpeakers = currentRoom?.maxSpeakers ?? DEFAULT_MAX_SPEAKERS;
  const hostId = currentRoom?.hostId ?? speakers[0]?.id ?? null;

  const isSpeaker = speakers.some((s) => s.id === mySocketId);
  const isListener = listeners.some((l) => l.id === mySocketId);
  const isHost = Boolean(mySocketId) && hostId === mySocketId;
  const hasRaisedHand = handRaises.some((h) => h.id === mySocketId);
  const stageFull = speakers.length >= maxSpeakers;
  // Looked up live, so the sheet closes by itself if the person leaves or the
  // moderator role moves on.
  const managed = isHost
    ? [...speakers, ...listeners].find((p) => p.id === managedId && p.id !== mySocketId)
    : undefined;
  const managedIsSpeaker = speakers.some((s) => s.id === managed?.id);
  const manage = (id: string) =>
    isHost && id !== mySocketId ? () => setManagedId(id) : undefined;
  const raisedIds = useMemo(() => new Set(handRaises.map((h) => h.id)), [handRaises]);

  const html = useMemo(
    () => (roomId && mySocketId ? getRoomWebRtcHtml(roomId, mySocketId) : null),
    [roomId, mySocketId],
  );

  useEffect(() => {
    if (!roomId) return undefined;
    return subscribeRoomWebRTCSignals((payload) => {
      bridgeRef.current?.inject(`window.handleRoomSignal(${toScriptLiteral(payload)})`);
    });
  }, [roomId, subscribeRoomWebRTCSignals]);

  // Keep the audio page in sync with who is on stage and who is in the room.
  const speakerIds = speakers.map((s) => s.id).join(",");
  const memberIds = [...speakers, ...listeners].map((p) => p.id).join(",");
  useEffect(() => {
    if (!html) return;
    const state = {
      speakers: speakerIds ? speakerIds.split(",") : [],
      members: memberIds ? memberIds.split(",") : [],
    };
    bridgeRef.current?.inject(`window.updateRoom(${toScriptLiteral(state)})`);
  }, [html, speakerIds, memberIds]);

  useEffect(() => {
    if (!isSpeaker) {
      setIsMuted(false);
      setAudioReady(false);
      return;
    }
    setupVoiceAudioSession({
      routeThroughEarpiece: false,
      deniedMessage: "Kürsüde konuşabilmek için mikrofon izni gerekiyor.",
    }).catch((err) => console.warn("Room audio setup error:", err));
  }, [isSpeaker]);

  useEffect(() => {
    bridgeRef.current?.inject(`window.setMuted(${isMuted ? "true" : "false"})`);
  }, [isMuted]);

  useEffect(() => {
    if (!roomError) return;
    joinedRoomRef.current = null;
    showAlert("Odadan Ayrıldın", roomError, [
      {
        text: "Tamam",
        onPress: () => {
          if (navigation.canGoBack()) navigation.goBack();
        },
      },
    ]);
  }, [roomError, navigation]);

  const handleBridgeMessage = useCallback(
    (message: { type: string; [key: string]: any }) => {
      switch (message.type) {
        case "room-webrtc-signal":
          emitRoomWebRTCSignal(message.roomId, message.targetId, message.signal);
          break;
        case "room-audio-ready":
          setAudioReady(true);
          setMicError(null);
          break;
        case "room-audio-stopped":
          setAudioReady(false);
          break;
        case "room-peers":
          setPeerStatus({ connected: message.connected ?? 0, expected: message.expected ?? 0 });
          break;
        case "room-error":
          if (typeof message.message === "string" && message.message.startsWith("Mikrofon")) {
            setMicError(message.message);
          } else {
            console.warn("Room WebRTC error:", message.message);
          }
          break;
      }
    },
    [emitRoomWebRTCSignal],
  );

  const handleLeave = () => {
    if (roomId) leaveVoiceRoom(roomId);
    joinedRoomRef.current = null;
    if (navigation.canGoBack()) navigation.goBack();
  };

  const handleStageAction = () => {
    if (!roomId) return;
    if (isSpeaker) leaveStageSeat(roomId);
    else if (hasRaisedHand) lowerHand(roomId);
    else requestStage(roomId);
  };

  if (!currentRoom || !html) {
    return (
      <ScreenWrapper edges={["top", "bottom", "left", "right"]}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={Colors.primary} />
          <Text style={styles.loadingText}>Odaya bağlanılıyor...</Text>
          <TouchableOpacity style={styles.loadingBackBtn} onPress={handleLeave}>
            <Text style={styles.loadingBackText}>Vazgeç</Text>
          </TouchableOpacity>
        </View>
      </ScreenWrapper>
    );
  }

  const audioLabel =
    peerStatus.expected === 0
      ? isSpeaker
        ? "Dinleyiciler bağlanınca seni duyacak"
        : "Kürsüde kimse yok"
      : peerStatus.connected >= peerStatus.expected
        ? `Ses bağlı · ${peerStatus.connected}/${peerStatus.expected}`
        : `Ses bağlanıyor · ${peerStatus.connected}/${peerStatus.expected}`;
  const audioOk = peerStatus.expected > 0 && peerStatus.connected >= peerStatus.expected;

  let stageButtonLabel = "El Kaldır";
  let stageButtonIcon: keyof typeof Ionicons.glyphMap = "hand-left";
  if (hasRaisedHand) {
    stageButtonLabel = "Elini İndir";
    stageButtonIcon = "hand-left-outline";
  } else if (speakers.length === 0) {
    stageButtonLabel = "Kürsüye Çık";
    stageButtonIcon = "mic";
  }

  return (
    <ScreenWrapper edges={["top", "bottom", "left", "right"]} style={styles.container}>
      <AudioBridge ref={bridgeRef} html={html} onMessage={handleBridgeMessage} />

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

      <View style={[styles.audioStatusPill, audioOk && styles.audioStatusPillOk]}>
        <Ionicons
          name={audioOk ? "volume-high" : "pulse"}
          size={13}
          color={audioOk ? Colors.success : Colors.textSecondary}
        />
        <Text style={[styles.audioStatusText, audioOk && styles.audioStatusTextOk]}>
          {audioLabel}
        </Text>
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
              KÜRSÜ ({speakers.length}/{maxSpeakers})
            </Text>
            {audioReady && isSpeaker && (
              <View style={styles.audioLivePill}>
                <AudioVisualizer isActive={!isMuted} color={Colors.success} barCount={4} />
              </View>
            )}
          </View>

          <View style={styles.speakersGrid}>
            {speakers.map((speaker) => (
              <ParticipantAvatar
                key={speaker.id}
                participant={speaker}
                isSpeaker
                isMe={speaker.id === mySocketId}
                isModerator={speaker.id === hostId}
                onPress={manage(speaker.id)}
              />
            ))}
            {speakers.length === 0 && (
              <Text style={styles.emptyStageText}>
                Kürsüde kimse yok — ilk konuşan sen ol!
              </Text>
            )}
          </View>
        </View>

        {isHost && handRaises.length > 0 && (
          <View style={styles.handRaiseSection}>
            <Text style={styles.sectionTitle}>
              EL KALDIRANLAR ({handRaises.length})
              {stageFull ? " · KÜRSÜ DOLU" : ""}
            </Text>
            {handRaises.map((person) => (
              <View key={person.id} style={styles.handRaiseRow}>
                <Text style={styles.handRaiseEmoji}>{person.avatar}</Text>
                <View style={styles.handRaiseInfo}>
                  <Text style={styles.handRaiseName}>{person.name}</Text>
                  <Text style={styles.handRaiseProf}>{person.profession}</Text>
                </View>
                <TouchableOpacity
                  style={[styles.approveBtn, stageFull && styles.approveBtnDisabled]}
                  onPress={() => approveHandRaise(currentRoom.id, person.id)}
                  disabled={stageFull}
                  accessibilityLabel={`${person.name} kürsüye al`}
                >
                  <Ionicons name="arrow-up-circle" size={18} color="#fff" />
                  <Text style={styles.approveBtnText}>Kürsüye Al</Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}

        <View style={styles.listenersSection}>
          <View style={styles.sectionHeader}>
            <Ionicons name="ear" size={16} color={Colors.textSecondary} />
            <Text style={styles.sectionTitle}>DİNLEYİCİLER ({currentRoom.listenersCount})</Text>
          </View>
          <View style={styles.listenersGrid}>
            {listeners.map((listener) => (
              <ParticipantAvatar
                key={listener.id}
                participant={listener}
                isSpeaker={false}
                isMe={listener.id === mySocketId}
                handRaised={raisedIds.has(listener.id)}
                size={56}
                onPress={manage(listener.id)}
              />
            ))}
            {listeners.length === 0 && (
              <Text style={styles.emptyListenersText}>Henüz dinleyici yok</Text>
            )}
          </View>
          {isHost && currentRoom.totalCount > 1 && (
            <Text style={styles.manageHint}>
              Kürsüden indirmek ya da odadan çıkarmak için kişiye dokun
            </Text>
          )}
        </View>
      </ScrollView>

      <Modal
        visible={Boolean(managed)}
        transparent
        animationType="fade"
        onRequestClose={() => setManagedId(null)}
      >
        <View style={styles.manageOverlay}>
          {managed && (
            <View style={styles.manageCard}>
              <Text style={styles.manageTitle}>
                {managed.avatar} {managed.name}
              </Text>
              {managedIsSpeaker && (
                <TouchableOpacity
                  style={styles.manageBtn}
                  onPress={() => {
                    removeFromStage(currentRoom.id, managed.id);
                    setManagedId(null);
                  }}
                >
                  <Ionicons name="arrow-down-circle" size={20} color={Colors.warning} />
                  <Text style={styles.manageBtnText}>Kürsüden İndir</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={styles.manageBtn}
                onPress={() => {
                  removeFromRoom(currentRoom.id, managed.id);
                  setManagedId(null);
                }}
              >
                <Ionicons name="exit-outline" size={20} color={Colors.error} />
                <Text style={[styles.manageBtnText, styles.manageDangerText]}>Odadan Çıkar</Text>
              </TouchableOpacity>
              <Text style={styles.manageNote}>
                Çıkarılan kişi oda boşalana kadar geri giremez.
              </Text>
              <TouchableOpacity
                style={styles.manageCancelBtn}
                onPress={() => setManagedId(null)}
              >
                <Text style={styles.loadingBackText}>Vazgeç</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </Modal>

      {micError && isSpeaker && (
        <Text style={styles.micErrorText}>
          Mikrofonun açılamadı. Diğerlerini duyabilirsin ama onlar seni duyamaz.
        </Text>
      )}

      <View style={styles.bottomBar}>
        {isSpeaker ? (
          <>
            <TouchableOpacity
              style={[styles.bottomBtn, isMuted && styles.bottomBtnActive]}
              onPress={() => setIsMuted(!isMuted)}
              accessibilityLabel={isMuted ? "Mikrofonu aç" : "Mikrofonu kapat"}
            >
              <Ionicons
                name={isMuted ? "mic-off" : "mic"}
                size={22}
                color={isMuted ? Colors.accent : Colors.text}
              />
            </TouchableOpacity>
            <TouchableOpacity style={styles.stageDownBtn} onPress={handleStageAction}>
              <Ionicons name="arrow-down-circle" size={20} color={Colors.warning} />
              <Text style={styles.stageDownText}>Kürsüden İn</Text>
            </TouchableOpacity>
          </>
        ) : (
          <TouchableOpacity
            style={[styles.raiseHandBtn, hasRaisedHand && styles.raiseHandBtnWaiting]}
            onPress={handleStageAction}
            disabled={!isListener}
          >
            <Ionicons name={stageButtonIcon} size={22} color="#fff" />
            <Text style={styles.raiseHandText}>{stageButtonLabel}</Text>
          </TouchableOpacity>
        )}

        <View style={styles.roleBadge}>
          <Text style={styles.roleText}>
            {isSpeaker
              ? isHost
                ? "⭐ Moderatör"
                : "🎙️ Konuşmacı"
              : hasRaisedHand
                ? "✋ Sıra bekliyor"
                : isListener
                  ? "👂 Dinleyici"
                  : "..."}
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
  loadingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: {
    color: Colors.primary,
    fontWeight: "600",
    marginTop: Spacing.md,
  },
  loadingBackBtn: {
    marginTop: Spacing.lg,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  loadingBackText: {
    color: Colors.textSecondary,
    fontWeight: "700",
  },
  manageHint: {
    color: Colors.textMuted,
    fontSize: 11,
    textAlign: "center",
    marginTop: Spacing.md,
  },
  manageOverlay: {
    flex: 1,
    backgroundColor: "rgba(9, 10, 16, 0.85)",
    alignItems: "center",
    justifyContent: "center",
    padding: Spacing.lg,
  },
  manageCard: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: Colors.surface,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  manageTitle: {
    ...Typography.h3,
    textAlign: "center",
    marginBottom: Spacing.sm,
  },
  manageBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.sm,
    backgroundColor: Colors.surfaceElevated,
    borderRadius: 14,
    paddingVertical: 14,
  },
  manageBtnText: {
    color: Colors.text,
    fontSize: 14,
    fontWeight: "700",
  },
  manageDangerText: {
    color: Colors.error,
  },
  manageNote: {
    color: Colors.textMuted,
    fontSize: 11,
    textAlign: "center",
  },
  manageCancelBtn: {
    alignItems: "center",
    paddingVertical: Spacing.sm,
  },
  audioStatusPill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    backgroundColor: Colors.surface,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: Spacing.md,
  },
  audioStatusPillOk: {
    borderColor: "rgba(16, 185, 129, 0.35)",
    backgroundColor: "rgba(16, 185, 129, 0.08)",
  },
  audioStatusText: {
    color: Colors.textSecondary,
    fontSize: 11,
    fontWeight: "600",
  },
  audioStatusTextOk: {
    color: Colors.success,
  },
  handBadge: {
    backgroundColor: Colors.warning,
  },
  handBadgeText: {
    fontSize: 9,
  },
  approveBtnDisabled: {
    opacity: 0.4,
  },
  micErrorText: {
    color: Colors.warning,
    fontSize: 12,
    fontWeight: "600",
    textAlign: "center",
    marginBottom: Spacing.sm,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginTop: Spacing.sm,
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
