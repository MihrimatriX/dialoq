import React, { useEffect, useRef } from "react";
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  Animated,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Colors } from "../theme/colors";

interface GlowButtonProps {
  onPress: () => void;
  title: string;
  isMatching: boolean;
}

export default function GlowButton({
  onPress,
  title,
  isMatching,
}: GlowButtonProps) {
  const pulseAnim1 = useRef(new Animated.Value(1)).current;
  const pulseAnim2 = useRef(new Animated.Value(1)).current;
  const scaleAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    let pulseSequence: Animated.CompositeAnimation | undefined;

    if (isMatching) {
      // Loop pulse animation
      pulseAnim1.setValue(1);
      pulseAnim2.setValue(1);

      pulseSequence = Animated.parallel([
        Animated.loop(
          Animated.sequence([
            Animated.timing(pulseAnim1, {
              toValue: 2,
              duration: 2000,
              useNativeDriver: true,
            }),
          ]),
        ),
        Animated.loop(
          Animated.sequence([
            Animated.delay(1000),
            Animated.timing(pulseAnim2, {
              toValue: 2,
              duration: 2000,
              useNativeDriver: true,
            }),
          ]),
        ),
        Animated.loop(
          Animated.sequence([
            Animated.timing(scaleAnim, {
              toValue: 1.08,
              duration: 1000,
              useNativeDriver: true,
            }),
            Animated.timing(scaleAnim, {
              toValue: 1,
              duration: 1000,
              useNativeDriver: true,
            }),
          ]),
        ),
      ]);

      pulseSequence.start();
    } else {
      pulseAnim1.setValue(1);
      pulseAnim2.setValue(1);
      scaleAnim.setValue(1);
    }

    return () => {
      if (pulseSequence) pulseSequence.stop();
    };
  }, [isMatching]);

  // Opacities for matching rings
  const opacity1 = pulseAnim1.interpolate({
    inputRange: [1, 2],
    outputRange: [0.6, 0],
  });

  const opacity2 = pulseAnim2.interpolate({
    inputRange: [1, 2],
    outputRange: [0.6, 0],
  });

  return (
    <View style={styles.container}>
      {isMatching && (
        <>
          <Animated.View
            style={[
              styles.pulseRing,
              { transform: [{ scale: pulseAnim1 }], opacity: opacity1 },
            ]}
          />
          <Animated.View
            style={[
              styles.pulseRing,
              { transform: [{ scale: pulseAnim2 }], opacity: opacity2 },
            ]}
          />
        </>
      )}

      <Animated.View style={{ transform: [{ scale: scaleAnim }] }}>
        <TouchableOpacity
          style={styles.touchable}
          onPress={onPress}
          activeOpacity={0.8}
        >
          <LinearGradient
            colors={
              isMatching
                ? [Colors.accent, Colors.primary]
                : Colors.gradients.primary
            }
            style={styles.gradient}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
          >
            <Text style={styles.title}>{title}</Text>
          </LinearGradient>
        </TouchableOpacity>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    justifyContent: "center",
    alignItems: "center",
    width: 240,
    height: 240,
  },
  touchable: {
    width: 160,
    height: 160,
    borderRadius: 80,
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.4,
    shadowRadius: 16,
    elevation: 10,
  },
  gradient: {
    width: "100%",
    height: "100%",
    borderRadius: 80,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.15)",
  },
  title: {
    color: "#FFF",
    fontSize: 22,
    fontWeight: "800",
    letterSpacing: 1,
    textAlign: "center",
    textTransform: "uppercase",
  },
  pulseRing: {
    position: "absolute",
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: Colors.primary,
    borderWidth: 1.5,
    borderColor: Colors.accent,
  },
});
