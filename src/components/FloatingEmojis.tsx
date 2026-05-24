import React, { useEffect, useRef } from 'react';
import { StyleSheet, Text, Animated } from 'react-native';

export interface EmojiItem {
  id: string;
  symbol: string;
  x: number;
}

interface FloatingEmojiItemProps {
  emoji: EmojiItem;
  onComplete: () => void;
}

function FloatingEmojiItem({ emoji, onComplete }: FloatingEmojiItemProps) {
  const animatedY = useRef(new Animated.Value(0)).current;
  const animatedX = useRef(new Animated.Value(0)).current;
  const animatedOpacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    // Randomize path parameters
    const riseHeight = 250 + Math.random() * 150; // Distance to float up
    const swayWidth = 20 + Math.random() * 30; // Max horizontal sway
    const duration = 1800 + Math.random() * 600; // Speed of float

    // Y Axis translation (rising)
    const riseAnim = Animated.timing(animatedY, {
      toValue: -riseHeight,
      duration: duration,
      useNativeDriver: true,
    });

    // X Axis translation (swaying left and right)
    const swayAnim = Animated.sequence([
      Animated.timing(animatedX, {
        toValue: swayWidth / 2,
        duration: duration / 3,
        useNativeDriver: true,
      }),
      Animated.timing(animatedX, {
        toValue: -swayWidth / 2,
        duration: duration / 3,
        useNativeDriver: true,
      }),
      Animated.timing(animatedX, {
        toValue: 0,
        duration: duration / 3,
        useNativeDriver: true,
      }),
    ]);

    // Opacity (fading out towards the end)
    const fadeAnim = Animated.sequence([
      Animated.delay(duration * 0.4),
      Animated.timing(animatedOpacity, {
        toValue: 0,
        duration: duration * 0.6,
        useNativeDriver: true,
      })
    ]);

    Animated.parallel([riseAnim, swayAnim, fadeAnim]).start(() => {
      onComplete();
    });
  }, [animatedY, animatedX, animatedOpacity, onComplete]);

  return (
    <Animated.View
      style={[
        styles.emojiContainer,
        {
          transform: [
            { translateY: animatedY },
            { translateX: animatedX }
          ],
          opacity: animatedOpacity,
          left: emoji.x,
        }
      ]}
    >
      <Text style={styles.emojiText}>{emoji.symbol}</Text>
    </Animated.View>
  );
}

interface FloatingEmojisProps {
  emojis: EmojiItem[];
  onEmojiComplete: (id: string) => void;
}

export default function FloatingEmojis({ emojis, onEmojiComplete }: FloatingEmojisProps) {
  return (
    <>
      {emojis.map((emoji) => (
        <FloatingEmojiItem
          key={emoji.id}
          emoji={emoji}
          onComplete={() => onEmojiComplete(emoji.id)}
        />
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  emojiContainer: {
    position: 'absolute',
    bottom: 80,
    zIndex: 9999,
  },
  emojiText: {
    fontSize: 32,
  }
});
