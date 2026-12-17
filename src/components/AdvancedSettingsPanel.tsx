// src/components/AdvancedSettingsPanel.tsx
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Colors, Radius, Spacing } from '../theme/colors';
import {
  AdvancedSettings,
  ExtractionMode,
  FbPostMode,
  IosShareStrategy,
  UserAgentPreset,
} from '../types/post';

interface AdvancedSettingsPanelProps {
  settings: AdvancedSettings;
  onChange: (next: AdvancedSettings) => void;
  onOpenFbLogin: () => void;
}

const EXTRACTION_MODES: { value: ExtractionMode; label: string }[] = [
  { value: 'auto', label: 'Tự động' },
  { value: 'webview', label: 'WebView' },
  { value: 'http', label: 'HTTP nhanh' },
];

const UA_PRESETS: { value: UserAgentPreset; label: string }[] = [
  { value: 'mobile', label: 'Mobile' },
  { value: 'desktop', label: 'Desktop' },
  { value: 'crawler', label: 'Crawler' },
];

const FB_POST_MODES: { value: FbPostMode; label: string }[] = [
  { value: 'in_app_auto', label: 'Tự tạo bài trong app' },
  { value: 'native_app', label: 'Mở app Facebook' },
];

const IOS_STRATEGIES: { value: IosShareStrategy; label: string }[] = [
  { value: 'share_sheet', label: 'Gửi ảnh vào Nhật ký' },
  { value: 'save_and_open', label: 'Lưu ảnh + Mở Zalo' },
];

export function AdvancedSettingsPanel({
  settings,
  onChange,
  onOpenFbLogin,
}: AdvancedSettingsPanelProps) {
  const update = <K extends keyof AdvancedSettings>(
    key: K,
    value: AdvancedSettings[K]
  ) => {
    onChange({ ...settings, [key]: value });
  };

  return (
    <View style={styles.container}>
      {/* Extraction Mode */}
      <Text style={styles.label}>Chế độ lấy bài</Text>
      <View style={styles.segmentRow}>
        {EXTRACTION_MODES.map((opt) => {
          const active = settings.extractionMode === opt.value;
          return (
            <Pressable
              key={opt.value}
              onPress={() => update('extractionMode', opt.value)}
              style={[styles.segmentBtn, active && styles.segmentBtnActive]}
            >
              <Text
                style={[styles.segmentText, active && styles.segmentTextActive]}
              >
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* In-app FB login button for blocked/group links */}
      <Pressable
        onPress={onOpenFbLogin}
        style={({ pressed }) => [
          styles.loginBtn,
          pressed && styles.loginBtnPressed,
        ]}
      >
        <Ionicons name="log-in-outline" size={16} color={Colors.success} />
        <Text style={styles.loginBtnText}>
          Đăng nhập Facebook trong trình duyệt app (mở khoá link chặn)
        </Text>
      </Pressable>

      {/* Cookie Input */}
      <Text style={styles.label}>Cookie Facebook thủ công (tuỳ chọn)</Text>
      <TextInput
        value={settings.cookie}
        onChangeText={(val) => update('cookie', val)}
        placeholder="c_user=...; xs=...; datr=..."
        placeholderTextColor={Colors.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
        style={styles.input}
      />

      {/* User-Agent Preset */}
      <Text style={styles.label}>Giả lập User-Agent (HTTP)</Text>
      <View style={styles.segmentRow}>
        {UA_PRESETS.map((opt) => {
          const active = settings.userAgentPreset === opt.value;
          return (
            <Pressable
              key={opt.value}
              onPress={() => update('userAgentPreset', opt.value)}
              style={[styles.segmentBtn, active && styles.segmentBtnActive]}
            >
              <Text
                style={[styles.segmentText, active && styles.segmentTextActive]}
              >
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Facebook post mode + iOS Zalo share mode */}
      {Platform.OS === 'ios' && (
        <>
          <Text style={styles.label}>Kiểu đăng Facebook trên iOS</Text>
          <View style={styles.segmentRow}>
            {FB_POST_MODES.map((opt) => {
              const active = settings.fbPostMode === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  onPress={() => update('fbPostMode', opt.value)}
                  style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      active && styles.segmentTextActive,
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.label}>Kiểu đăng Zalo trên iOS</Text>
          <View style={styles.segmentRow}>
            {IOS_STRATEGIES.map((opt) => {
              const active = settings.iosShareStrategy === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  onPress={() => update('iosShareStrategy', opt.value)}
                  style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      active && styles.segmentTextActive,
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </>
      )}

      {/* Optional custom API proxy */}
      <Text style={styles.label}>API Proxy tự host (tuỳ chọn)</Text>
      <TextInput
        value={settings.customApiEndpoint}
        onChangeText={(val) => update('customApiEndpoint', val)}
        placeholder="https://your-server.com/api/extract"
        placeholderTextColor={Colors.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        style={styles.input}
      />

      {/* Switches */}
      <View style={styles.switchRow}>
        <Text style={styles.switchLabel}>Tự bấm nút ĐĂNG trên Facebook</Text>
        <Switch
          value={settings.fbAutoSubmitPost}
          onValueChange={(val) => update('fbAutoSubmitPost', val)}
          trackColor={{ false: Colors.bgPill, true: Colors.primaryStart }}
          thumbColor={Colors.white}
        />
      </View>

      <View style={styles.switchRow}>
        <Text style={styles.switchLabel}>Tự chép nội dung khi bấm đăng</Text>
        <Switch
          value={settings.autoCopyCaptionOnShare}
          onValueChange={(val) => update('autoCopyCaptionOnShare', val)}
          trackColor={{ false: Colors.bgPill, true: Colors.primaryStart }}
          thumbColor={Colors.white}
        />
      </View>

      <View style={styles.switchRow}>
        <Text style={styles.switchLabel}>Đính kèm link nguồn cuối bài</Text>
        <Switch
          value={settings.includeSourceLink}
          onValueChange={(val) => update('includeSourceLink', val)}
          trackColor={{ false: Colors.bgPill, true: Colors.primaryStart }}
          thumbColor={Colors.white}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: Spacing.md,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Colors.borderSubtle,
    gap: 8,
  },
  label: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 4,
  },
  segmentRow: {
    flexDirection: 'row',
    gap: 6,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: Radius.sm,
    backgroundColor: Colors.bgInput,
    borderWidth: 1,
    borderColor: Colors.borderInput,
    alignItems: 'center',
  },
  segmentBtnActive: {
    backgroundColor: '#1B335E',
    borderColor: Colors.primaryStart,
  },
  segmentText: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  segmentTextActive: {
    color: Colors.white,
  },
  loginBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: Radius.sm,
    backgroundColor: '#122645',
    borderWidth: 1,
    borderColor: Colors.borderAccent,
    marginTop: 4,
  },
  loginBtnPressed: {
    opacity: 0.8,
  },
  loginBtnText: {
    flex: 1,
    color: Colors.textBannerSuccess,
    fontSize: 12,
    fontWeight: '600',
  },
  input: {
    backgroundColor: Colors.bgInput,
    borderWidth: 1,
    borderColor: Colors.borderInput,
    borderRadius: Radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: Colors.textPrimary,
    fontSize: 12,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 2,
  },
  switchLabel: {
    color: Colors.textSecondary,
    fontSize: 12.5,
    fontWeight: '500',
  },
});
