import React, { useState, useCallback } from "react";
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  FlatList,
  Modal,
  TextInput,
  RefreshControl,
  ActivityIndicator,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import {
  useFocusEffect,
  CompositeNavigationProp,
} from "@react-navigation/native";
import { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Colors, Spacing, Typography } from "../theme/colors";
import { useApp, Topic } from "../context/AppContext";
import ScreenWrapper from "../components/ScreenWrapper";
import { showAlert } from "../utils/alert";
import { RootStackParamList, TabParamList } from "../navigation/AppNavigator";
import { VoiceRoom } from "../types";

type RoomsListScreenNavigationProp = CompositeNavigationProp<
  BottomTabNavigationProp<TabParamList, "Rooms">,
  NativeStackNavigationProp<RootStackParamList>
>;

interface RoomsListScreenProps {
  navigation: RoomsListScreenNavigationProp;
}

const DEFAULT_TOPICS: Topic[] = [
  { id: "tech", label: "Teknoloji", emoji: "💻" },
  { id: "career", label: "Kariyer", emoji: "🚀" },
  { id: "design", label: "Tasarım", emoji: "🎨" },
  { id: "life", label: "Yaşam", emoji: "🌿" },
  { id: "fun", label: "Eğlence", emoji: "🎉" },
  { id: "startup", label: "Girişimcilik", emoji: "💡" },
];

export default function RoomsListScreen({ navigation }: RoomsListScreenProps) {
  const {
    user,
    voiceRooms,
    roomTopics,
    socketConnected,
    fetchVoiceRooms,
    createVoiceRoom,
    joinVoiceRoom,
  } = useApp();

  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const [roomTitle, setRoomTitle] = useState<string>("");
  const [selectedTopic, setSelectedTopic] = useState<Topic>(DEFAULT_TOPICS[0]);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [joiningRoomId, setJoiningRoomId] = useState<string | null>(null);
  const insets = useSafeAreaInsets();

  const topics = roomTopics.length > 0 ? roomTopics : DEFAULT_TOPICS;

  useFocusEffect(
    useCallback(() => {
      fetchVoiceRooms();
    }, [fetchVoiceRooms]),
  );

  const onRefresh = () => {
    setRefreshing(true);
    fetchVoiceRooms();
    setTimeout(() => setRefreshing(false), 600);
  };

  const handleCreateRoom = async () => {
    if (!socketConnected) {
      showAlert(
        "Bağlantı Yok",
        "Sunucuya bağlanılamadı. Backend çalışıyor mu?",
      );
      return;
    }
    const title = roomTitle.trim() || `${user.name}'in Odası`;
    setJoiningRoomId("creating");
    try {
      await createVoiceRoom(title, selectedTopic.label, selectedTopic.emoji);
      setShowCreateModal(false);
      setRoomTitle("");
      navigation.navigate("RoomScreen");
    } catch (err: any) {
      showAlert("Oda Açılamadı", err?.message || "Bilinmeyen hata");
    } finally {
      setJoiningRoomId(null);
    }
  };

  const handleJoinRoom = async (roomId: string) => {
    if (!socketConnected) {
      showAlert(
        "Bağlantı Yok",
        "Sunucuya bağlanılamadı. Backend çalışıyor mu?",
      );
      return;
    }
    setJoiningRoomId(roomId);
    try {
      await joinVoiceRoom(roomId);
      navigation.navigate("RoomScreen");
    } catch (err: any) {
      showAlert("Odaya Katılınamadı", err?.message || "Bilinmeyen hata");
    } finally {
      setJoiningRoomId(null);
    }
  };

  const renderRoomCard = ({ item }: { item: VoiceRoom }) => {
    const speakerCount = item.activeSpeakers?.length || 0;
    const listenerCount = item.listenersCount || 0;

    return (
      <TouchableOpacity
        style={styles.roomCard}
        activeOpacity={0.85}
        onPress={() => handleJoinRoom(item.id)}
        disabled={joiningRoomId !== null}
      >
        <View style={styles.roomCardTop}>
          <View style={styles.topicPill}>
            <Text style={styles.topicEmoji}>{item.topicEmoji || "🎙️"}</Text>
            <Text style={styles.topicText}>{item.topic}</Text>
          </View>
          <View style={styles.livePill}>
            <View style={styles.liveDot} />
            <Text style={styles.liveText}>CANLI</Text>
          </View>
        </View>

        <Text style={styles.roomTitle} numberOfLines={2}>
          {item.title}
        </Text>
        <Text style={styles.hostText}>
          {item.host?.avatar} {item.host?.name} · {item.host?.profession}
        </Text>

        <View style={styles.roomFooter}>
          <View style={styles.avatarStack}>
            {[...(item.activeSpeakers || []).slice(0, 4)].map(
              (speaker, index) => (
                <View
                  key={speaker.id}
                  style={[
                    styles.stackAvatar,
                    { marginLeft: index === 0 ? 0 : -10 },
                  ]}
                >
                  <Text style={styles.stackEmoji}>{speaker.avatar}</Text>
                </View>
              ),
            )}
          </View>
          <View style={styles.statsRow}>
            {joiningRoomId === item.id ? (
              <ActivityIndicator size="small" color={Colors.primary} />
            ) : (
              <>
                <Ionicons name="mic" size={14} color={Colors.primary} />
                <Text style={styles.statText}>{speakerCount}</Text>
                <Ionicons name="ear" size={14} color={Colors.textSecondary} />
                <Text style={styles.statText}>{listenerCount}</Text>
              </>
            )}
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <ScreenWrapper style={styles.container}>
      <View style={styles.glowOrb} />

      <View style={styles.header}>
        {!socketConnected && (
          <View style={styles.offlineBanner}>
            <Ionicons
              name="cloud-offline-outline"
              size={16}
              color={Colors.warning}
            />
            <Text style={styles.offlineText}>Sunucuya bağlanılıyor...</Text>
          </View>
        )}
        <View>
          <Text style={Typography.caption}>
            HOŞ GELDİN, {user.avatar} {user.name}
          </Text>
          <Text style={[Typography.h2, styles.headerTitle]}>Sesli Odalar</Text>
          <Text style={styles.headerSubtitle}>
            Clubhouse tarzı odalara katıl veya kendi odanı aç
          </Text>
        </View>
      </View>

      <TouchableOpacity
        style={styles.createBtn}
        activeOpacity={0.9}
        onPress={() => setShowCreateModal(true)}
      >
        <LinearGradient
          colors={Colors.gradients.primary}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.createBtnGradient}
        >
          <Ionicons name="add-circle" size={22} color="#fff" />
          <Text style={styles.createBtnText}>Oda Oluştur</Text>
        </LinearGradient>
      </TouchableOpacity>

      <FlatList
        data={voiceRooms}
        keyExtractor={(item) => item.id}
        renderItem={renderRoomCard}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={Colors.primary}
          />
        }
        ListHeaderComponent={
          <Text style={styles.sectionLabel}>
            AKTİF ODALAR ({voiceRooms.length})
          </Text>
        }
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Ionicons name="radio-outline" size={48} color={Colors.textMuted} />
            <Text style={styles.emptyTitle}>Henüz aktif oda yok</Text>
            <Text style={styles.emptyText}>
              İlk odayı sen aç ve konuşmaya başla!
            </Text>
          </View>
        }
      />

      <Modal
        visible={showCreateModal}
        animationType="slide"
        transparent
        onRequestClose={() => setShowCreateModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalCard,
              {
                paddingBottom: Math.max(insets.bottom, Spacing.xl) + Spacing.md,
              },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Yeni Oda Aç</Text>
              <TouchableOpacity onPress={() => setShowCreateModal(false)}>
                <Ionicons name="close" size={24} color={Colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <Text style={styles.inputLabel}>ODA BAŞLIĞI</Text>
            <TextInput
              style={styles.input}
              placeholder="Örn: Startup fikirleri konuşalım"
              placeholderTextColor={Colors.textMuted}
              value={roomTitle}
              onChangeText={setRoomTitle}
              maxLength={60}
            />

            <Text style={styles.inputLabel}>KONU</Text>
            <View style={styles.topicGrid}>
              {topics.map((topic) => {
                const isSelected = selectedTopic.id === topic.id;
                return (
                  <TouchableOpacity
                    key={topic.id}
                    style={[
                      styles.topicChip,
                      isSelected && styles.topicChipActive,
                    ]}
                    onPress={() => setSelectedTopic(topic)}
                  >
                    <Text style={styles.topicChipEmoji}>{topic.emoji}</Text>
                    <Text
                      style={[
                        styles.topicChipText,
                        isSelected && styles.topicChipTextActive,
                      ]}
                    >
                      {topic.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity
              style={styles.modalCreateBtn}
              onPress={handleCreateRoom}
            >
              <LinearGradient
                colors={Colors.gradients.primary}
                style={styles.modalCreateGradient}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
              >
                <Ionicons name="mic" size={20} color="#fff" />
                <Text style={styles.modalCreateText}>Odayı Başlat</Text>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: Spacing.lg,
  },
  glowOrb: {
    position: "absolute",
    top: -80,
    right: -60,
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: Colors.primaryGlow,
    opacity: 0.7,
  },
  header: {
    marginTop: Spacing.sm,
    marginBottom: Spacing.lg,
    gap: Spacing.sm,
  },
  offlineBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(245, 158, 11, 0.12)",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "rgba(245, 158, 11, 0.3)",
  },
  offlineText: {
    color: Colors.warning,
    fontSize: 12,
    fontWeight: "600",
  },
  headerTitle: {
    fontSize: 28,
    marginTop: 4,
  },
  headerSubtitle: {
    ...Typography.bodySecondary,
    marginTop: 4,
  },
  createBtn: {
    borderRadius: 16,
    overflow: "hidden",
    marginBottom: Spacing.lg,
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 6,
  },
  createBtnGradient: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 16,
    gap: 8,
  },
  createBtnText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },
  listContent: {
    paddingBottom: Spacing.xl,
  },
  sectionLabel: {
    fontSize: 10,
    fontWeight: "700",
    color: Colors.textSecondary,
    letterSpacing: 1.5,
    marginBottom: Spacing.md,
  },
  roomCard: {
    backgroundColor: Colors.surface,
    borderRadius: 20,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  roomCardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: Spacing.sm,
  },
  topicPill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.surfaceElevated,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
    gap: 4,
  },
  topicEmoji: {
    fontSize: 12,
  },
  topicText: {
    color: Colors.textSecondary,
    fontSize: 11,
    fontWeight: "600",
  },
  livePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(16, 185, 129, 0.12)",
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: "rgba(16, 185, 129, 0.3)",
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.success,
  },
  liveText: {
    color: Colors.success,
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  roomTitle: {
    color: Colors.text,
    fontSize: 18,
    fontWeight: "700",
    marginBottom: 6,
    lineHeight: 24,
  },
  hostText: {
    color: Colors.textSecondary,
    fontSize: 12,
    marginBottom: Spacing.md,
  },
  roomFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  avatarStack: {
    flexDirection: "row",
    alignItems: "center",
  },
  stackAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 2,
    borderColor: Colors.surface,
    justifyContent: "center",
    alignItems: "center",
  },
  stackEmoji: {
    fontSize: 14,
  },
  statsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  statText: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: "600",
    marginRight: 8,
  },
  emptyState: {
    alignItems: "center",
    paddingVertical: Spacing.xxl,
    gap: Spacing.sm,
  },
  emptyTitle: {
    color: Colors.text,
    fontSize: 16,
    fontWeight: "700",
  },
  emptyText: {
    color: Colors.textMuted,
    fontSize: 13,
    textAlign: "center",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(5, 6, 10, 0.9)",
    justifyContent: "flex-end",
  },
  modalCard: {
    backgroundColor: Colors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: Spacing.lg,
  },
  modalTitle: {
    ...Typography.h2,
    fontSize: 20,
  },
  inputLabel: {
    fontSize: 10,
    fontWeight: "700",
    color: Colors.textSecondary,
    letterSpacing: 1.5,
    marginBottom: Spacing.sm,
  },
  input: {
    backgroundColor: Colors.background,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.md,
    paddingVertical: 14,
    color: Colors.text,
    fontSize: 15,
    marginBottom: Spacing.lg,
  },
  topicGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: Spacing.xl,
  },
  topicChip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.surfaceElevated,
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: Colors.borderLight,
    gap: 4,
  },
  topicChipActive: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primaryGlow,
  },
  topicChipEmoji: {
    fontSize: 14,
  },
  topicChipText: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: "600",
  },
  topicChipTextActive: {
    color: Colors.text,
  },
  modalCreateBtn: {
    borderRadius: 16,
    overflow: "hidden",
  },
  modalCreateGradient: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 16,
    gap: 8,
  },
  modalCreateText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },
});
