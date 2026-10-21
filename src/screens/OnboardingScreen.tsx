import React, { useState, useRef } from "react";
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Animated,
  Dimensions,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { Colors, Spacing, Typography } from "../theme/colors";
import { useApp } from "../context/AppContext";
import ScreenWrapper from "../components/ScreenWrapper";
import { showAlert } from "../utils/alert";

const { width: SCREEN_WIDTH } = Dimensions.get("window");

interface Profession {
  id: string;
  name: string;
  icon: keyof typeof Ionicons.glyphMap;
  emoji: string;
}

const PROFESSIONS: Profession[] = [
  { id: "dev", name: "Software Developer", icon: "code-slash", emoji: "💻" },
  { id: "design", name: "UI/UX Designer", icon: "color-palette", emoji: "🎨" },
  { id: "doc", name: "Doctor", icon: "medical", emoji: "🩺" },
  { id: "teacher", name: "Teacher", icon: "book", emoji: "📚" },
  {
    id: "marketing",
    name: "Marketing Specialist",
    icon: "trending-up",
    emoji: "📈",
  },
  { id: "artist", name: "Artist", icon: "brush", emoji: "🎭" },
  { id: "student", name: "Student", icon: "school", emoji: "🎓" },
];

interface Feature {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  color: string;
}

const FEATURES: Feature[] = [
  { icon: "flash", label: "Anında Eşleş", color: Colors.accent },
  { icon: "mic", label: "Sesli Sohbet", color: Colors.primary },
  { icon: "radio", label: "Canlı Odalar", color: Colors.secondary },
];

export default function OnboardingScreen() {
  const { completeOnboarding } = useApp();
  const [step, setStep] = useState<number>(0);
  const [name, setName] = useState<string>("");
  const [selectedProf, setSelectedProf] = useState<Profession>(PROFESSIONS[0]);
  const [bio, setBio] = useState<string>("");
  const [avatar, setAvatar] = useState<string>("💻");
  const fadeAnim = useRef(new Animated.Value(1)).current;

  const animateStep = (nextStep: number) => {
    Animated.sequence([
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 150,
        useNativeDriver: true,
      }),
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 250,
        useNativeDriver: true,
      }),
    ]).start();
    setTimeout(() => setStep(nextStep), 150);
  };

  const handleSubmit = () => {
    if (!name.trim()) {
      showAlert("İsim Gerekli", "Lütfen adını veya bir rumuz gir.");
      return;
    }
    completeOnboarding({
      name: name.trim(),
      profession: selectedProf.name,
      bio: bio.trim() || `${selectedProf.name} olarak eşleşmeye hazır!`,
      avatar,
    });
  };

  const handleProfessionSelect = (prof: Profession) => {
    setSelectedProf(prof);
    setAvatar(prof.emoji);
  };

  const renderWelcome = () => (
    <Animated.View style={[styles.stepContainer, { opacity: fadeAnim }]}>
      <View style={styles.heroSection}>
        <View style={styles.heroOrb1} />
        <View style={styles.heroOrb2} />
        <View style={styles.heroOrb3} />

        <View style={styles.logoRing}>
          <LinearGradient
            colors={Colors.gradients.primary}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.logoInner}
          >
            <Ionicons name="headset" size={44} color="#fff" />
          </LinearGradient>
        </View>

        <Text style={styles.brandName}>Dialoq</Text>
        <Text style={styles.brandTagline}>
          Farklı meslekler, canlı sesli diyaloglar{"\n"}ve etkileşimli odalar
        </Text>

        <View style={styles.featureRow}>
          {FEATURES.map((feature) => (
            <View key={feature.label} style={styles.featureChip}>
              <View
                style={[
                  styles.featureIconWrap,
                  { backgroundColor: `${feature.color}22` },
                ]}
              >
                <Ionicons name={feature.icon} size={18} color={feature.color} />
              </View>
              <Text style={styles.featureLabel}>{feature.label}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={styles.welcomeBottom}>
        <View style={styles.statsRow}>
          <View style={styles.statItem}>
            <Text style={styles.statNumber}>45s</Text>
            <Text style={styles.statLabel}>Hızlı görüşme</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statItem}>
            <Text style={styles.statNumber}>🎙️</Text>
            <Text style={styles.statLabel}>Ses odaları</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statItem}>
            <Text style={styles.statNumber}>✨</Text>
            <Text style={styles.statLabel}>Anonim</Text>
          </View>
        </View>

        <TouchableOpacity
          style={styles.primaryBtn}
          onPress={() => animateStep(1)}
          activeOpacity={0.9}
        >
          <LinearGradient
            colors={Colors.gradients.primary}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.primaryBtnGradient}
          >
            <Text style={styles.primaryBtnText}>Hemen Başla</Text>
            <Ionicons name="arrow-forward" size={20} color="#fff" />
          </LinearGradient>
        </TouchableOpacity>

        <Text style={styles.footerNote}>
          Devam ederek sesli görüşme için mikrofon izni vereceksin
        </Text>
      </View>
    </Animated.View>
  );

  const renderProfile = () => (
    <Animated.View style={[styles.stepContainer, { opacity: fadeAnim }]}>
      <TouchableOpacity style={styles.backLink} onPress={() => animateStep(0)}>
        <Ionicons name="arrow-back" size={20} color={Colors.textSecondary} />
        <Text style={styles.backLinkText}>Geri</Text>
      </TouchableOpacity>

      <View style={styles.profileHeader}>
        <Text style={styles.profileTitle}>Profilini Oluştur</Text>
        <Text style={styles.profileSubtitle}>
          Eşleşmelerde görünecek kısa bir profil
        </Text>
        <View style={styles.stepDots}>
          <View style={styles.stepDotInactive} />
          <View style={styles.stepDotActive} />
        </View>
      </View>

      <View style={styles.avatarPreview}>
        <LinearGradient
          colors={Colors.gradients.primary}
          style={styles.avatarPreviewCircle}
        >
          <Text style={styles.avatarPreviewEmoji}>{avatar}</Text>
        </LinearGradient>
        <Text style={styles.avatarPreviewName}>{name.trim() || "Rumuzun"}</Text>
      </View>

      <ScrollView
        style={styles.formScroll}
        contentContainerStyle={styles.formScrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.label}>ADIN / RUMUZUN</Text>
        <View style={styles.inputContainer}>
          <Ionicons
            name="person-outline"
            size={20}
            color={Colors.textSecondary}
          />
          <TextInput
            style={styles.input}
            placeholder="Örn: Ahmet"
            placeholderTextColor={Colors.textMuted}
            value={name}
            onChangeText={setName}
            maxLength={20}
          />
        </View>

        <Text style={styles.label}>MESLEĞİN</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.profList}
          contentContainerStyle={styles.profListContent}
        >
          {PROFESSIONS.map((prof) => {
            const isSelected = selectedProf.id === prof.id;
            return (
              <TouchableOpacity
                key={prof.id}
                style={[styles.profItem, isSelected && styles.profItemActive]}
                onPress={() => handleProfessionSelect(prof)}
              >
                <Text style={styles.profEmoji}>{prof.emoji}</Text>
                <Text
                  style={[styles.profText, isSelected && styles.profTextActive]}
                >
                  {prof.name.split(" ")[0]}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <Text style={styles.label}>AVATAR</Text>
        <View style={styles.avatarContainer}>
          {["💻", "🎨", "🩺", "📚", "📈", "🎭", "🎓", "✨"].map((emoji) => (
            <TouchableOpacity
              key={emoji}
              style={[
                styles.avatarButton,
                avatar === emoji && styles.avatarActive,
              ]}
              onPress={() => setAvatar(emoji)}
            >
              <Text style={styles.avatarEmoji}>{emoji}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.label}>KISA BİO (OPSİYONEL)</Text>
        <View style={[styles.inputContainer, styles.textAreaContainer]}>
          <TextInput
            style={[styles.input, styles.textArea]}
            placeholder="Kendinden kısaca bahset..."
            placeholderTextColor={Colors.textMuted}
            value={bio}
            onChangeText={setBio}
            multiline
            maxLength={80}
          />
        </View>
      </ScrollView>

      <TouchableOpacity
        style={styles.primaryBtn}
        onPress={handleSubmit}
        activeOpacity={0.9}
      >
        <LinearGradient
          colors={Colors.gradients.primary}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.primaryBtnGradient}
        >
          <Ionicons name="flash" size={20} color="#fff" />
          <Text style={styles.primaryBtnText}>Eşleşmeye Başla</Text>
        </LinearGradient>
      </TouchableOpacity>
    </Animated.View>
  );

  return (
    <ScreenWrapper
      edges={["top", "bottom", "left", "right"]}
      style={styles.container}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={styles.keyboardView}
      >
        {step === 0 ? renderWelcome() : renderProfile()}
      </KeyboardAvoidingView>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  keyboardView: {
    flex: 1,
  },
  stepContainer: {
    flex: 1,
    paddingHorizontal: Spacing.lg,
    justifyContent: "space-between",
    paddingBottom: Spacing.md,
  },
  heroSection: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingTop: Spacing.xl,
  },
  heroOrb1: {
    position: "absolute",
    top: 20,
    left: -60,
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: Colors.primaryGlow,
  },
  heroOrb2: {
    position: "absolute",
    top: 80,
    right: -80,
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: Colors.accentGlow,
  },
  heroOrb3: {
    position: "absolute",
    bottom: 40,
    left: SCREEN_WIDTH * 0.2,
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: Colors.secondaryGlow,
  },
  logoRing: {
    width: 120,
    height: 120,
    borderRadius: 60,
    padding: 3,
    backgroundColor: "rgba(255,255,255,0.12)",
    marginBottom: Spacing.lg,
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.45,
    shadowRadius: 20,
    elevation: 12,
  },
  logoInner: {
    flex: 1,
    borderRadius: 57,
    justifyContent: "center",
    alignItems: "center",
  },
  brandName: {
    fontSize: 42,
    fontWeight: "900",
    color: Colors.text,
    letterSpacing: -1,
    marginBottom: Spacing.sm,
  },
  brandTagline: {
    ...Typography.bodySecondary,
    textAlign: "center",
    fontSize: 16,
    lineHeight: 24,
    paddingHorizontal: Spacing.xl,
    marginBottom: Spacing.xl,
  },
  featureRow: {
    flexDirection: "row",
    gap: Spacing.sm,
    flexWrap: "wrap",
    justifyContent: "center",
  },
  featureChip: {
    alignItems: "center",
    gap: 6,
    width: 90,
  },
  featureIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 16,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: Colors.border,
  },
  featureLabel: {
    color: Colors.textSecondary,
    fontSize: 11,
    fontWeight: "600",
    textAlign: "center",
  },
  welcomeBottom: {
    gap: Spacing.md,
  },
  statsRow: {
    flexDirection: "row",
    backgroundColor: Colors.surface,
    borderRadius: 20,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: "center",
  },
  statItem: {
    flex: 1,
    alignItems: "center",
    gap: 2,
  },
  statNumber: {
    color: Colors.text,
    fontSize: 18,
    fontWeight: "800",
  },
  statLabel: {
    color: Colors.textMuted,
    fontSize: 10,
    fontWeight: "600",
  },
  statDivider: {
    width: 1,
    height: 32,
    backgroundColor: Colors.border,
  },
  footerNote: {
    color: Colors.textMuted,
    fontSize: 11,
    textAlign: "center",
    lineHeight: 16,
  },
  backLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: Spacing.sm,
    marginBottom: Spacing.md,
    alignSelf: "flex-start",
  },
  backLinkText: {
    color: Colors.textSecondary,
    fontSize: 14,
    fontWeight: "600",
  },
  profileHeader: {
    marginBottom: Spacing.md,
  },
  profileTitle: {
    ...Typography.h1,
    fontSize: 28,
    marginBottom: 4,
  },
  profileSubtitle: {
    ...Typography.bodySecondary,
    marginBottom: Spacing.sm,
  },
  stepDots: {
    flexDirection: "row",
    gap: 6,
  },
  stepDotActive: {
    width: 24,
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.primary,
  },
  stepDotInactive: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.border,
  },
  avatarPreview: {
    alignItems: "center",
    marginBottom: Spacing.lg,
  },
  avatarPreviewCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: Spacing.sm,
  },
  avatarPreviewEmoji: {
    fontSize: 40,
  },
  avatarPreviewName: {
    color: Colors.textSecondary,
    fontSize: 14,
    fontWeight: "600",
  },
  formScroll: {
    flex: 1,
  },
  formScrollContent: {
    paddingBottom: Spacing.md,
  },
  label: {
    fontSize: 10,
    fontWeight: "700",
    color: Colors.textSecondary,
    letterSpacing: 1.5,
    marginBottom: Spacing.sm,
  },
  inputContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.md,
    height: 52,
    marginBottom: Spacing.md,
    gap: Spacing.sm,
  },
  input: {
    flex: 1,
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
  profList: {
    marginBottom: Spacing.md,
  },
  profListContent: {
    gap: Spacing.sm,
  },
  profItem: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.surface,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: Colors.borderLight,
    gap: 6,
  },
  profItemActive: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primaryGlow,
  },
  profEmoji: {
    fontSize: 16,
  },
  profText: {
    color: Colors.textSecondary,
    fontSize: 13,
    fontWeight: "500",
  },
  profTextActive: {
    color: Colors.text,
    fontWeight: "700",
  },
  avatarContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: Spacing.md,
  },
  avatarButton: {
    width: 44,
    height: 44,
    backgroundColor: Colors.surface,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: Colors.borderLight,
  },
  avatarActive: {
    borderColor: Colors.accent,
    backgroundColor: Colors.accentGlow,
  },
  avatarEmoji: {
    fontSize: 20,
  },
  primaryBtn: {
    borderRadius: 18,
    overflow: "hidden",
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 14,
    elevation: 8,
  },
  primaryBtnGradient: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    paddingVertical: 18,
    gap: Spacing.sm,
  },
  primaryBtnText: {
    color: "#fff",
    fontSize: 17,
    fontWeight: "800",
  },
});
