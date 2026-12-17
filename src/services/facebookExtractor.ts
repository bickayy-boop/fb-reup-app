// src/services/facebookExtractor.ts
import { Directory, File, Paths } from 'expo-file-system';
import { resolveUserAgent, USER_AGENTS } from '../constants/userAgents';
import {
  AdvancedSettings,
  ExtractedRawPost,
  LocalMediaItem,
} from '../types/post';
import {
  deduplicateImageUrls,
  normalizeFacebookUrl,
  parseFacebookHtml,
  toMbasicUrl,
  toMobileUrl,
} from './htmlParser';

const MEDIA_CACHE_DIR_NAME = 'fb_reup_media';

function buildBrowserHeaders(userAgent: string, cookie?: string): Record<string, string> {
  const headers: Record<string, string> = {
    'User-Agent': userAgent,
    Accept:
      'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'Accept-Language': 'vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7',
    'Cache-Control': 'no-cache',
    Pragma: 'no-cache',
    'Sec-Fetch-Dest': 'document',
    'Sec-Fetch-Mode': 'navigate',
    'Sec-Fetch-Site': 'none',
    'Upgrade-Insecure-Requests': '1',
  };

  if (cookie && cookie.trim().length > 0) {
    headers.Cookie = cookie.trim();
  }

  return headers;
}

async function fetchHtmlWithTimeout(
  url: string,
  headers: Record<string, string>,
  timeoutMs = 15000
): Promise<{ html: string; finalUrl: string; status: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers,
      redirect: 'follow',
      signal: controller.signal,
    });
    const html = await response.text();
    return {
      html,
      finalUrl: response.url || url,
      status: response.status,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function tryCustomApiEndpoint(
  endpoint: string,
  postUrl: string,
  cookie?: string
): Promise<ExtractedRawPost | null> {
  const trimmedEndpoint = endpoint.trim();
  if (!trimmedEndpoint) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18000);

  try {
    const response = await fetch(trimmedEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        url: postUrl,
        cookie: cookie?.trim() || undefined,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      return null;
    }

    const data = (await response.json()) as {
      caption?: string;
      text?: string;
      images?: string[];
      imageUrls?: string[];
      resolvedUrl?: string;
      authorName?: string;
    };

    const caption = (data.caption ?? data.text ?? '').trim();
    const rawImages = Array.isArray(data.images)
      ? data.images
      : Array.isArray(data.imageUrls)
        ? data.imageUrls
        : [];
    const imageUrls = deduplicateImageUrls(rawImages);

    if (!caption && imageUrls.length === 0) {
      return null;
    }

    return {
      sourceUrl: postUrl,
      resolvedUrl: data.resolvedUrl || postUrl,
      caption,
      imageUrls,
      authorName: data.authorName,
      strategyUsed: 'custom_api',
      blockedByLogin: false,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Multi-stage HTTP extraction for public & cookie-authenticated Facebook posts.
 * Stage 0: Custom API endpoint (if configured in Advanced Settings)
 * Stage 1: Selected User-Agent fetch on normalized URL (extracts Relay JSON + OG)
 * Stage 2: Facebook Crawler UA fetch (frequently gets full OG description + image on /share/ shortlinks)
 * Stage 3: mbasic.facebook.com fetch (effective when user supplies FB Cookie)
 */
export async function extractFacebookPostViaHttp(
  rawUrl: string,
  settings: AdvancedSettings
): Promise<ExtractedRawPost> {
  const normalizedUrl = normalizeFacebookUrl(rawUrl);

  // Stage 0: Optional user-provided custom scraper endpoint
  if (settings.customApiEndpoint.trim().length > 0) {
    const customResult = await tryCustomApiEndpoint(
      settings.customApiEndpoint,
      normalizedUrl,
      settings.cookie
    );
    if (customResult) {
      return customResult;
    }
  }

  const primaryUa = resolveUserAgent(
    settings.userAgentPreset,
    settings.customUserAgent
  );

  let bestResult: ExtractedRawPost = {
    sourceUrl: normalizedUrl,
    resolvedUrl: normalizedUrl,
    caption: '',
    imageUrls: [],
    strategyUsed: 'opengraph',
    blockedByLogin: false,
  };

  // Stage 1: Primary fetch with selected UA & optional Cookie
  try {
    const res1 = await fetchHtmlWithTimeout(
      normalizedUrl,
      buildBrowserHeaders(primaryUa, settings.cookie)
    );
    const parsed1 = parseFacebookHtml(res1.html, normalizedUrl, res1.finalUrl, false);
    bestResult = mergeExtractionResults(bestResult, parsed1);

    // Only stop early if we got a rich Relay JSON result (not a truncated single-image OG preview)
    const ogTruncated = /\.\.\.$|…$/.test(bestResult.caption);
    if (
      bestResult.strategyUsed === 'relay_json' &&
      bestResult.caption.length > 0 &&
      bestResult.imageUrls.length > 0 &&
      !ogTruncated
    ) {
      return bestResult;
    }
  } catch {
    // Continue to fallback strategies
  }

  // Stage 2: Desktop UA fetch on resolved URL (Desktop HTML embeds complete Relay JSON with full album & full caption)
  if (
    settings.userAgentPreset !== 'desktop' &&
    (bestResult.strategyUsed !== 'relay_json' || bestResult.imageUrls.length <= 1)
  ) {
    try {
      const desktopTarget = (bestResult.resolvedUrl || normalizedUrl).replace(
        /^https?:\/\/(?:m|mbasic)\.facebook\.com/i,
        'https://www.facebook.com'
      );
      const resDesktop = await fetchHtmlWithTimeout(
        desktopTarget,
        buildBrowserHeaders(USER_AGENTS.desktop, settings.cookie)
      );
      const parsedDesktop = parseFacebookHtml(
        resDesktop.html,
        normalizedUrl,
        resDesktop.finalUrl,
        false
      );
      bestResult = mergeExtractionResults(bestResult, parsedDesktop);

      if (
        bestResult.strategyUsed === 'relay_json' &&
        bestResult.caption.length > 0 &&
        bestResult.imageUrls.length > 0
      ) {
        return bestResult;
      }
    } catch {
      // Continue to crawler fallback
    }
  }

  // Stage 3: Crawler UA fetch (works well on facebook.com/share/<id> links)
  if (
    settings.userAgentPreset !== 'crawler' &&
    (bestResult.caption.length === 0 || bestResult.imageUrls.length === 0)
  ) {
    try {
      const res2 = await fetchHtmlWithTimeout(
        bestResult.resolvedUrl || normalizedUrl,
        {
          'User-Agent': USER_AGENTS.crawler,
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Language': 'vi-VN,vi;q=0.9',
        }
      );
      const parsed2 = parseFacebookHtml(res2.html, normalizedUrl, res2.finalUrl, false);
      bestResult = mergeExtractionResults(bestResult, parsed2);

      if (bestResult.caption.length > 0 && bestResult.imageUrls.length > 0) {
        return bestResult;
      }
    } catch {
      // Continue to mbasic fallback
    }
  }

  // Stage 4: mbasic.facebook.com fallback (particularly strong with cookie or public posts)
  if (bestResult.caption.length === 0 || bestResult.imageUrls.length === 0) {
    try {
      const mbasicTarget = toMbasicUrl(bestResult.resolvedUrl || normalizedUrl);
      const res3 = await fetchHtmlWithTimeout(
        mbasicTarget,
        buildBrowserHeaders(USER_AGENTS.mobile, settings.cookie)
      );
      const parsed3 = parseFacebookHtml(res3.html, normalizedUrl, res3.finalUrl, true);
      bestResult = mergeExtractionResults(bestResult, parsed3);
    } catch {
      // Ignore and return best collected result
    }
  }

  // Stage 5: m.facebook.com fallback if still sparse
  if (bestResult.caption.length === 0 && bestResult.imageUrls.length === 0) {
    try {
      const mobileTarget = toMobileUrl(bestResult.resolvedUrl || normalizedUrl);
      const res4 = await fetchHtmlWithTimeout(
        mobileTarget,
        buildBrowserHeaders(USER_AGENTS.mobile, settings.cookie)
      );
      const parsed4 = parseFacebookHtml(res4.html, normalizedUrl, res4.finalUrl, false);
      bestResult = mergeExtractionResults(bestResult, parsed4);
    } catch {
      // Final fallback handled by WebView mode if enabled
    }
  }

  return bestResult;
}

function mergeExtractionResults(
  current: ExtractedRawPost,
  incoming: ExtractedRawPost
): ExtractedRawPost {
  const caption =
    incoming.caption.length > current.caption.length
      ? incoming.caption
      : current.caption;

  // Never blindly concatenate images from different HTML strategies (prevents feed leakage).
  // Prefer the higher-confidence strategy's image list, or replace empty with non-empty.
  const rank = (s: ExtractedRawPost['strategyUsed']): number => {
    switch (s) {
      case 'custom_api':
        return 5;
      case 'webview_dom':
        return 4;
      case 'relay_json':
        return 3;
      case 'mbasic':
        return 2;
      default:
        return 1;
    }
  };

  let imageUrls = current.imageUrls;
  if (incoming.imageUrls.length > 0) {
    if (
      current.imageUrls.length === 0 ||
      rank(incoming.strategyUsed) > rank(current.strategyUsed) ||
      (rank(incoming.strategyUsed) === rank(current.strategyUsed) &&
        incoming.imageUrls.length > current.imageUrls.length)
    ) {
      imageUrls = deduplicateImageUrls(incoming.imageUrls);
    }
  }

  const hasData = caption.length > 0 || imageUrls.length > 0;
  return {
    sourceUrl: current.sourceUrl,
    resolvedUrl:
      incoming.resolvedUrl && incoming.resolvedUrl !== current.sourceUrl
        ? incoming.resolvedUrl
        : current.resolvedUrl,
    caption,
    imageUrls,
    authorName: current.authorName || incoming.authorName,
    strategyUsed:
      rank(incoming.strategyUsed) >= rank(current.strategyUsed) &&
      (incoming.caption.length > 0 || incoming.imageUrls.length > 0)
        ? incoming.strategyUsed
        : current.strategyUsed,
    blockedByLogin: hasData
      ? false
      : Boolean(current.blockedByLogin || incoming.blockedByLogin),
  };
}

function guessExtFromUrl(url: string): { ext: string; mimeType: string } {
  const lower = url.toLowerCase();
  if (lower.includes('.png')) return { ext: 'png', mimeType: 'image/png' };
  if (lower.includes('.webp')) return { ext: 'webp', mimeType: 'image/webp' };
  return { ext: 'jpg', mimeType: 'image/jpeg' };
}

function ensureMediaCacheDir(): Directory {
  const dir = new Directory(Paths.cache, MEDIA_CACHE_DIR_NAME);
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

/**
 * Downloads remote Facebook CDN images to local app cache so native sharing to Zalo / FB
 * works offline and never fails on expiring signed FB URLs.
 */
export async function downloadImagesToCache(
  imageUrls: string[],
  settings: AdvancedSettings
): Promise<LocalMediaItem[]> {
  if (imageUrls.length === 0) return [];

  const cacheDir = ensureMediaCacheDir();
  const ua = resolveUserAgent(settings.userAgentPreset, settings.customUserAgent);
  const headers: Record<string, string> = {
    'User-Agent': ua,
    Referer: 'https://www.facebook.com/',
    Accept: 'image/jpeg,image/png,image/*;q=0.8',
  };
  if (settings.cookie.trim().length > 0) {
    headers.Cookie = settings.cookie.trim();
  }

  const batchPrefix = Date.now().toString(36);
  const uniqueUrls = deduplicateImageUrls(imageUrls).slice(0, 20);

  const tasks = uniqueUrls.map(async (url, idx): Promise<LocalMediaItem | null> => {
    const { ext, mimeType } = guessExtFromUrl(url);
    const filename = `fb_${batchPrefix}_${idx}.${ext}`;
    const destFile = new File(cacheDir, filename);

    try {
      const downloaded = await File.downloadFileAsync(url, destFile, {
        headers,
        idempotent: true,
      });

      if (!downloaded.exists || downloaded.size < 1024) {
        try {
          if (downloaded.exists) downloaded.delete();
        } catch {
          // ignore cleanup failure
        }
        return null;
      }

      return {
        id: `${batchPrefix}_${idx}`,
        remoteUrl: url,
        localUri: downloaded.uri,
        mimeType,
      };
    } catch {
      return null;
    }
  });

  const settled = await Promise.all(tasks);
  return settled.filter((item): item is LocalMediaItem => item !== null);
}

export function clearCachedMediaFiles(): void {
  try {
    const dir = new Directory(Paths.cache, MEDIA_CACHE_DIR_NAME);
    if (dir.exists) {
      dir.delete();
    }
  } catch {
    // Non-fatal cleanup failure
  }
}
