// src/types/post.ts
export type ExtractionMode = 'auto' | 'webview' | 'http';
export type UserAgentPreset = 'mobile' | 'desktop' | 'crawler' | 'custom';
export type IosShareStrategy = 'share_sheet' | 'save_and_open';
export type FbPostMode = 'in_app_auto' | 'native_app';
export type TargetPlatform = 'facebook' | 'zalo';

export interface LocalMediaItem {
  id: string;
  /** Original remote URL (empty when added from device gallery) */
  remoteUrl?: string;
  /** Local file:// URI saved in app cache or picked from gallery */
  localUri: string;
  width?: number;
  height?: number;
  mimeType: string;
}

export interface ExtractedRawPost {
  sourceUrl: string;
  resolvedUrl: string;
  caption: string;
  imageUrls: string[];
  authorName?: string;
  strategyUsed: 'relay_json' | 'opengraph' | 'mbasic' | 'webview_dom' | 'custom_api';
  blockedByLogin?: boolean;
}

export interface AdvancedSettings {
  extractionMode: ExtractionMode;
  cookie: string;
  userAgentPreset: UserAgentPreset;
  customUserAgent: string;
  customApiEndpoint: string;
  fbPostMode: FbPostMode;
  fbAutoSubmitPost: boolean;
  iosShareStrategy: IosShareStrategy;
  autoCopyCaptionOnShare: boolean;
  includeSourceLink: boolean;
}

export interface HistoryItem {
  id: string;
  sourceUrl: string;
  caption: string;
  imageUrls: string[];
  localImages: LocalMediaItem[];
  createdAt: number;
}

export type StatusKind = 'idle' | 'loading' | 'success' | 'warning' | 'error';

export interface StatusState {
  kind: StatusKind;
  message: string;
}

export interface ShareActionResult {
  success: boolean;
  platform: TargetPlatform;
  mode: 'native_direct' | 'ios_share_sheet' | 'ios_save_open' | 'fallback_sheet';
  copiedCaption: boolean;
  imageCount: number;
  message: string;
}

export const DEFAULT_ADVANCED_SETTINGS: AdvancedSettings = {
  extractionMode: 'auto',
  cookie: '',
  userAgentPreset: 'mobile',
  customUserAgent: '',
  customApiEndpoint: '',
  fbPostMode: 'in_app_auto',
  fbAutoSubmitPost: true,
  iosShareStrategy: 'share_sheet',
  autoCopyCaptionOnShare: true,
  includeSourceLink: false,
};
