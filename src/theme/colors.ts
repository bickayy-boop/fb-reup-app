// src/theme/colors.ts
export const Colors = {
  // Deep midnight navy canvas matching mockup
  bgCanvas: '#09101D',
  bgHeader: '#0B1322',
  bgCard: '#111C31',
  bgCardInner: '#0C1526',
  bgInput: '#0A1220',
  bgBannerSuccess: '#13243E',
  bgBannerError: '#2D1622',
  bgBannerLoading: '#14223B',
  bgPill: '#263449',
  bgPillPressed: '#334663',

  // Borders
  borderSubtle: '#1E2E4A',
  borderInput: '#26395B',
  borderBannerSuccess: '#23406E',
  borderBannerError: '#69263A',
  borderAccent: '#325288',

  // Text
  textPrimary: '#F1F5F9',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',
  textBannerSuccess: '#BFDBFE',
  textBannerError: '#FCA5A5',

  // Brand & Actions
  primaryStart: '#2563EB',
  primaryEnd: '#1D4ED8',
  fbStart: '#1877F2',
  fbEnd: '#1565D8',
  zaloStart: '#0091FF',
  zaloEnd: '#00B4D8',

  // Status & Destructive
  danger: '#DC2626',
  dangerPressed: '#B91C1C',
  success: '#38BDF8',
  successGreen: '#22C55E',
  warning: '#F59E0B',
  white: '#FFFFFF',
  overlay: 'rgba(5, 10, 20, 0.82)',
} as const;

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
} as const;

export const Radius = {
  sm: 8,
  md: 12,
  lg: 14,
  xl: 18,
  full: 999,
} as const;
