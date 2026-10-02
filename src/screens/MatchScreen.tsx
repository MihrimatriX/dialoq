import React, { useState, useEffect } from "react";
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ScrollView,
  Modal,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { Colors, Spacing, Typography } from "../theme/colors";
import { ANY_PROFESSION, MatchRejectionReason, useApp } from "../context/AppContext";
import GlowButton from "../components/GlowButton";
import ScreenWrapper from "../components/ScreenWrapper";
import { CompositeNavigationProp } from "@react-navigation/native";
import { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { RootStackParamList, TabParamList } from "../navigation/AppNavigator";

type MatchScreenNavigationProp = CompositeNavigationProp<
  BottomTabNavigationProp<TabParamList, "Match">,
  NativeStackNavigationProp<RootStackParamList>
>;

interface MatchScreenProps {
  navigation: MatchScreenNavigationProp;
}

interface FilterOption {
  id: string;
  name: string;
  emoji: string;
}

const FILTERS: FilterOption[] = [
  { id: "all", name: ANY_PROFESSION, emoji: "👥" },
  { id: "dev", name: "Software Developer", emoji: "💻" },
  { id: "design", name: "UI/UX Designer", emoji: "🎨" },
  { id: "doc", name: "Doctor", emoji: "🩺" },
  { id: "teacher", name: "Teacher", emoji: "📚" },
  { id: "marketing", name: "Marketing Specialist", emoji: "📈" },
  { id: "artist", name: "Artist", emoji: "🎭" },
  { id: "student", name: "Student", emoji: "🎓" },
];

export default function MatchScreen({ navigation }: MatchScreenProps) {
  const {
    user,
    socketConnected,
    joinMatchQueue,
    leaveMatchQueue,
    matchData,
    setMatchData,
    proposalData,
    matchRejection,
    clearMatchRejection,
    approveProposedMatch,
    rejectProposedMatch,
  } = useApp();

  const [selectedFilter, setSelectedFilter] = useState<FilterOption>(
    FILTERS[0],
  );
  const [isMatching, setIsMatching] = useState<boolean>(false);
  const [statusText, setStatusText] = useState<string>(
    "Eşleşmek için butona dokunun",
  );

  // Match Proposal Approval State
  const [proposalTimeLeft, setProposalTimeLeft] = useState<number>(10);
  const [proposalDuration, setProposalDuration] = useState<number>(10);
  const [isApproved, setIsApproved] = useState<boolean>(false);

  // Monitor real matchApproved event
  useEffect(() => {
    if (matchData) {
      setIsMatching(false);
      setIsApproved(false);
      setStatusText("Eşleşme bulundu!");

      // Navigate to Call Screen
      navigation.navigate("CallScreen");

      // Clear matchData immediately so returning doesn't re-trigger navigation
      setMatchData(null);
    }
  }, [matchData, navigation, setMatchData]);

  // Monitor Match Proposals — countdown is UI only; server handles timeout
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    if (proposalData) {
      const seconds = Math.max(1, Math.round((proposalData.expiresInMs ?? 10_000) / 1000));
      setProposalDuration(seconds);
      setProposalTimeLeft(seconds);
      setIsApproved(false);
      setIsMatching(false);

      timer = setInterval(() => {
        setProposalTimeLeft((prev) => (prev > 0 ? prev - 1 : 0));
      }, 1000);
    }

    return () => {
      if (timer) clearInterval(timer);
    };
  }, [proposalData?.proposedMatchId]);

  // Handle match rejection (timeout, partner reject, disconnect)
  useEffect(() => {
    if (!matchRejection) return;

    setIsMatching(false);
    setIsApproved(false);
    const messages: Record<MatchRejectionReason, string> = {
      timeout: "Eşleşme süresi doldu. Tekrar deneyebilirsin.",
      rejected: "Eşleşme reddedildi.",
      partnerDisconnected: "Karşı taraf ayrıldı.",
      connectionLost: "Sunucu bağlantısı koptu. Tekrar dene.",
      invalidProfile: "Profil bilgilerin eksik görünüyor. Profilini kontrol et.",
    };
    setStatusText(messages[matchRejection] || "Eşleşme iptal edildi.");
    clearMatchRejection();
  }, [matchRejection, clearMatchRejection]);

  const handleMatchPress = () => {
    if (isMatching) {
      setIsMatching(false);
      leaveMatchQueue();
      setStatusText("Eşleşmek için butona dokunun");
    } else {
      setIsMatching(true);
      joinMatchQueue(selectedFilter.name);
      setStatusText(
        socketConnected
          ? `${selectedFilter.name} aranıyor...`
          : "Sunucuya bağlanılıyor, bağlanınca aramaya başlanacak...",
      );
    }
  };

  const handleAcceptProposal = () => {
    if (proposalData) {
      setIsApproved(true);
      approveProposedMatch(proposalData.proposedMatchId);
    }
  };

  const handleRejectProposal = () => {
    if (proposalData) {
      rejectProposedMatch(proposalData.proposedMatchId);
    }
  };

  return (
    <ScreenWrapper style={styles.container}>
      {/* Upper Glow Orbs */}
      <View style={styles.glowOrbContainer}>
        <View style={styles.glowOrb1} />
        <View style={styles.glowOrb2} />
      </View>

      {/* Header Info */}
      <View style={styles.header}>
        <View style={styles.headerTopRow}>
          <View style={styles.userPill}>
            <Text style={styles.userPillEmoji}>{user.avatar}</Text>
            <Text style={styles.userPillName}>{user.name}</Text>
          </View>
          <View style={[styles.onlinePill, !socketConnected && styles.offlinePill]}>
            <View style={[styles.onlineDot, !socketConnected && styles.offlineDot]} />
            <Text style={[styles.onlineText, !socketConnected && styles.offlineText]}>
              {socketConnected ? "Çevrimiçi" : "Bağlanıyor..."}
            </Text>
          </View>
        </View>
        <Text style={[Typography.h2, styles.headerTitle]}>Anında Eşleş</Text>
        <Text style={[Typography.bodySecondary, styles.headerSubtitle]}>
          Butona dokun, seninle aynı ilgi alanındaki birini bul ve konuşmaya
          başla.
        </Text>
      </View>

      {/* Match Engine */}
      <View style={styles.centerSection}>
        <GlowButton
          title={isMatching ? "İPTAL ET" : "HIZLI EŞLEŞ"}
          onPress={handleMatchPress}
          isMatching={isMatching}
        />
        <Text style={[styles.statusText, isMatching && styles.statusActive]}>
          {statusText}
        </Text>
      </View>

      {/* Profession Filter Box */}
      <View style={styles.filterCard}>
        <View style={styles.filterHeader}>
          <Ionicons name="options-outline" size={18} color={Colors.accent} />
          <Text style={styles.filterTitle}>KİMİNLE EŞLEŞMEK İSTERSİNİZ?</Text>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.filterList}
          contentContainerStyle={styles.filterListContent}
        >
          {FILTERS.map((filter) => {
            const isSelected = selectedFilter.id === filter.id;
            return (
              <TouchableOpacity
                key={filter.id}
                style={[
                  styles.filterItem,
                  isSelected && styles.filterItemActive,
                  isMatching && styles.filterItemDisabled,
                ]}
                onPress={() => !isMatching && setSelectedFilter(filter)}
                disabled={isMatching}
              >
                <Text style={styles.filterEmoji}>{filter.emoji}</Text>
                <Text
                  style={[
                    styles.filterText,
                    isSelected && styles.filterTextActive,
                  ]}
                >
                  {filter.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* 10-Second Match Proposal Modal */}
      <Modal
        animationType="fade"
        transparent={true}
        visible={proposalData !== null}
        onRequestClose={handleRejectProposal}
      >
        <View style={styles.modalOverlay}>
          {proposalData && (
            <View style={styles.proposalCard}>
              <View style={styles.proposalHeader}>
                <Ionicons name="sparkles" size={24} color={Colors.accent} />
                <Text style={styles.proposalHeaderTitle}>EŞLEŞME BULUNDU!</Text>
                <View style={styles.timerBadge}>
                  <Text style={styles.timerBadgeText}>{proposalTimeLeft}s</Text>
                </View>
              </View>

              {/* Progress Countdown Bar */}
              <View style={styles.progressBarBg}>
                <View
                  style={[
                    styles.progressBar,
                    { width: `${(proposalTimeLeft / proposalDuration) * 100}%` },
                  ]}
                />
              </View>

              {/* Partner Card */}
              <View style={styles.partnerProfile}>
                <View style={styles.partnerAvatarBorder}>
                  <LinearGradient
                    colors={Colors.gradients.primary}
                    style={styles.partnerAvatarGradient}
                  >
                    <Text style={styles.partnerAvatarEmoji}>
                      {proposalData.partner.avatar}
                    </Text>
                  </LinearGradient>
                </View>

                <Text style={[Typography.h2, styles.partnerName]}>
                  {proposalData.partner.name}
                </Text>
                <View style={styles.partnerBadge}>
                  <Text style={styles.partnerBadgeText}>
                    {proposalData.partner.profession}
                  </Text>
                </View>
                {!!proposalData.partner.bio && (
                  <Text style={styles.partnerBio}>"{proposalData.partner.bio}"</Text>
                )}
                {proposalData.partnerApproved && !isApproved && (
                  <View style={styles.partnerApprovedPill}>
                    <Ionicons name="checkmark-circle" size={14} color={Colors.success} />
                    <Text style={styles.partnerApprovedText}>Karşı taraf kabul etti!</Text>
                  </View>
                )}
              </View>

              {/* Actions */}
              <View style={styles.proposalActions}>
                {!isApproved ? (
                  <>
                    <TouchableOpacity
                      style={[styles.modalActionBtn, styles.rejectBtn]}
                      onPress={handleRejectProposal}
                    >
                      <Ionicons name="close" size={20} color={Colors.error} />
                      <Text style={styles.rejectBtnText}>Reddet</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.modalActionBtn, styles.acceptBtn]}
                      onPress={handleAcceptProposal}
                    >
                      <LinearGradient
                        colors={Colors.gradients.primary}
                        style={styles.acceptBtnGradient}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                      >
                        <Ionicons name="checkmark" size={20} color="#fff" />
                        <Text style={styles.acceptBtnText}>Kabul Et</Text>
                      </LinearGradient>
                    </TouchableOpacity>
                  </>
                ) : (
                  <View style={styles.waitingContainer}>
                    <Ionicons name="time-outline" size={24} color={Colors.primary} />
                    <Text style={styles.waitingText}>
                      Karşı tarafın onaylaması bekleniyor...
                    </Text>
                  </View>
                )}
              </View>
            </View>
          )}
        </View>
      </Modal>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: Spacing.lg,
    justifyContent: "space-between",
    paddingBottom: Spacing.md,
  },
  glowOrbContainer: {
    ...StyleSheet.absoluteFill,
    overflow: "hidden",
    zIndex: 0,
  },
  glowOrb1: {
    position: "absolute",
    top: -100,
    left: -100,
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: Colors.primaryGlow,
    opacity: 0.8,
  },
  glowOrb2: {
    position: "absolute",
    top: 150,
    right: -150,
    width: 350,
    height: 350,
    borderRadius: 175,
    backgroundColor: Colors.secondaryGlow,
    opacity: 0.6,
  },
  header: {
    marginTop: Spacing.sm,
    marginBottom: Spacing.md,
    zIndex: 1,
  },
  headerTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: Spacing.md,
  },
  userPill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.surface,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 6,
  },
  userPillEmoji: {
    fontSize: 16,
  },
  userPillName: {
    color: Colors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  onlinePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(16, 185, 129, 0.12)",
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: "rgba(16, 185, 129, 0.25)",
  },
  onlineDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.success,
  },
  onlineText: {
    color: Colors.success,
    fontSize: 11,
    fontWeight: "700",
  },
  offlinePill: {
    backgroundColor: "rgba(245, 158, 11, 0.12)",
    borderColor: "rgba(245, 158, 11, 0.3)",
  },
  offlineDot: {
    backgroundColor: Colors.warning,
  },
  offlineText: {
    color: Colors.warning,
  },
  partnerApprovedPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: Spacing.md,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: "rgba(16, 185, 129, 0.12)",
  },
  partnerApprovedText: {
    color: Colors.success,
    fontSize: 12,
    fontWeight: "700",
  },
  headerTitle: {
    fontSize: 28,
    marginBottom: 4,
  },
  headerSubtitle: {
    lineHeight: 20,
  },
  centerSection: {
    alignItems: "center",
    justifyContent: "center",
    marginVertical: Spacing.xl,
    zIndex: 1,
  },
  statusText: {
    ...Typography.bodySecondary,
    marginTop: Spacing.lg,
    color: Colors.textSecondary,
    fontWeight: "600",
  },
  statusActive: {
    color: Colors.accent,
  },
  filterCard: {
    backgroundColor: Colors.surface,
    borderRadius: 24,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
    zIndex: 1,
    marginBottom: Spacing.md,
  },
  filterHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: Spacing.xs,
    marginBottom: Spacing.sm,
    gap: 6,
  },
  filterTitle: {
    fontSize: 10,
    fontWeight: "700",
    color: Colors.textSecondary,
    letterSpacing: 1.5,
  },
  filterList: {
    marginHorizontal: -Spacing.md,
  },
  filterListContent: {
    paddingHorizontal: Spacing.md,
    gap: Spacing.sm,
  },
  filterItem: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.surfaceElevated,
    borderRadius: 12,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.borderLight,
    height: 42,
  },
  filterItemActive: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primaryGlow,
  },
  filterItemDisabled: {
    opacity: 0.5,
  },
  filterEmoji: {
    fontSize: 16,
    marginRight: 6,
  },
  filterText: {
    color: Colors.textSecondary,
    fontSize: 13,
    fontWeight: "500",
  },
  filterTextActive: {
    color: Colors.text,
    fontWeight: "700",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(5, 6, 10, 0.85)",
    justifyContent: "center",
    alignItems: "center",
    padding: Spacing.lg,
  },
  proposalCard: {
    backgroundColor: Colors.surface,
    borderRadius: 28,
    width: "100%",
    maxWidth: 340,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.lg,
    alignItems: "center",
    shadowColor: Colors.accent,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 12,
  },
  proposalHeader: {
    flexDirection: "row",
    alignItems: "center",
    width: "100%",
    justifyContent: "space-between",
    marginBottom: Spacing.sm,
  },
  proposalHeaderTitle: {
    color: Colors.text,
    fontSize: 14,
    fontWeight: "800",
    letterSpacing: 1.5,
  },
  timerBadge: {
    backgroundColor: Colors.accentGlow,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.accent,
  },
  timerBadgeText: {
    color: Colors.accent,
    fontWeight: "700",
    fontSize: 12,
  },
  progressBarBg: {
    width: "100%",
    height: 4,
    backgroundColor: Colors.border,
    borderRadius: 2,
    marginBottom: Spacing.lg,
    overflow: "hidden",
  },
  progressBar: {
    height: "100%",
    backgroundColor: Colors.accent,
  },
  partnerProfile: {
    alignItems: "center",
    width: "100%",
    marginBottom: Spacing.xl,
  },
  partnerAvatarBorder: {
    width: 96,
    height: 96,
    borderRadius: 48,
    padding: 2,
    backgroundColor: Colors.border,
    marginBottom: Spacing.md,
  },
  partnerAvatarGradient: {
    width: "100%",
    height: "100%",
    borderRadius: 48,
    justifyContent: "center",
    alignItems: "center",
  },
  partnerAvatarEmoji: {
    fontSize: 48,
  },
  partnerName: {
    fontSize: 20,
    marginBottom: 4,
  },
  partnerBadge: {
    backgroundColor: Colors.primaryGlow,
    borderWidth: 1,
    borderColor: "rgba(139, 92, 246, 0.3)",
    borderRadius: 8,
    paddingHorizontal: Spacing.md,
    paddingVertical: 3,
    marginBottom: Spacing.md,
  },
  partnerBadgeText: {
    color: Colors.primary,
    fontSize: 11,
    fontWeight: "700",
  },
  partnerBio: {
    ...Typography.bodySecondary,
    textAlign: "center",
    fontStyle: "italic",
    paddingHorizontal: Spacing.sm,
  },
  proposalActions: {
    flexDirection: "row",
    width: "100%",
    gap: Spacing.md,
    justifyContent: "center",
  },
  modalActionBtn: {
    flex: 1,
    height: 52,
    borderRadius: 16,
    justifyContent: "center",
    alignItems: "center",
    flexDirection: "row",
    gap: 6,
  },
  rejectBtn: {
    backgroundColor: "transparent",
    borderWidth: 1.5,
    borderColor: Colors.error,
  },
  rejectBtnText: {
    color: Colors.error,
    fontWeight: "700",
    fontSize: 14,
  },
  acceptBtn: {
    overflow: "hidden",
  },
  acceptBtnGradient: {
    width: "100%",
    height: "100%",
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
  },
  acceptBtnText: {
    color: "#fff",
    fontWeight: "700",
    fontSize: 14,
  },
  waitingContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    gap: Spacing.sm,
  },
  waitingText: {
    color: Colors.textSecondary,
    fontSize: 13,
    fontWeight: "600",
    textAlign: "center",
  },
});
