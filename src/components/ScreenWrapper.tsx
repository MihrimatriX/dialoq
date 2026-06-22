import React from "react";
import { StyleSheet, View, StyleProp, ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView, Edge } from "react-native-safe-area-context";
import { Colors } from "../theme/colors";

interface ScreenWrapperProps {
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  edges?: Edge[];
  withGradient?: boolean;
  gradientColors?: [string, string] | string[];
}

export default function ScreenWrapper({
  children,
  style,
  contentStyle,
  edges = ["top", "left", "right"],
  withGradient = true,
  gradientColors = Colors.gradients.dark,
}: ScreenWrapperProps) {
  const content = (
    <SafeAreaView edges={edges} style={[styles.flex, contentStyle, style]}>
      {children}
    </SafeAreaView>
  );

  if (withGradient) {
    return (
      <View style={styles.root}>
        <LinearGradient
          colors={gradientColors as [string, string, ...string[]]}
          style={StyleSheet.absoluteFill}
        />
        {content}
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: Colors.background }]}>
      {content}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  flex: {
    flex: 1,
  },
});
