// src/components/WebViewExtractorModal.tsx
import { Ionicons } from '@expo/vector-icons';
import React, { useRef, useState } from 'react';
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
import { FACEBOOK_WEBVIEW_EXTRACTOR_JS } from '../services/webViewScript';
import { Colors, Radius, Spacing } from '../theme/colors';
import { ExtractedRawPost } from '../types/post';

interface WebViewExtractorModalProps {
  visible: boolean;
  mode: 'extract' | 'login';
  targetUrl: string;
  onClose: () => void;
  onExtracted: (result: ExtractedRawPost) => void;
}

export function WebViewExtractorModal({
  visible,
  mode,
  targetUrl,
  onClose,
  onExtracted,
}: WebViewExtractorModalProps) {
  const webViewRef = useRef<WebView<Record<string, unknown>> | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [statusText, setStatusText] = useState(
    mode === 'login'
      ? 'Đăng nhập Facebook rồi bấm Xong để lưu phiên.'
      : 'Đang mở trang Facebook và quét nội dung...'
  );
  const hasAutoExtractedRef = useRef(false);

  const effectiveUrl =
    mode === 'login' ? 'https://m.facebook.com/' : targetUrl || 'https://m.facebook.com/';

  const triggerManualScrape = () => {
    setStatusText('Đang trích xuất chữ và ảnh từ trang hiện tại...');
    webViewRef.current?.injectJavaScript(`
      window.__FB_REUP_RUNNING__ = false;
      ${FACEBOOK_WEBVIEW_EXTRACTOR_JS}
    `);
  };

  const handleLoadEnd = () => {
    setIsLoading(false);
    if (mode === 'extract' && !hasAutoExtractedRef.current) {
      hasAutoExtractedRef.current = true;
      setStatusText('Đang đọc nội dung & ảnh từ bài viết...');
      webViewRef.current?.injectJavaScript(FACEBOOK_WEBVIEW_EXTRACTOR_JS);
    }
  };

  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const payload = JSON.parse(event.nativeEvent.data) as {
        type?: string;
        resolvedUrl?: string;
        caption?: string;
        imageUrls?: string[];
        blockedByLogin?: boolean;
      };

      if (payload.type !== 'EXTRACTION_RESULT') return;

      const caption = (payload.caption || '').trim();
      const imageUrls = Array.isArray(payload.imageUrls)
        ? payload.imageUrls
        : [];

      if (payload.blockedByLogin && !caption && imageUrls.length === 0) {
        setStatusText(
          'Facebook yêu cầu đăng nhập. Hãy đăng nhập ngay bên dưới rồi bấm "Lấy ngay".'
        );
        return;
      }

      if (!caption && imageUrls.length === 0) {
        setStatusText(
          'Chưa thấy ảnh/chữ. Cuộn tới bài viết rồi bấm "Lấy ngay".'
        );
        return;
      }

      onExtracted({
        sourceUrl: targetUrl,
        resolvedUrl: payload.resolvedUrl || targetUrl,
        caption,
        imageUrls,
        strategyUsed: 'webview_dom',
        blockedByLogin: false,
      });
    } catch {
      // Ignore unrelated postMessage payloads
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
      onShow={() => {
        hasAutoExtractedRef.current = false;
        setIsLoading(true);
        setStatusText(
          mode === 'login'
            ? 'Đăng nhập Facebook rồi bấm Xong để lưu phiên.'
            : 'Đang tải bài viết Facebook qua trình duyệt nhúng...'
        );
      }}
    >
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Pressable onPress={onClose} style={styles.headerBtn}>
            <Ionicons name="close" size={20} color={Colors.textPrimary} />
            <Text style={styles.headerBtnText}>
              {mode === 'login' ? 'Xong' : 'Đóng'}
            </Text>
          </Pressable>

          <Text style={styles.headerTitle} numberOfLines={1}>
            {mode === 'login' ? 'Đăng nhập Facebook' : 'Trình duyệt lấy bài'}
          </Text>

          {mode === 'extract' ? (
            <Pressable
              onPress={triggerManualScrape}
              style={styles.extractNowBtn}
            >
              <Text style={styles.extractNowText}>Lấy ngay</Text>
            </Pressable>
          ) : (
            <View style={styles.placeholderRight} />
          )}
        </View>

        <View style={styles.statusRow}>
          {isLoading && (
            <ActivityIndicator size="small" color={Colors.success} />
          )}
          <Text style={styles.statusText} numberOfLines={2}>
            {statusText}
          </Text>
        </View>

        <WebView<Record<string, unknown>>
          ref={webViewRef}
          source={{ uri: effectiveUrl }}
          userAgent={USER_AGENTS.mobile}
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          domStorageEnabled
          javaScriptEnabled
          startInLoadingState
          onLoadStart={() => setIsLoading(true)}
          onLoadEnd={handleLoadEnd}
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
  headerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  headerBtnText: {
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
    marginHorizontal: 8,
  },
  extractNowBtn: {
    backgroundColor: Colors.primaryStart,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.sm,
  },
  extractNowText: {
    color: Colors.white,
    fontSize: 12.5,
    fontWeight: '700',
  },
  placeholderRight: {
    width: 64,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    backgroundColor: Colors.bgBannerSuccess,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderBannerSuccess,
  },
  statusText: {
    flex: 1,
    color: Colors.textBannerSuccess,
    fontSize: 12,
    lineHeight: 16,
  },
  webview: {
    flex: 1,
    backgroundColor: Colors.white,
  },
});
