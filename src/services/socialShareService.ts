// src/services/socialShareService.ts
import * as Clipboard from 'expo-clipboard';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { Linking, Platform, Share } from 'react-native';
import {
  isNativeSocialPosterAvailable,
  shareToSocialAppNativeAsync,
} from '../../modules/social-poster';
import {
  AdvancedSettings,
  LocalMediaItem,
  ShareActionResult,
  TargetPlatform,
} from '../types/post';

export function buildFinalCaption(
  caption: string,
  sourceUrl: string,
  includeSourceLink: boolean
): string {
  const clean = caption.trim();
  if (!includeSourceLink || !sourceUrl.trim()) {
    return clean;
  }
  return clean ? `${clean}\n\nNguồn: ${sourceUrl.trim()}` : sourceUrl.trim();
}

/**
 * 1-tap post dispatch to Zalo or Facebook on both iOS and Android:
 * - Native Dev/Production Build: uses custom Kotlin/Swift `SocialPoster` module
 *   - Android: jumps straight into Zalo (`com.zing.zalo`) or Facebook (`com.facebook.katana`)
 *     composer via ACTION_SEND / ACTION_SEND_MULTIPLE with all images + EXTRA_TEXT + clipboard copy.
 *   - iOS: opens native UIActivityViewController with CaptionActivityItemSource + UIImage[] (for
 *     Zalo/FB Share Extensions) OR saves photos to Library + copies caption + deep-links straight
 *     into `zalo://` / `fb://` based on user setting.
 * - Expo Go fallback: automatically copies caption, saves multi-images when needed, and triggers
 *   native Share / expo-sharing smoothly without crashing.
 */
export async function sharePostToSocial(params: {
  platform: TargetPlatform;
  caption: string;
  sourceUrl: string;
  images: LocalMediaItem[];
  settings: AdvancedSettings;
}): Promise<ShareActionResult> {
  const { platform, caption, sourceUrl, images, settings } = params;
  const finalText = buildFinalCaption(
    caption,
    sourceUrl,
    settings.includeSourceLink
  );
  const imageUris = images.map((img) => img.localUri).filter(Boolean);

  if (!finalText && imageUris.length === 0) {
    throw new Error('Chưa có nội dung hoặc ảnh để đăng.');
  }

  let copiedCaption = false;
  if (settings.autoCopyCaptionOnShare && finalText.length > 0) {
    await Clipboard.setStringAsync(finalText);
    copiedCaption = true;
  }

  // Primary path: Custom native module (Android direct Intent / iOS multi-image Share Sheet or Save+Open)
  if (isNativeSocialPosterAvailable()) {
    const res = await shareToSocialAppNativeAsync({
      platform,
      text: finalText,
      imageUris,
      copyToClipboard: settings.autoCopyCaptionOnShare,
      iosStrategy: settings.iosShareStrategy,
    });

    const appLabel = platform === 'zalo' ? 'Zalo' : 'Facebook';
    let message = `Đã chuyển sang ${appLabel} (${res.imageCount} ảnh).`;
    if (res.mode === 'ios_save_open') {
      message = `Đã lưu ${res.imageCount} ảnh mới nhất vào Thư viện & chép chữ → Mở ${appLabel} dán + chọn ảnh.`;
    } else if (res.mode === 'ios_share_sheet') {
      message =
        platform === 'zalo' && res.imageCount > 0
          ? `Chọn Zalo → Nhật ký (đã gửi ${res.imageCount} ảnh & tự chép chữ, chạm Dán vào ô nội dung).`
          : `Chọn biểu tượng ${appLabel} trong bảng chia sẻ (${res.imageCount} ảnh + chữ đã sẵn).`;
    } else if (res.autoPasteArmed) {
      message =
        platform === 'zalo'
          ? `Đang tự nhấn Nhật ký (Timeline) & dán chữ vào Zalo (${res.imageCount} ảnh)...`
          : `Đang tự dán chữ vào Facebook (${res.imageCount} ảnh)...`;
    } else if (res.copiedCaption) {
      message = `Đã mở ${appLabel} kèm ${res.imageCount} ảnh (bật Tự động nhấn Nhật ký để tự dán chữ).`;
    }

    return {
      success: true,
      platform,
      mode: res.mode,
      copiedCaption: res.copiedCaption || copiedCaption,
      imageCount: res.imageCount,
      message,
    };
  }

  // Fallback path (Expo Go / Web): smooth cross-platform share
  const appLabel = platform === 'zalo' ? 'Zalo' : 'Facebook';

  if (Platform.OS === 'ios' && settings.iosShareStrategy === 'save_and_open') {
    if (imageUris.length > 0) {
      const perm = await MediaLibrary.requestPermissionsAsync(true);
      if (perm.granted) {
        for (const uri of imageUris) {
          await MediaLibrary.saveToLibraryAsync(uri);
        }
      }
    }
    const scheme = platform === 'zalo' ? 'zalo://' : 'fb://';
    const canOpen = await Linking.canOpenURL(scheme);
    if (canOpen) {
      await Linking.openURL(scheme);
      return {
        success: true,
        platform,
        mode: 'ios_save_open',
        copiedCaption,
        imageCount: imageUris.length,
        message: `Đã lưu ${imageUris.length} ảnh & chép nội dung → Đang mở ${appLabel}.`,
      };
    }
  }

  if (imageUris.length === 1 && (await Sharing.isAvailableAsync())) {
    await Sharing.shareAsync(imageUris[0], {
      mimeType: images[0]?.mimeType || 'image/jpeg',
      dialogTitle: `Đăng lên ${appLabel}`,
    });
    return {
      success: true,
      platform,
      mode: 'fallback_sheet',
      copiedCaption,
      imageCount: 1,
      message: copiedCaption
        ? `Đã mở chia sẻ 1 ảnh & tự động sao chép nội dung cho ${appLabel}.`
        : `Đã mở chia sẻ 1 ảnh sang ${appLabel}.`,
    };
  }

  // Multiple images in Expo Go fallback: save extra images to gallery & share first image or text
  if (imageUris.length > 1) {
    const perm = await MediaLibrary.requestPermissionsAsync(true);
    if (perm.granted) {
      for (const uri of imageUris) {
        await MediaLibrary.saveToLibraryAsync(uri);
      }
    }
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(imageUris[0], {
        mimeType: images[0]?.mimeType || 'image/jpeg',
        dialogTitle: `Đăng lên ${appLabel} (còn ${imageUris.length - 1} ảnh đã lưu thư viện)`,
      });
    }
    return {
      success: true,
      platform,
      mode: 'fallback_sheet',
      copiedCaption,
      imageCount: imageUris.length,
      message: `Chế độ Expo Go: đã lưu cả ${imageUris.length} ảnh vào thư viện & chép chữ. Build native để gửi đa ảnh 1 chạm trực tiếp.`,
    };
  }

  await Share.share({
    message: finalText,
    title: `Đăng lên ${appLabel}`,
  });

  return {
    success: true,
    platform,
    mode: 'fallback_sheet',
    copiedCaption,
    imageCount: 0,
    message: `Đã mở chia sẻ nội dung sang ${appLabel}.`,
  };
}
