// modules/social-poster/src/SocialPoster.types.ts
export type NativeSocialPlatform = 'facebook' | 'zalo';
export type NativeIosStrategy = 'share_sheet' | 'save_and_open';

export interface NativeShareOptions {
  platform: NativeSocialPlatform;
  text: string;
  imageUris: string[];
  copyToClipboard: boolean;
  iosStrategy: NativeIosStrategy;
}

export interface NativeShareResult {
  launched: boolean;
  mode: 'native_direct' | 'ios_share_sheet' | 'ios_save_open';
  packageName?: string;
  activityType?: string;
  completed?: boolean;
  imageCount: number;
  copiedCaption: boolean;
  autoPasteArmed?: boolean;
}

export interface SocialPosterNativeModule {
  isAppInstalledAsync(platform: NativeSocialPlatform): Promise<boolean>;
  isAccessibilityEnabledAsync(): Promise<boolean>;
  openAccessibilitySettingsAsync(): Promise<boolean>;
  shareToAppAsync(options: NativeShareOptions): Promise<NativeShareResult>;
}
