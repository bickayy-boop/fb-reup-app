// src/screens/HomeScreen.tsx
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  AppState,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  isAutoPosterAccessibilityEnabledAsync,
  openAutoPosterAccessibilitySettingsAsync,
} from '../../modules/social-poster';
import { ContentEditorCard } from '../components/ContentEditorCard';
import { FacebookComposerModal } from '../components/FacebookComposerModal';
import { HistoryModal } from '../components/HistoryModal';
import { ImageManagerModal } from '../components/ImageManagerModal';
import { LinkInputCard } from '../components/LinkInputCard';
import { QuickShareCard } from '../components/QuickShareCard';
import { StatusBanner } from '../components/StatusBanner';
import { WebViewExtractorModal } from '../components/WebViewExtractorModal';
import {
  clearCachedMediaFiles,
  downloadImagesToCache,
  extractFacebookPostViaHttp,
} from '../services/facebookExtractor';
import { normalizeFacebookUrl } from '../services/htmlParser';
import {
  buildFinalCaption,
  sharePostToSocial,
} from '../services/socialShareService';
import {
  clearHistory,
  loadAdvancedSettings,
  loadHistory,
  pushHistoryItem,
  removeHistoryItem,
  saveAdvancedSettings,
} from '../services/storageService';
import { Colors, Radius, Spacing } from '../theme/colors';
import {
  AdvancedSettings,
  DEFAULT_ADVANCED_SETTINGS,
  ExtractedRawPost,
  HistoryItem,
  LocalMediaItem,
  StatusState,
  TargetPlatform,
} from '../types/post';

export function HomeScreen() {
  const [url, setUrl] = useState('');
  const [caption, setCaption] = useState('');
  const [images, setImages] = useState<LocalMediaItem[]>([]);
  const [status, setStatus] = useState<StatusState>({
    kind: 'idle',
    message: 'Dán link bài viết Facebook để tự động lấy ảnh & nội dung.',
  });
  const [isExtracting, setIsExtracting] = useState(false);
  const [sharingPlatform, setSharingPlatform] = useState<TargetPlatform | null>(
    null
  );
  const [settings, setSettings] = useState<AdvancedSettings>(
    DEFAULT_ADVANCED_SETTINGS
  );
  const [history, setHistory] = useState<HistoryItem[]>([]);

  // Modal states
  const [showImageManager, setShowImageManager] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showFbComposer, setShowFbComposer] = useState(false);
  const [androidAutoEnabled, setAndroidAutoEnabled] = useState(false);
  const [webViewModal, setWebViewModal] = useState<{
    visible: boolean;
    mode: 'extract' | 'login';
    targetUrl: string;
  }>({
    visible: false,
    mode: 'extract',
    targetUrl: '',
  });

  const refreshAndroidAccessibilityStatus = useCallback(async () => {
    if (Platform.OS !== 'android') return;
    const enabled = await isAutoPosterAccessibilityEnabledAsync();
    setAndroidAutoEnabled(enabled);
  }, []);

  useEffect(() => {
    void (async () => {
      const [loadedSettings, loadedHistory] = await Promise.all([
        loadAdvancedSettings(),
        loadHistory(),
      ]);
      setSettings(loadedSettings);
      setHistory(loadedHistory);
      await refreshAndroidAccessibilityStatus();
    })();
  }, [refreshAndroidAccessibilityStatus]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void refreshAndroidAccessibilityStatus();
      }
    });
    return () => sub.remove();
  }, [refreshAndroidAccessibilityStatus]);

  const handleOpenAccessibilitySettings = useCallback(() => {
    Alert.alert(
      'Bật tự động nhấn Nhật ký & dán chữ',
      'Trong màn Trợ năng (Accessibility) vừa mở, tìm mục "FB Reup Tự động đăng Zalo / FB" rồi gạt BẬT 1 lần duy nhất.\n\nTừ lần sau bấm "Đăng lên Zalo" là app tự bấm Nhật ký (Timeline) và tự dán tiêu đề vào khung bài viết luôn.',
      [
        { text: 'Huỷ', style: 'cancel' },
        {
          text: 'Mở Cài đặt Trợ năng',
          onPress: () => {
            void openAutoPosterAccessibilitySettingsAsync();
          },
        },
      ]
    );
  }, []);

  const handleUpdateSettings = useCallback((next: AdvancedSettings) => {
    setSettings(next);
    void saveAdvancedSettings(next);
  }, []);

  const finalizeExtractedPost = useCallback(
    async (raw: ExtractedRawPost) => {
      setStatus({
        kind: 'loading',
        message:
          raw.imageUrls.length > 0
            ? `Đang tải ${raw.imageUrls.length} ảnh về máy...`
            : 'Đang hoàn tất nội dung bài viết...',
      });

      const localImages = await downloadImagesToCache(raw.imageUrls, settings);
      setCaption(raw.caption);
      setImages(localImages);

      const summaryParts: string[] = [];
      if (localImages.length > 0) {
        summaryParts.push(`${localImages.length} ảnh`);
      }
      if (raw.caption.trim().length > 0) {
        summaryParts.push('nội dung');
      }

      if (summaryParts.length > 0) {
        setStatus({
          kind: 'success',
          message: `Đã lấy ${summaryParts.join(' và ')}.`,
        });
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

        const historyEntry: HistoryItem = {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          sourceUrl: raw.sourceUrl,
          caption: raw.caption,
          imageUrls: raw.imageUrls,
          localImages,
          createdAt: Date.now(),
        };
        const nextHistory = await pushHistoryItem(historyEntry);
        setHistory(nextHistory);
      } else {
        setStatus({
          kind: 'warning',
          message:
            'Không lấy được nội dung hoặc ảnh. Hãy mở Cài đặt nâng cao và đăng nhập Facebook trong app.',
        });
      }
    },
    [settings]
  );

  const handlePasteUrl = useCallback(async () => {
    try {
      const clip = await Clipboard.getStringAsync();
      if (!clip || !clip.trim()) {
        setStatus({
          kind: 'warning',
          message: 'Bộ nhớ tạm đang trống, chưa có link để dán.',
        });
        return;
      }
      setUrl(clip.trim());
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setStatus({
        kind: 'success',
        message: 'Đã dán link từ bộ nhớ tạm. Bấm "Lấy nội dung & ảnh".',
      });
    } catch {
      setStatus({
        kind: 'error',
        message: 'Không đọc được bộ nhớ tạm.',
      });
    }
  }, []);

  const handleExtract = useCallback(async () => {
    let normalizedUrl: string;
    try {
      normalizedUrl = normalizeFacebookUrl(url);
      setUrl(normalizedUrl);
    } catch (err) {
      setStatus({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Link không hợp lệ.',
      });
      return;
    }

    // Direct WebView mode
    if (settings.extractionMode === 'webview') {
      setWebViewModal({
        visible: true,
        mode: 'extract',
        targetUrl: normalizedUrl,
      });
      return;
    }

    setIsExtracting(true);
    setStatus({
      kind: 'loading',
      message: 'Đang phân tích link và lấy nội dung bài viết...',
    });

    try {
      const raw = await extractFacebookPostViaHttp(normalizedUrl, settings);
      const hasAnyData =
        raw.caption.trim().length > 0 || raw.imageUrls.length > 0;
      const captionLooksTruncated = /\.\.\.$|…$/.test(raw.caption.trim());

      if ((!hasAnyData || captionLooksTruncated) && settings.extractionMode === 'auto') {
        setIsExtracting(false);
        setStatus({
          kind: 'warning',
          message: !hasAnyData
            ? 'Link bị Facebook chặn lấy nhanh → Đang mở trình duyệt nhúng để lấy đầy đủ...'
            : 'Nội dung bị rút gọn → Đang mở trình duyệt nhúng lấy trọn bài viết...',
        });
        setWebViewModal({
          visible: true,
          mode: 'extract',
          targetUrl: normalizedUrl,
        });
        return;
      }

      if (!hasAnyData) {
        setStatus({
          kind: 'error',
          message:
            'Facebook chặn lấy trực tiếp. Hãy chuyển sang chế độ Tự động / WebView trong Cài đặt nâng cao.',
        });
        return;
      }

      await finalizeExtractedPost(raw);
    } catch (err) {
      setStatus({
        kind: 'error',
        message:
          err instanceof Error
            ? `Lỗi khi lấy bài: ${err.message}`
            : 'Không thể tải bài viết Facebook.',
      });
    } finally {
      setIsExtracting(false);
    }
  }, [url, settings, finalizeExtractedPost]);

  const handleWebViewExtracted = useCallback(
    async (raw: ExtractedRawPost) => {
      setWebViewModal((prev) => ({ ...prev, visible: false }));
      setIsExtracting(true);
      try {
        await finalizeExtractedPost(raw);
      } finally {
        setIsExtracting(false);
      }
    },
    [finalizeExtractedPost]
  );

  const handleCopyCaption = useCallback(async () => {
    if (!caption.trim()) {
      setStatus({
        kind: 'warning',
        message: 'Chưa có nội dung chữ để sao chép.',
      });
      return;
    }
    await Clipboard.setStringAsync(caption.trim());
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setStatus({
      kind: 'success',
      message: 'Đã sao chép nội dung bài viết.',
    });
  }, [caption]);

  const handleClearAll = useCallback(() => {
    setCaption('');
    setImages([]);
    clearCachedMediaFiles();
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setStatus({
      kind: 'idle',
      message: 'Đã xoá nội dung và ảnh.',
    });
  }, []);

  const handleAddImagesFromGallery = useCallback(async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setStatus({
        kind: 'error',
        message: 'Cần cấp quyền truy cập Thư viện ảnh để thêm ảnh.',
      });
      return;
    }

    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: 20,
      quality: 0.95,
    });

    if (picked.canceled || picked.assets.length === 0) return;

    const added: LocalMediaItem[] = picked.assets.map((asset, idx) => ({
      id: `local_${Date.now()}_${idx}`,
      localUri: asset.uri,
      width: asset.width,
      height: asset.height,
      mimeType: asset.mimeType || 'image/jpeg',
    }));

    setImages((prev) => {
      const next = [...prev, ...added];
      setStatus({
        kind: 'success',
        message: `Đã đính kèm tổng cộng ${next.length} ảnh.`,
      });
      return next;
    });
  }, []);

  const handleRemoveImage = useCallback((id: string) => {
    setImages((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handleMoveImage = useCallback((index: number, direction: -1 | 1) => {
    setImages((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  }, []);

  const dispatchNativeShare = useCallback(
    async (platform: TargetPlatform) => {
      setSharingPlatform(platform);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

      try {
        const result = await sharePostToSocial({
          platform,
          caption,
          sourceUrl: url,
          images,
          settings,
        });
        setStatus({
          kind: 'success',
          message: result.message,
        });
      } catch (err) {
        setStatus({
          kind: 'error',
          message:
            err instanceof Error
              ? err.message
              : `Không thể chuyển sang ${platform === 'zalo' ? 'Zalo' : 'Facebook'}.`,
        });
      } finally {
        setSharingPlatform(null);
      }
    },
    [caption, images, url, settings]
  );

  const handleShare = useCallback(
    async (platform: TargetPlatform) => {
      if (!caption.trim() && images.length === 0) {
        setStatus({
          kind: 'warning',
          message: 'Hãy lấy nội dung hoặc thêm ảnh trước khi đăng.',
        });
        return;
      }

      // On iOS, default Facebook posting opens the in-app Auto-Composer WebView that
      // automatically opens "Bạn đang nghĩ gì?", fills caption, and injects all images.
      if (
        platform === 'facebook' &&
        Platform.OS === 'ios' &&
        settings.fbPostMode === 'in_app_auto'
      ) {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        setShowFbComposer(true);
        return;
      }

      // On Android, when posting to Zalo without Accessibility enabled yet, offer a quick 1-time prompt
      // (while still letting user proceed immediately if they want).
      if (
        platform === 'zalo' &&
        Platform.OS === 'android' &&
        !androidAutoEnabled
      ) {
        const enabledNow = await isAutoPosterAccessibilityEnabledAsync();
        setAndroidAutoEnabled(enabledNow);
        if (!enabledNow) {
          Alert.alert(
            'Chưa bật tự động nhấn Nhật ký & dán chữ',
            'Bật Trợ năng (Accessibility) cho "FB Reup Tự động đăng Zalo / FB" để khi bấm Đăng lên Zalo, app tự nhấn Nhật ký (Timeline) và tự dán tiêu đề cho mày.',
            [
              {
                text: 'Mở Zalo luôn',
                onPress: () => {
                  void dispatchNativeShare('zalo');
                },
              },
              {
                text: 'Bật Trợ năng ngay',
                onPress: () => {
                  void openAutoPosterAccessibilitySettingsAsync();
                },
              },
            ]
          );
          return;
        }
      }

      await dispatchNativeShare(platform);
    },
    [
      caption,
      images,
      settings.fbPostMode,
      androidAutoEnabled,
      dispatchNativeShare,
    ]
  );

  const handleSelectHistoryItem = useCallback(
    async (item: HistoryItem) => {
      setShowHistory(false);
      setUrl(item.sourceUrl);
      setCaption(item.caption);

      if (item.localImages.length > 0) {
        setImages(item.localImages);
        setStatus({
          kind: 'success',
          message: `Đã khôi phục bài viết (${item.localImages.length} ảnh).`,
        });
      } else if (item.imageUrls.length > 0) {
        setIsExtracting(true);
        setStatus({
          kind: 'loading',
          message: 'Đang tải lại ảnh từ lịch sử...',
        });
        const redownloaded = await downloadImagesToCache(
          item.imageUrls,
          settings
        );
        setImages(redownloaded);
        setIsExtracting(false);
        setStatus({
          kind: 'success',
          message: `Đã khôi phục bài viết (${redownloaded.length} ảnh).`,
        });
      } else {
        setImages([]);
        setStatus({
          kind: 'success',
          message: 'Đã khôi phục nội dung bài viết.',
        });
      }
    },
    [settings]
  );

  const hasContent = caption.trim().length > 0 || images.length > 0;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Top App Bar matching mockup */}
        <View style={styles.header}>
          <Text style={styles.headerTitle}>FB → FB / Zalo</Text>

          <Pressable
            onPress={() => setShowHistory(true)}
            style={({ pressed }) => [
              styles.historyBtn,
              pressed && styles.pressed,
            ]}
            accessibilityLabel="Lịch sử bài đã lấy"
          >
            <Ionicons
              name="time-outline"
              size={18}
              color={Colors.textSecondary}
            />
            {history.length > 0 && (
              <Text style={styles.historyCount}>{history.length}</Text>
            )}
          </Pressable>
        </View>

        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <StatusBanner status={status} />

          <LinkInputCard
            url={url}
            onChangeUrl={setUrl}
            onPasteUrl={handlePasteUrl}
            onExtract={handleExtract}
            isExtracting={isExtracting}
            settings={settings}
            onChangeSettings={handleUpdateSettings}
            onOpenFbLogin={() =>
              setWebViewModal({
                visible: true,
                mode: 'login',
                targetUrl: 'https://m.facebook.com/',
              })
            }
          />

          <ContentEditorCard
            caption={caption}
            onChangeCaption={setCaption}
            images={images}
            onCopyCaption={handleCopyCaption}
            onClearAll={handleClearAll}
            onOpenImageManager={() => setShowImageManager(true)}
            onAddImagesFromGallery={handleAddImagesFromGallery}
          />

          <QuickShareCard
            onShare={handleShare}
            sharingPlatform={sharingPlatform}
            hasContent={hasContent}
            androidAutoEnabled={androidAutoEnabled}
            onOpenAccessibilitySettings={handleOpenAccessibilitySettings}
          />
        </ScrollView>
      </KeyboardAvoidingView>

      <ImageManagerModal
        visible={showImageManager}
        images={images}
        onClose={() => setShowImageManager(false)}
        onRemoveImage={handleRemoveImage}
        onMoveImage={handleMoveImage}
        onAddImages={handleAddImagesFromGallery}
      />

      <WebViewExtractorModal
        visible={webViewModal.visible}
        mode={webViewModal.mode}
        targetUrl={webViewModal.targetUrl}
        onClose={() => setWebViewModal((prev) => ({ ...prev, visible: false }))}
        onExtracted={handleWebViewExtracted}
      />

      <FacebookComposerModal
        visible={showFbComposer}
        caption={buildFinalCaption(caption, url, settings.includeSourceLink)}
        images={images}
        autoSubmit={settings.fbAutoSubmitPost}
        onClose={() => setShowFbComposer(false)}
        onPostSubmitted={() => {
          setStatus({
            kind: 'success',
            message: `Đã tự động đăng bài viết kèm ${images.length} ảnh lên Facebook!`,
          });
        }}
        onFallbackToNativeApp={() => {
          void dispatchNativeShare('facebook');
        }}
      />

      <HistoryModal
        visible={showHistory}
        items={history}
        onClose={() => setShowHistory(false)}
        onSelect={handleSelectHistoryItem}
        onDelete={async (id) => {
          const next = await removeHistoryItem(id);
          setHistory(next);
        }}
        onClearAll={async () => {
          await clearHistory();
          setHistory([]);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.bgCanvas,
  },
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.md,
    backgroundColor: Colors.bgCanvas,
  },
  headerTitle: {
    color: Colors.textPrimary,
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  historyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.full,
  },
  historyCount: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  scrollContent: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: 32,
  },
  pressed: {
    opacity: 0.8,
  },
});
