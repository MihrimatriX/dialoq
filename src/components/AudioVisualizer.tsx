import React, { useEffect, useRef } from "react";
import { StyleSheet, View, Animated } from "react-native";
import { Colors } from "../theme/colors";

const DEFAULT_BAR_COUNT = 7;

interface AudioVisualizerProps {
  isActive?: boolean;
  color?: string;
  barCount?: number;
}

export default function AudioVisualizer({
  isActive = true,
  color = Colors.primary,
  barCount = DEFAULT_BAR_COUNT,
}: AudioVisualizerProps) {
  const anims = useRef(
    Array.from({ length: barCount }, () => new Animated.Value(0.2)),
  ).current;

  useEffect(() => {
    let animations: Animated.CompositeAnimation[] = [];

    if (isActive) {
      animations = anims.map((anim, index) => {
        // Create a custom looping animation with random duration and offsets
        const duration = 500 + Math.random() * 600;
        const delay = index * 80;

        return Animated.loop(
          Animated.sequence([
            Animated.delay(delay),
            Animated.timing(anim, {
              toValue: 0.3 + Math.random() * 0.7,
              duration: duration,
              useNativeDriver: true,
            }),
            Animated.timing(anim, {
              toValue: 0.2,
              duration: duration,
              useNativeDriver: true,
            }),
          ]),
        );
      });

      animations.forEach((anim) => anim.start());
    } else {
      anims.forEach((anim) => anim.setValue(0.2));
    }

    return () => {
      animations.forEach((anim) => anim.stop());
    };
  }, [isActive, anims]);

  return (
    <View style={styles.container}>
      {anims.map((anim, index) => (
        <Animated.View
          key={index}
          style={[
            styles.bar,
            {
              backgroundColor: color,
              transform: [{ scaleY: anim }],
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    height: 60,
    gap: 6,
    paddingHorizontal: 20,
  },
  bar: {
    width: 6,
    height: 48,
    borderRadius: 3,
  },
});
