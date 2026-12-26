import React, { useState } from "react";
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  ScrollView,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { Colors, Spacing, Typography } from "../theme/colors";
import { useApp } from "../context/AppContext";
import ScreenWrapper from "../components/ScreenWrapper";
import { showAlert } from "../utils/alert";
import { Friend } from "../types";

interface ProfessionOption {
  name: string;
  emoji: string;
}

const PROFESSIONS: ProfessionOption[] = [
  { name: "Software Developer", emoji: "💻" },
  { name: "UI/UX Designer", emoji: "🎨" },
  { name: "Doctor", emoji: "🩺" },
  { name: "Teacher", emoji: "📚" },
  { name: "Marketing Specialist", emoji: "📈" },
  { name: "Artist", emoji: "🎭" },
  { name: "Student", emoji: "🎓" },
];

export default function ProfileScreen() {
  const { user, updateProfile, friends, removeFriend, blockedUsers, unblockUser } = useApp();

  const [name, setName] = useState<string>(user.name);
  const [selectedProf, setSelectedProf] = useState<string>(user.profession);
  const [bio, setBio] = useState<string>(user.bio);
  const [avatar, setAvatar] = useState<string>(user.avatar);
  const [isEditing, setIsEditing] = useState<boolean>(false);

  const handleSave = () => {
    if (!name.trim()) {
      showAlert("Hata", "Lütfen adınızı girin.");
      return;
    }
    updateProfile({
      name: name.trim(),
      profession: selectedProf,
      bio: bio.trim(),
      avatar: avatar,
    });
    setIsEditing(false);
    showAlert("Başarılı", "Profiliniz güncellendi.");
  };

  const startEditing = () => {
    setName(user.name);
    setSelectedProf(user.profession);
    setBio(user.bio);
    setAvatar(user.avatar);
    setIsEditing(true);
  };

  const confirmRemoveFriend = (friend: Friend) => {
    showAlert("Bağlantıyı Kaldır", `${friend.name} bağlantılarından kaldırılsın mı?`, [
      { text: "Vazgeç", style: "cancel" },
      { text: "Kaldır", style: "destructive", onPress: () => removeFriend(friend) },
    ]);
  };

  const handleProfessionChange = (prof: ProfessionOption) => {
    setSelectedProf(prof.name);
    setAvatar(prof.emoji); // Suggest default emoji
  };

  const renderFriendItem = (item: Friend, index: number) => (
    <TouchableOpacity
      style={styles.friendCard}
      key={item.id ?? `${item.name}-${index}`}
      activeOpacity={0.8}
      onLongPress={() => confirmRemoveFriend(item)}
      delayLongPress={350}
    >
      <View style={styles.friendAvatar}>
        <Text style={styles.friendEmoji}>{item.avatar}</Text>
      </View>
      <View style={styles.friendDetails}>
        <Text style={styles.friendName}>{item.name}</Text>
        <Text style={styles.friendProf}>{item.profession}</Text>
      </View>
      <TouchableOpacity
        style={styles.removeBtn}
        onPress={() => confirmRemoveFriend(item)}
        accessibilityLabel={`${item.name} bağlantısını kaldır`}
      >
        <Ionicons name="person-remove-outline" size={18} color={Colors.textSecondary} />
      </TouchableOpacity>
    </TouchableOpacity>
  );

  return (
    <ScreenWrapper style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <Text style={Typography.h2}>Profilim</Text>
        </View>

        {/* Profile Card View / Edit */}
        <View style={styles.profileCard}>
          {!isEditing ? (
            // View Mode
            <View style={styles.viewContainer}>
              <View style={styles.avatarCircle}>
                <Text style={styles.avatarEmoji}>{user.avatar}</Text>
              </View>
              <Text style={[Typography.h2, styles.userName]}>{user.name}</Text>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{user.profession}</Text>
              </View>
              {!!user.bio && <Text style={styles.bioText}>"{user.bio}"</Text>}

              <TouchableOpacity style={styles.editToggleBtn} onPress={startEditing}>
                <Ionicons name="create-outline" size={16} color="#fff" />
                <Text style={styles.editToggleBtnText}>Profili Düzenle</Text>
              </TouchableOpacity>
            </View>
          ) : (
            // Edit Mode
            <View style={styles.editContainer}>
              <Text style={styles.label}>ADINIZ / RUMUZUNUZ</Text>
              <View style={styles.inputContainer}>
                <TextInput
                  style={styles.input}
                  value={name}
                  onChangeText={setName}
                  placeholder="İsim girin"
                  placeholderTextColor={Colors.textMuted}
                  maxLength={20}
                />
              </View>

              <Text style={styles.label}>MESLEĞİNİZ</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.horizontalScroll}
                contentContainerStyle={styles.horizontalContent}
              >
                {PROFESSIONS.map((prof) => {
                  const isSelected = selectedProf === prof.name;
                  return (
                    <TouchableOpacity
                      key={prof.name}
                      style={[
                        styles.profItem,
                        isSelected && styles.profItemActive,
                      ]}
                      onPress={() => handleProfessionChange(prof)}
                    >
                      <Text style={styles.profEmojiText}>{prof.emoji}</Text>
                      <Text
                        style={[
                          styles.profItemText,
                          isSelected && styles.profItemTextActive,
                        ]}
                      >
                        {prof.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <Text style={styles.label}>AÇIKLAMANIZ (BİO)</Text>
              <View style={[styles.inputContainer, styles.textAreaContainer]}>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  value={bio}
                  onChangeText={setBio}
                  multiline
                  placeholder="Kendinizden bahsedin..."
                  placeholderTextColor={Colors.textMuted}
                  maxLength={80}
                />
              </View>

              <Text style={styles.label}>AVATAR EMOJİSİ</Text>
              <View style={styles.avatarRow}>
                {["💻", "🎨", "🩺", "📚", "📈", "🎭", "🎓", "✨"].map(
                  (emoji) => {
                    const isSelected = avatar === emoji;
                    return (
                      <TouchableOpacity
                        key={emoji}
                        style={[
                          styles.avatarButton,
                          isSelected && styles.avatarActive,
                        ]}
                        onPress={() => setAvatar(emoji)}
                      >
                        <Text style={styles.avatarEmojiSmall}>{emoji}</Text>
                      </TouchableOpacity>
                    );
                  },
                )}
              </View>

              <View style={styles.editActionsRow}>
                <TouchableOpacity
                  style={[styles.actionBtn, styles.cancelBtn]}
                  onPress={() => setIsEditing(false)}
                >
                  <Text style={styles.cancelBtnText}>İptal</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.actionBtn, styles.saveBtn]}
                  onPress={handleSave}
                >
                  <LinearGradient
                    colors={Colors.gradients.primary}
                    style={styles.saveBtnGradient}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                  >
                    <Text style={styles.saveBtnText}>Kaydet</Text>
                  </LinearGradient>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>

        {/* Friends / Connections Section */}
        <View style={styles.connectionsSection}>
          <Text style={styles.connectionsTitle}>
            BAĞLANTILARIM ({friends.length})
          </Text>
          {friends.length > 0 ? (
            <View style={styles.friendsList}>
              {friends.map(renderFriendItem)}
            </View>
          ) : (
            <View style={styles.emptyFriendsCard}>
              <Ionicons
                name="people-outline"
                size={36}
                color={Colors.textMuted}
              />
              <Text style={styles.emptyFriendsText}>
                Henüz kurulmuş bir bağlantı yok. Eşleşme yaparak arkadaş
                edinebilirsiniz!
              </Text>
            </View>
          )}
        </View>

        {blockedUsers.length > 0 && (
          <View style={[styles.connectionsSection, styles.blockedSection]}>
            <Text style={styles.connectionsTitle}>ENGELLENENLER ({blockedUsers.length})</Text>
            <View style={styles.friendsList}>
              {blockedUsers.map((blocked) => (
                <View key={blocked.id} style={styles.friendCard}>
                  <View style={styles.friendAvatar}>
                    <Text style={styles.friendEmoji}>{blocked.avatar}</Text>
                  </View>
                  <View style={styles.friendDetails}>
                    <Text style={styles.friendName}>{blocked.name}</Text>
                  </View>
                  <TouchableOpacity
                    style={styles.unblockBtn}
                    onPress={() => unblockUser(blocked.id)}
                    accessibilityLabel={`${blocked.name} engelini kaldır`}
                  >
                    <Text style={styles.unblockBtnText}>Engeli Kaldır</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          </View>
        )}
      </ScrollView>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: Spacing.lg,
  },
  scrollContent: {
    paddingBottom: Spacing.xl,
  },
  header: {
    marginTop: Spacing.sm,
    marginBottom: Spacing.md,
  },
  profileCard: {
    backgroundColor: Colors.surface,
    borderRadius: 24,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: Spacing.xl,
  },
  viewContainer: {
    alignItems: "center",
  },
  avatarCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: Colors.surfaceElevated,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    borderColor: Colors.border,
    marginBottom: Spacing.md,
  },
  avatarEmoji: {
    fontSize: 48,
  },
  userName: {
    marginBottom: 4,
  },
  badge: {
    backgroundColor: Colors.primaryGlow,
    borderColor: "rgba(139, 92, 246, 0.3)",
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    marginBottom: Spacing.md,
  },
  badgeText: {
    color: Colors.primary,
    fontSize: 12,
    fontWeight: "700",
  },
  bioText: {
    ...Typography.bodySecondary,
    textAlign: "center",
    fontStyle: "italic",
    marginBottom: Spacing.lg,
    paddingHorizontal: Spacing.md,
  },
  editToggleBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: Spacing.md,
    gap: 6,
  },
  editToggleBtnText: {
    color: "#FFF",
    fontSize: 13,
    fontWeight: "600",
  },
  editContainer: {
    width: "100%",
  },
  label: {
    fontSize: 9,
    fontWeight: "700",
    color: Colors.textSecondary,
    letterSpacing: 1.5,
    marginBottom: Spacing.sm,
  },
  inputContainer: {
    backgroundColor: Colors.background,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.md,
    height: 50,
    justifyContent: "center",
    marginBottom: Spacing.md,
  },
  input: {
    color: Colors.text,
    fontSize: 15,
  },
  textAreaContainer: {
    height: 80,
    alignItems: "flex-start",
    paddingVertical: Spacing.sm,
  },
  textArea: {
    height: "100%",
    textAlignVertical: "top",
  },
  horizontalScroll: {
    marginHorizontal: -Spacing.lg,
    marginBottom: Spacing.md,
  },
  horizontalContent: {
    paddingHorizontal: Spacing.lg,
    gap: 8,
  },
  profItem: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.surfaceElevated,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.borderLight,
  },
  profItemActive: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primaryGlow,
  },
  profEmojiText: {
    fontSize: 14,
    marginRight: 6,
  },
  profItemText: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: "500",
  },
  profItemTextActive: {
    color: Colors.text,
    fontWeight: "700",
  },
  avatarRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: Spacing.lg,
  },
  avatarButton: {
    width: 40,
    height: 40,
    backgroundColor: Colors.surfaceElevated,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: Colors.borderLight,
  },
  avatarActive: {
    borderColor: Colors.accent,
    backgroundColor: Colors.accentGlow,
  },
  avatarEmojiSmall: {
    fontSize: 18,
  },
  editActionsRow: {
    flexDirection: "row",
    gap: Spacing.md,
  },
  actionBtn: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
  },
  cancelBtn: {
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: Colors.border,
  },
  cancelBtnText: {
    color: Colors.textSecondary,
    fontSize: 14,
    fontWeight: "600",
  },
  saveBtn: {
    overflow: "hidden",
  },
  saveBtnGradient: {
    width: "100%",
    height: "100%",
    justifyContent: "center",
    alignItems: "center",
  },
  saveBtnText: {
    color: "#FFF",
    fontSize: 14,
    fontWeight: "700",
  },
  connectionsSection: {
    width: "100%",
  },
  connectionsTitle: {
    fontSize: 10,
    fontWeight: "700",
    color: Colors.textSecondary,
    letterSpacing: 1.5,
    marginBottom: Spacing.md,
    paddingHorizontal: Spacing.xs,
  },
  friendsList: {
    gap: Spacing.sm,
  },
  friendCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 16,
    padding: Spacing.sm,
  },
  friendAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.surfaceElevated,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: Colors.border,
    marginRight: Spacing.md,
  },
  friendEmoji: {
    fontSize: 20,
  },
  friendDetails: {
    flex: 1,
  },
  friendName: {
    color: Colors.text,
    fontSize: 14,
    fontWeight: "700",
  },
  friendProf: {
    color: Colors.textSecondary,
    fontSize: 12,
  },
  blockedSection: {
    marginTop: Spacing.xl,
  },
  unblockBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  unblockBtnText: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: "600",
  },
  removeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.surfaceElevated,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: Colors.border,
  },
  emptyFriendsCard: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 20,
    padding: Spacing.lg,
    alignItems: "center",
    gap: Spacing.sm,
  },
  emptyFriendsText: {
    color: Colors.textMuted,
    fontSize: 13,
    textAlign: "center",
    lineHeight: 18,
    paddingHorizontal: Spacing.md,
  },
});
