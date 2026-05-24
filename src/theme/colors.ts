import { TextStyle } from 'react-native';

export const Colors = {
  background: '#090A10',      // Deep space black
  surface: '#12131E',         // Deep slate/violet surface
  surfaceElevated: '#1A1C2E', // Slightly lighter slate for elevated items
  
  primary: '#8B5CF6',         // Modern violet/purple
  primaryGlow: 'rgba(139, 92, 246, 0.15)',
  
  secondary: '#06B6D4',       // Vibrant cyan
  secondaryGlow: 'rgba(6, 182, 212, 0.15)',
  
  accent: '#EC4899',          // Neon pink
  accentGlow: 'rgba(236, 72, 153, 0.15)',
  
  text: '#FFFFFF',            // Pure white
  textSecondary: '#94A3B8',   // Slate gray
  textMuted: '#64748B',       // Muted gray
  
  border: 'rgba(255, 255, 255, 0.08)',
  borderLight: 'rgba(255, 255, 255, 0.04)',
  
  success: '#10B981',         // Emerald green
  error: '#EF4444',           // Coral red
  warning: '#F59E0B',         // Amber orange

  gradients: {
    primary: ['#8B5CF6', '#EC4899'] as [string, string], // Violet to pink
    secondary: ['#3B82F6', '#06B6D4'] as [string, string], // Blue to cyan
    dark: ['#12131E', '#090A10'] as [string, string],
    card: ['rgba(26, 28, 46, 0.8)', 'rgba(18, 19, 30, 0.8)'] as [string, string],
  }
};

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
};

export const Typography: Record<string, TextStyle> = {
  h1: {
    fontSize: 32,
    fontWeight: '800',
    color: Colors.text,
    letterSpacing: -0.5,
  },
  h2: {
    fontSize: 24,
    fontWeight: '700',
    color: Colors.text,
  },
  h3: {
    fontSize: 18,
    fontWeight: '600',
    color: Colors.text,
  },
  body: {
    fontSize: 15,
    fontWeight: '400',
    color: Colors.text,
    lineHeight: 22,
  },
  bodySecondary: {
    fontSize: 14,
    fontWeight: '400',
    color: Colors.textSecondary,
    lineHeight: 20,
  },
  caption: {
    fontSize: 12,
    fontWeight: '500',
    color: Colors.textMuted,
  },
  button: {
    fontSize: 16,
    fontWeight: '600',
    color: Colors.text,
  }
};
