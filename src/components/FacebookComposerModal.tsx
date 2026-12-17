// src/components/FacebookComposerModal.tsx
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { File } from 'expo-file-system';
import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import WebView, { WebViewMessageEvent } from 'react-native-webview';
import { USER_AGENTS } from '../constants/userAgents';
import {
  buildFacebookAutoComposeScript,
  EncodedImagePayload,
} from '../services/fbComposerScript';
import { Colors, Radius, Spacing } from '../theme/colors';
import { LocalMediaItem } from '../types/post';

interface FacebookComposerModalProps {
  visible: boolean;
  caption: string;
  images: LocalMediaItem[];
  autoSubmit: boolean;
  onClose: () => void;
  onPostSubmitted?: () => void;
  onFallbackToNativeApp: () => void;
}

const FB_MOBILE_HOME = 'https://m.facebook.com/';

export function FacebookComposerModal({
  visible,
  caption,
  images,
  autoSubmit,
  onClose,
  onPostSubmitted,
  onFallbackToNativeApp,
}: FacebookComposerModalProps) {
  const webViewRef = useRef<WebView<Record<string, unknown>> | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isPreparingFiles, setIsPreparingFiles] = useState(false);
  const [phase, setPhase] = useState<string>('loading');
  const [statusText, setStatusText] = useState(
    'Đang mở Facebook và chuẩn bị tự điền chữ + ảnh...'
  );
  const [encodedImages, setEncodedImages] = useState<EncodedImagePayload[]>([]);
  const injectedForUrlRef = useRef<string>('');

  // Pre-encode local images to base64 whenever modal opens
  useEffect(() => {
    if (!visible) {
      injectedForUrlRef.current = '';
      return;
    }

    let cancelled = false;
    setPhase('loading');
    setStatusText('Đang nạp ảnh & nội dung vào khung đăng bài Facebook...');
    setIsPreparingFiles(true);

    void (async () => {
      if (caption.trim().length > 0) {
        await Clipboard.setStringAsync(caption.trim());
      }

      const payloads: EncodedImagePayload[] = [];
      for (let i = 0; i < Math.min(images.length, 10); i++) {
        const item = images[i];
        try {
          const f = new File(item.localUri);
          if (!f.exists) continue;
          const b64 = await f.base64();
          if (b64 && b64.length > 0) {
            const ext =
              item.mimeType === 'image/png'
                ? 'png'
                : item.mimeType === 'image/webp'
                  ? 'webp'
                  : 'jpg';
            payloads.push({
              name: `fb_reup_${i + 1}.${ext}`,
              mimeType: item.mimeType || 'image/jpeg',
              base64: b64,
            });
          }
        } catch {
          // Skip unreadable image file
        }
      }

      if (!cancelled) {
        setEncodedImages(payloads);
        setIsPreparingFiles(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [visible, caption, images]);

  const injectComposerAutomation = useCallback(() => {
    if (isPreparingFiles) return;
    const script = buildFacebookAutoComposeScript(caption, encodedImages, {
      autoSubmit,
    });
    webViewRef.current?.injectJavaScript(script);
  }, [caption, encodedImages, isPreparingFiles, autoSubmit]);

  // If images finish encoding after the WebView already loaded, run automation immediately
  useEffect(() => {
    if (visible && !isPreparingFiles && !isLoading) {
      injectComposerAutomation();
    }
  }, [visible, isPreparingFiles, isLoading, injectComposerAutomation]);

  const handleLoadEnd = (url: string) => {
    setIsLoading(false);
    if (isPreparingFiles) return;
    if (injectedForUrlRef.current !== url) {
      injectedForUrlRef.current = url;
      injectComposerAutomation();
    }
  };

  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const data = JSON.parse(event.nativeEvent.data) as {
        type?: string;
        phase?: string;
        message?: string;
      };
      if (data.type !== 'FB_COMPOSER_STATUS') return;
      if (data.phase) setPhase(data.phase);
      if (data.message) setStatusText(data.message);
      if (data.phase === 'ready' || data.phase === 'posted') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
      if (data.phase === 'posted') {
        onPostSubmitted?.();
      }
    } catch {
      // Ignore unrelated webview messages
    }
  };

  const isReady = phase === 'ready' || phase === 'posted';
  const isLoginNeeded = phase === 'login_required';

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Pressable onPress={onClose} style={styles.closeBtn}>
            <Ionicons name="close" size={20} color={Colors.textPrimary} />
            <Text style={styles.closeText}>Đóng</Text>
          </Pressable>

          <Text style={styles.headerTitle} numberOfLines={1}>
            Đăng bài Facebook
          </Text>

          <Pressable
            onPress={() => {
              setStatusText('Đang tự điền lại nội dung & ảnh...');
              injectComposerAutomation();
            }}
            style={styles.refillBtn}
          >
            <Ionicons name="sparkles" size={14} color={Colors.white} />
            <Text style={styles.refillText}>Tự điền lại</Text>
          </Pressable>
        </View>

        <View
          style={[
            styles.banner,
            isReady && styles.bannerSuccess,
            isLoginNeeded && styles.bannerWarning,
          ]}
        >
          {(isLoading || isPreparingFiles) && !isReady && !isLoginNeeded && (
            <ActivityIndicator size="small" color={Colors.success} />
          )}
          {isReady && (
            <Ionicons
              name="checkmark-circle"
              size={18}
              color={Colors.successGreen}
            />
          )}
          {isLoginNeeded && (
            <Ionicons
              name="lock-open-outline"
              size={18}
              color={Colors.warning}
            />
          )}
          <Text style={styles.bannerText} numberOfLines={2}>
            {statusText}
          </Text>

          <Pressable
            onPress={() => {
              onClose();
              onFallbackToNativeApp();
            }}
            style={styles.switchNativeBtn}
          >
            <Text style={styles.switchNativeText}>Mở app FB</Text>
          </Pressable>
        </View>

        <WebView<Record<string, unknown>>
          ref={webViewRef}
          source={{ uri: FB_MOBILE_HOME }}
          userAgent={USER_AGENTS.mobile}
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          domStorageEnabled
          javaScriptEnabled
          allowsBackForwardNavigationGestures
          onLoadStart={() => setIsLoading(true)}
          onLoadEnd={(e) => handleLoadEnd(e.nativeEvent.url || FB_MOBILE_HOME)}
          onMessage={handleMessage}
          style={styles.webview}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.bgCanvas,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    backgroundColor: Colors.bgHeader,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderSubtle,
  },
  closeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 4,
  },
  closeText: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
    marginHorizontal: 6,
  },
  refillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.fbStart,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.sm,
  },
  refillText: {
    color: Colors.white,
    fontSize: 12,
    fontWeight: '700',
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    backgroundColor: Colors.bgBannerSuccess,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderBannerSuccess,
  },
  bannerSuccess: {
    backgroundColor: '#102A22',
    borderBottomColor: '#1D5E47',
  },
  bannerWarning: {
    backgroundColor: '#2B2212',
    borderBottomColor: '#6E4F1D',
  },
  bannerText: {
    flex: 1,
    color: Colors.textBannerSuccess,
    fontSize: 12,
    lineHeight: 16,
  },
  switchNativeBtn: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: Radius.sm,
    backgroundColor: Colors.bgPill,
    borderWidth: 1,
    borderColor: Colors.borderInput,
  },
  switchNativeText: {
    color: Colors.textPrimary,
    fontSize: 11,
    fontWeight: '600',
  },
  webview: {
    flex: 1,
    backgroundColor: Colors.white,
  },
});
