import React from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Colors } from '../theme/colors';

export default function ScreenWrapper({
  children,
  style,
  contentStyle,
  edges = ['top', 'left', 'right'],
  withGradient = true,
  gradientColors = Colors.gradients.dark,
}) {
  const content = (
    <SafeAreaView edges={edges} style={[styles.flex, contentStyle, style]}>
      {children}
    </SafeAreaView>
  );

  if (withGradient) {
    return (
      <View style={styles.root}>
        <LinearGradient colors={gradientColors} style={StyleSheet.absoluteFill} />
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
