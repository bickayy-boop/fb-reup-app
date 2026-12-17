// src/components/QuickShareCard.tsx
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Colors, Radius, Spacing } from '../theme/colors';
import { TargetPlatform } from '../types/post';

interface QuickShareCardProps {
  onShare: (platform: TargetPlatform) => void;
  sharingPlatform: TargetPlatform | null;
  hasContent: boolean;
  androidAutoEnabled?: boolean;
  onOpenAccessibilitySettings?: () => void;
}

export function QuickShareCard({
  onShare,
  sharingPlatform,
  hasContent,
  androidAutoEnabled = false,
  onOpenAccessibilitySettings,
}: QuickShareCardProps) {
  const isBusy = sharingPlatform !== null;

  return (
    <View style={styles.card}>
      <Text style={styles.title}>3. Đăng nhanh lên mạng xã hội (1 chạm)</Text>

      {/* Facebook 1-Tap Button */}
      <Pressable
        onPress={() => onShare('facebook')}
        disabled={isBusy}
        style={({ pressed }) => [
          styles.ctaWrap,
          pressed && !isBusy && styles.pressed,
          (!hasContent || isBusy) && styles.dimmed,
        ]}
      >
        <LinearGradient
          colors={[Colors.fbStart, Colors.fbEnd]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.ctaButton}
        >
          {sharingPlatform === 'facebook' ? (
            <ActivityIndicator size="small" color={Colors.white} />
          ) : (
            <View style={styles.fbBadge}>
              <Text style={styles.fbBadgeText}>f</Text>
            </View>
          )}
          <Text style={styles.ctaText}>Đăng lên Facebook</Text>
        </LinearGradient>
      </Pressable>
      <Text style={styles.subLabel}>Chuyển sang FB • Sẵn ảnh & nội dung</Text>

      {/* Zalo 1-Tap Button */}
      <Pressable
        onPress={() => onShare('zalo')}
        disabled={isBusy}
        style={({ pressed }) => [
          styles.ctaWrap,
          styles.zaloSpacing,
          pressed && !isBusy && styles.pressed,
          (!hasContent || isBusy) && styles.dimmed,
        ]}
      >
        <LinearGradient
          colors={[Colors.zaloStart, Colors.zaloEnd]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.ctaButton}
        >
          {sharingPlatform === 'zalo' ? (
            <ActivityIndicator size="small" color={Colors.white} />
          ) : (
            <View style={styles.zaloBadge}>
              <Text style={styles.zaloBadgeText}>Zalo</Text>
            </View>
          )}
          <Text style={styles.ctaText}>Đăng lên Zalo</Text>
        </LinearGradient>
      </Pressable>
      <Text style={styles.subLabel}>Chuyển sang Zalo • Sẵn ảnh & nội dung</Text>

      <Text style={styles.footerHint}>
        👉 Tự động mở app, đính kèm ảnh và chữ.
      </Text>

      {Platform.OS === 'android' && onOpenAccessibilitySettings && (
        <Pressable
          onPress={onOpenAccessibilitySettings}
          style={({ pressed }) => [
            styles.autoPill,
            androidAutoEnabled && styles.autoPillActive,
            pressed && styles.pressed,
          ]}
        >
          <Ionicons
            name={androidAutoEnabled ? 'checkmark-circle' : 'flash-outline'}
            size={15}
            color={androidAutoEnabled ? Colors.successGreen : Colors.warning}
          />
          <Text
            style={[
              styles.autoPillText,
              androidAutoEnabled && styles.autoPillTextActive,
            ]}
          >
            {androidAutoEnabled
              ? 'Đã bật tự nhấn Nhật ký (Timeline) & dán tiêu đề'
              : 'Bật quyền Trợ năng để tự nhấn Nhật ký & dán tiêu đề Zalo'}
          </Text>
          <Ionicons
            name="chevron-forward"
            size={14}
            color={Colors.textMuted}
          />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    marginBottom: Spacing.xl,
  },
  title: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
    marginBottom: Spacing.md,
  },
  ctaWrap: {
    borderRadius: Radius.md,
    overflow: 'hidden',
  },
  zaloSpacing: {
    marginTop: 12,
  },
  ctaButton: {
    height: 48,
    borderRadius: Radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  fbBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: Colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fbBadgeText: {
    color: Colors.fbStart,
    fontSize: 17,
    fontWeight: '900',
    lineHeight: 20,
    marginTop: 1,
  },
  zaloBadge: {
    paddingHorizontal: 5,
    height: 22,
    borderRadius: 6,
    backgroundColor: Colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zaloBadgeText: {
    color: Colors.zaloStart,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: -0.3,
  },
  ctaText: {
    color: Colors.white,
    fontSize: 15.5,
    fontWeight: '700',
  },
  subLabel: {
    color: Colors.textSecondary,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 6,
  },
  footerHint: {
    color: Colors.textMuted,
    fontSize: 12,
    marginTop: 14,
  },
  pressed: {
    opacity: 0.88,
  },
  dimmed: {
    opacity: 0.68,
  },
  autoPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: Radius.md,
    backgroundColor: '#231D12',
    borderWidth: 1,
    borderColor: '#6E4F1D',
  },
  autoPillActive: {
    backgroundColor: '#0F2920',
    borderColor: '#1E6B50',
  },
  autoPillText: {
    flex: 1,
    color: '#FDE68A',
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 16,
  },
  autoPillTextActive: {
    color: '#A7F3D0',
  },
});
