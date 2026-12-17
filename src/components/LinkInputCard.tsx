// src/components/LinkInputCard.tsx
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Colors, Radius, Spacing } from '../theme/colors';
import { AdvancedSettings } from '../types/post';
import { AdvancedSettingsPanel } from './AdvancedSettingsPanel';

interface LinkInputCardProps {
  url: string;
  onChangeUrl: (val: string) => void;
  onPasteUrl: () => void;
  onExtract: () => void;
  isExtracting: boolean;
  settings: AdvancedSettings;
  onChangeSettings: (next: AdvancedSettings) => void;
  onOpenFbLogin: () => void;
}

export function LinkInputCard({
  url,
  onChangeUrl,
  onPasteUrl,
  onExtract,
  isExtracting,
  settings,
  onChangeSettings,
  onOpenFbLogin,
}: LinkInputCardProps) {
  const [showAdvanced, setShowAdvanced] = useState(false);

  return (
    <View style={styles.card}>
      <Text style={styles.title}>1. Link bài viết Facebook</Text>

      <View style={styles.inputRow}>
        <TextInput
          value={url}
          onChangeText={onChangeUrl}
          placeholder="https://www.facebook.com/share/..."
          placeholderTextColor={Colors.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="go"
          onSubmitEditing={onExtract}
          editable={!isExtracting}
          style={styles.input}
          selectionColor={Colors.primaryStart}
        />

        <Pressable
          onPress={onPasteUrl}
          disabled={isExtracting}
          style={({ pressed }) => [
            styles.pasteBtn,
            pressed && styles.pasteBtnPressed,
          ]}
        >
          <Text style={styles.pasteText}>Dán</Text>
        </Pressable>
      </View>

      <Pressable
        onPress={onExtract}
        disabled={isExtracting}
        style={({ pressed }) => [
          styles.extractWrap,
          pressed && !isExtracting && styles.pressed,
          isExtracting && styles.disabled,
        ]}
      >
        <LinearGradient
          colors={[Colors.primaryStart, Colors.primaryEnd]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.extractBtn}
        >
          {isExtracting ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color={Colors.white} />
              <Text style={styles.extractText}>Đang lấy nội dung & ảnh...</Text>
            </View>
          ) : (
            <Text style={styles.extractText}>Lấy nội dung & ảnh</Text>
          )}
        </LinearGradient>
      </Pressable>

      <Pressable
        onPress={() => setShowAdvanced((prev) => !prev)}
        style={styles.advancedToggle}
        hitSlop={6}
      >
        <Ionicons
          name={showAdvanced ? 'caret-down' : 'caret-forward'}
          size={12}
          color={Colors.textMuted}
        />
        <Text style={styles.advancedToggleText}>
          Cài đặt nâng cao (nếu link bị Facebook chặn)
        </Text>
      </Pressable>

      {showAdvanced && (
        <AdvancedSettingsPanel
          settings={settings}
          onChange={onChangeSettings}
          onOpenFbLogin={onOpenFbLogin}
        />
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
    marginBottom: Spacing.md,
  },
  title: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
    marginBottom: Spacing.md,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  input: {
    flex: 1,
    height: 44,
    backgroundColor: Colors.bgInput,
    borderWidth: 1,
    borderColor: Colors.borderInput,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    color: Colors.textPrimary,
    fontSize: 13.5,
  },
  pasteBtn: {
    height: 44,
    paddingHorizontal: 16,
    borderRadius: Radius.md,
    backgroundColor: Colors.bgPill,
    borderWidth: 1,
    borderColor: Colors.borderInput,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pasteBtnPressed: {
    backgroundColor: Colors.bgPillPressed,
  },
  pasteText: {
    color: Colors.textPrimary,
    fontSize: 13.5,
    fontWeight: '600',
  },
  extractWrap: {
    borderRadius: Radius.md,
    overflow: 'hidden',
  },
  extractBtn: {
    height: 46,
    borderRadius: Radius.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  extractText: {
    color: Colors.white,
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  pressed: {
    opacity: 0.88,
  },
  disabled: {
    opacity: 0.72,
  },
  advancedToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: Spacing.md,
  },
  advancedToggleText: {
    color: Colors.textMuted,
    fontSize: 12,
    fontWeight: '500',
  },
});
