// modules/social-poster/index.ts
import { requireOptionalNativeModule } from 'expo-modules-core';
import type {
  NativeShareOptions,
  NativeShareResult,
  NativeSocialPlatform,
  SocialPosterNativeModule,
} from './src/SocialPoster.types';

export type {
  NativeIosStrategy,
  NativeShareOptions,
  NativeShareResult,
  NativeSocialPlatform,
} from './src/SocialPoster.types';

const NativeSocialPoster =
  requireOptionalNativeModule<SocialPosterNativeModule>('SocialPoster');

export function isNativeSocialPosterAvailable(): boolean {
  return NativeSocialPoster !== null;
}

export async function isSocialAppInstalledAsync(
  platform: NativeSocialPlatform
): Promise<boolean> {
  if (!NativeSocialPoster) {
    return false;
  }
  return NativeSocialPoster.isAppInstalledAsync(platform);
}

export async function isAutoPosterAccessibilityEnabledAsync(): Promise<boolean> {
  if (!NativeSocialPoster) {
    return false;
  }
  try {
    return await NativeSocialPoster.isAccessibilityEnabledAsync();
  } catch {
    return false;
  }
}

export async function openAutoPosterAccessibilitySettingsAsync(): Promise<boolean> {
  if (!NativeSocialPoster) {
    return false;
  }
  try {
    return await NativeSocialPoster.openAccessibilitySettingsAsync();
  } catch {
    return false;
  }
}

export async function shareToSocialAppNativeAsync(
  options: NativeShareOptions
): Promise<NativeShareResult> {
  if (!NativeSocialPoster) {
    throw new Error(
      'Native SocialPoster module chưa được build (cần Development Build / EAS Build thay vì Expo Go).'
    );
  }
  return NativeSocialPoster.shareToAppAsync(options);
}
