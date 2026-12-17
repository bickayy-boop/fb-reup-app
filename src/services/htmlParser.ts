// src/services/htmlParser.ts
import type { ExtractedRawPost } from '../types/post';

const TRACKING_PARAMS = new Set([
  'mibextid',
  'rdid',
  'share_url',
  '__cft__[0]',
  '__tn__',
  'ref',
  'refsrc',
  'paipv',
  'eav',
]);

/**
 * Validates and normalizes Facebook URLs (including fb.watch, fb.me, share/p, share/r, share/<id>, m.facebook).
 */
export function normalizeFacebookUrl(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('Chưa nhập link bài viết Facebook.');
  }

  // Extract first http(s) URL if user pasted surrounding text along with the link
  const urlMatch = trimmed.match(/https?:\/\/[^\s"'<>]+/i);
  let candidate = urlMatch ? urlMatch[0] : trimmed;

  // Strip trailing punctuation often included when copying from chat/messages
  candidate = candidate.replace(/[.,;!?)\]]+$/, '');

  if (!/^https?:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error('Link không đúng định dạng URL.');
  }

  const host = parsed.hostname.toLowerCase();
  const isFbHost =
    host === 'facebook.com' ||
    host.endsWith('.facebook.com') ||
    host === 'fb.com' ||
    host.endsWith('.fb.com') ||
    host === 'fb.watch' ||
    host === 'fb.me';

  if (!isFbHost) {
    throw new Error('Link phải thuộc tên miền Facebook (facebook.com / fb.watch / fb.me).');
  }

  // Unwrap l.facebook.com/l.php?u=...
  if (host === 'l.facebook.com' || host === 'lm.facebook.com') {
    const inner = parsed.searchParams.get('u');
    if (inner) {
      return normalizeFacebookUrl(inner);
    }
  }

  // IMPORTANT: Preserve /share/ URLs intact (do NOT strip params like mibextid on /share/ links
  // because Facebook sometimes rejects or changes redirect behavior on share links), and only
  // strip noisy tracking params on standard post/permalink URLs.
  const isShareShortlink = /^\/share\//i.test(parsed.pathname);
  if (!isShareShortlink) {
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (TRACKING_PARAMS.has(key) || key.startsWith('__cft__')) {
        parsed.searchParams.delete(key);
      }
    }
  }

  return parsed.toString();
}

export function toMbasicUrl(urlStr: string): string {
  try {
    const u = new URL(urlStr);
    if (u.hostname.endsWith('facebook.com')) {
      u.hostname = 'mbasic.facebook.com';
    }
    return u.toString();
  } catch {
    return urlStr;
  }
}

export function toMobileUrl(urlStr: string): string {
  try {
    const u = new URL(urlStr);
    if (u.hostname.endsWith('facebook.com')) {
      u.hostname = 'm.facebook.com';
    }
    return u.toString();
  } catch {
    return urlStr;
  }
}

export function decodeHtmlEntities(input: string): string {
  if (!input) return '';
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      try {
        return String.fromCodePoint(parseInt(hex, 16));
      } catch {
        return '';
      }
    })
    .replace(/&#([0-9]+);/g, (_, dec) => {
      try {
        return String.fromCodePoint(parseInt(dec, 10));
      } catch {
        return '';
      }
    })
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#039;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

export function decodeJsonEscapes(input: string): string {
  if (!input) return '';
  try {
    // Wrap in quotes so JSON.parse decodes \uXXXX surrogate pairs (emojis like 🍀) & \n accurately
    const safe = input.replace(/(?<!\\)"/g, '\\"').replace(/\r/g, '\\r').replace(/\n/g, '\\n');
    return JSON.parse(`"${safe}"`);
  } catch {
    return input
      .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
      .replace(/\\\//g, '/')
      .replace(/\\n/g, '\n')
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\');
  }
}

export function cleanCaptionText(raw: string): string {
  if (!raw) return '';
  let text = decodeHtmlEntities(raw)
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u200B/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  // Strip common Facebook title suffixes when falling back to og:title / meta tags
  text = text.replace(/\s*\|\s*Facebook\s*$/i, '').trim();
  return text;
}

/**
 * Filters out non-content Facebook assets (avatars, reaction icons, static UI sprites, tiny thumbnails).
 */
export function isLikelyContentImageUrl(rawUrl: string): boolean {
  const url = decodeHtmlEntities(rawUrl).replace(/\\\//g, '/').trim();
  if (!/^https?:\/\//i.test(url)) return false;

  const lower = url.toLowerCase();
  if (
    lower.includes('static.xx.fbcdn.net') ||
    lower.includes('/rsrc.php') ||
    lower.includes('emoji.php') ||
    lower.includes('/safe_image.php') ||
    lower.includes('facebook.com/images/') ||
    lower.includes('fb_icon') ||
    lower.includes('p50x50') ||
    lower.includes('p40x40') ||
    lower.includes('p32x32') ||
    lower.includes('s32x32') ||
    lower.includes('s40x40') ||
    lower.includes('s50x50') ||
    lower.includes('s60x60') ||
    lower.includes('cp0_dst-jpg_p48x48') ||
    lower.includes('cp0_dst-jpg_p60x60') ||
    lower.includes('cp0_dst-jpg_s60x60') ||
    lower.includes('cp0_dst-jpg_p80x80') ||
    lower.includes('c0.0.40.40') ||
    lower.includes('c0.0.50.50')
  ) {
    return false;
  }

  // Must be Facebook CDN photo or valid image extension
  const isFbCdn =
    lower.includes('scontent') ||
    lower.includes('fbcdn.net') ||
    lower.includes('fbsbx.com');
  const isImageExt = /\.(jpe?g|png|webp)(\?|$)/i.test(lower);

  return isFbCdn || isImageExt;
}

/**
 * Deduplicates Facebook CDN images that differ only by query params / resize parameters,
 * keeping the highest-resolution variant.
 */
export function deduplicateImageUrls(urls: string[]): string[] {
  const byAssetKey = new Map<string, string>();

  for (const raw of urls) {
    const cleaned = decodeHtmlEntities(raw).replace(/\\\//g, '/').trim();
    if (!isLikelyContentImageUrl(cleaned)) continue;

    let key = cleaned;
    try {
      const parsed = new URL(cleaned);
      // Facebook scontent filenames look like /v/t39.30808-6/468123456_987654_n.jpg
      const fileNameMatch = parsed.pathname.match(/\/([^/]+\.(?:jpg|jpeg|png|webp))$/i);
      if (fileNameMatch) {
        key = fileNameMatch[1].toLowerCase();
      } else {
        key = `${parsed.origin}${parsed.pathname}`;
      }
    } catch {
      key = cleaned;
    }

    const existing = byAssetKey.get(key);
    if (!existing) {
      byAssetKey.set(key, cleaned);
    } else {
      // Prefer full-size URLs without downscale hints (s720x720, p240x240, etc.)
      const existingDownscaled = /\/[sp]\d+x\d+\/|dst-jpg_[sp]\d+x\d+/i.test(existing);
      const currentDownscaled = /\/[sp]\d+x\d+\/|dst-jpg_[sp]\d+x\d+/i.test(cleaned);
      if (existingDownscaled && !currentDownscaled) {
        byAssetKey.set(key, cleaned);
      }
    }
  }

  return Array.from(byAssetKey.values());
}

/**
 * Checks whether Facebook responded with a login wall or checkpoint block.
 */
export function isLoginBlockedHtml(html: string, resolvedUrl: string): boolean {
  const lowerUrl = resolvedUrl.toLowerCase();
  if (
    lowerUrl.includes('/login.php') ||
    lowerUrl.includes('/login/?') ||
    lowerUrl.includes('/checkpoint/')
  ) {
    return true;
  }

  const hasLoginForm =
    /<form[^>]+action="[^"]*\/login/i.test(html) &&
    !/og:image/i.test(html) &&
    !/scontent[^"'\s]+/i.test(html);

  const hasBlockedText =
    /you must log in to continue|đăng nhập để tiếp tục|content isn't available right now|nội dung này hiện không hiển thị/i.test(
      html
    ) && !/og:description/i.test(html);

  return hasLoginForm || hasBlockedText;
}

/**
 * Extracts caption and multi-photo URLs from embedded Facebook Relay/GraphQL JSON blocks (`data-sjs`).
 */
export function extractFromRelayJson(html: string): {
  caption: string;
  imageUrls: string[];
  authorName?: string;
} {
  const captions: string[] = [];
  const imageUrls: string[] = [];
  let authorName: string | undefined;

  // 1. Parse JSON <script type="application/json"> blocks
  const scriptRegex = /<script[^>]+type=["']application\/json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;

  while ((match = scriptRegex.exec(html)) !== null) {
    const body = match[1];
    if (!body || body.length < 40) continue;
    if (
      !body.includes('message') &&
      !body.includes('photo_image') &&
      !body.includes('viewer_image') &&
      !body.includes('scontent')
    ) {
      continue;
    }

    try {
      const parsed = JSON.parse(body);
      walkRelayNode(parsed, captions, imageUrls, (name) => {
        if (!authorName && name) authorName = name;
      });
    } catch {
      // Fallback regex scan inside malformed script block
      regexScanRelayFragment(body, captions, imageUrls);
    }
  }

  // 2. Fallback regex scan over whole HTML for Relay-embedded image & message structures
  if (captions.length === 0 || imageUrls.length === 0) {
    regexScanRelayFragment(html, captions, imageUrls);
  }

  // Pick the primary story caption first (if Comet story message was found), else longest valid caption
  const cleanedCaptions = captions
    .map(cleanCaptionText)
    .filter(
      (c) =>
        c.length > 0 &&
        !/^(xem thêm|see more|đăng nhập|log in|facebook|tạo tài khoản)/i.test(c)
    );
  const bestCaption = cleanedCaptions[0] ?? '';

  return {
    caption: bestCaption,
    imageUrls: deduplicateImageUrls(imageUrls),
    authorName,
  };
}

function walkRelayNode(
  node: unknown,
  captions: string[],
  imageUrls: string[],
  onAuthor: (name: string) => void,
  depth = 0
): void {
  if (!node || depth > 28) return;

  if (Array.isArray(node)) {
    for (const item of node) {
      walkRelayNode(item, captions, imageUrls, onAuthor, depth + 1);
    }
    return;
  }

  if (typeof node !== 'object') return;
  const obj = node as Record<string, unknown>;

  // Extract post caption from comet story message object — skip comment nodes!
  const typeName = typeof obj.__typename === 'string' ? obj.__typename : '';
  const isCommentNode =
    typeName.toLowerCase().includes('comment') ||
    typeof obj.comment_action_links !== 'undefined' ||
    typeof obj.legacy_fbid === 'string' && typeof obj.body === 'object';

  if (
    !isCommentNode &&
    obj.message &&
    typeof obj.message === 'object' &&
    typeof (obj.message as Record<string, unknown>).text === 'string'
  ) {
    const txt = ((obj.message as Record<string, unknown>).text as string).trim();
    if (txt.length >= 2) {
      captions.push(txt);
    }
  }

  // Also inspect Comet story comet_sections.content.story.message (the true primary post text)
  if (
    obj.comet_sections &&
    typeof obj.comet_sections === 'object'
  ) {
    const cs = obj.comet_sections as Record<string, unknown>;
    const content = cs.content as Record<string, unknown> | undefined;
    const story = content?.story as Record<string, unknown> | undefined;
    const msg = story?.message as Record<string, unknown> | undefined;
    if (msg && typeof msg.text === 'string' && msg.text.trim().length >= 2) {
      // Unshift primary post caption so it is prioritized over comments
      captions.unshift(msg.text.trim());
    }
  }

  // Skip descending into comment lists (`comments`, `display_comments`, `top_level_comments`)
  // so comment text or comment photos never pollute the extracted post.
  if (isCommentNode) return;

  // Extract author name if present inside actors[0].name
  if (Array.isArray(obj.actors) && obj.actors.length > 0) {
    const firstActor = obj.actors[0] as Record<string, unknown> | undefined;
    if (firstActor && typeof firstActor.name === 'string') {
      onAuthor(firstActor.name);
    }
  }

  // Extract high-resolution media image URIs from known Facebook GraphQL fields
  const mediaFields = ['photo_image', 'viewer_image', 'flexible_height_image', 'image'];
  for (const field of mediaFields) {
    const media = obj[field] as Record<string, unknown> | undefined;
    if (media && typeof media === 'object' && typeof media.uri === 'string') {
      const width = typeof media.width === 'number' ? media.width : 999;
      const height = typeof media.height === 'number' ? media.height : 999;
      // Ignore small thumbnails/avatars
      if (width >= 180 && height >= 180) {
        imageUrls.push(media.uri);
      }
    }
  }

  for (const [key, value] of Object.entries(obj)) {
    if (
      key === 'comments' ||
      key === 'display_comments' ||
      key === 'top_level_comments' ||
      key === 'feedback_context' ||
      key === 'comment_rendering_instance' ||
      key === 'associated_video' ||
      key === 'related_stories'
    ) {
      continue;
    }
    if (value && typeof value === 'object') {
      walkRelayNode(value, captions, imageUrls, onAuthor, depth + 1);
    }
  }
}

function regexScanRelayFragment(
  text: string,
  captions: string[],
  imageUrls: string[]
): void {
  // Match "message":{"text":"..."}
  const msgRegex = /"message"\s*:\s*\{\s*"text"\s*:\s*"((?:\\.|[^"\\]){2,8000})"/g;
  let m: RegExpExecArray | null;
  while ((m = msgRegex.exec(text)) !== null) {
    const decoded = decodeJsonEscapes(m[1]);
    if (decoded.trim().length >= 2) {
      captions.push(decoded);
    }
  }

  // Match "photo_image":{"uri":"https:\/\/scontent..."} or "viewer_image":{"uri":...}
  const imgRegex =
    /"(?:photo_image|viewer_image|flexible_height_image)"\s*:\s*\{\s*"uri"\s*:\s*"(https?:\\\/\\\/[^"]+)"/g;
  while ((m = imgRegex.exec(text)) !== null) {
    imageUrls.push(decodeJsonEscapes(m[1]));
  }
}

/**
 * Extracts caption and image(s) from standard OpenGraph / Twitter meta tags.
 */
export function extractFromOpenGraph(html: string): {
  caption: string;
  imageUrls: string[];
  authorName?: string;
} {
  const getMetaValues = (attrName: string): string[] => {
    const results: string[] = [];
    const regex1 = new RegExp(
      `<meta[^>]+(?:property|name)=["']${attrName}["'][^>]+content=["']([^"']*)["'][^>]*>`,
      'gi'
    );
    const regex2 = new RegExp(
      `<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${attrName}["'][^>]*>`,
      'gi'
    );
    let m: RegExpExecArray | null;
    while ((m = regex1.exec(html)) !== null) results.push(m[1]);
    while ((m = regex2.exec(html)) !== null) results.push(m[1]);
    return results;
  };

  const descriptions = [
    ...getMetaValues('og:description'),
    ...getMetaValues('twitter:description'),
    ...getMetaValues('description'),
  ]
    .map(cleanCaptionText)
    .filter((d) => d.length > 0 && !/^log into facebook/i.test(d));

  const titles = [...getMetaValues('og:title'), ...getMetaValues('twitter:title')]
    .map(cleanCaptionText)
    .filter((t) => t.length > 0 && !/^facebook$/i.test(t));

  const images = [
    ...getMetaValues('og:image'),
    ...getMetaValues('og:image:secure_url'),
    ...getMetaValues('twitter:image'),
  ];

  // Sometimes og:description contains the post text and og:title contains author name
  const caption = descriptions[0] || titles[0] || '';
  const authorName = titles[0] && descriptions[0] && titles[0] !== descriptions[0] ? titles[0] : undefined;

  return {
    caption,
    imageUrls: deduplicateImageUrls(images),
    authorName,
  };
}

/**
 * Extracts caption and images from lightweight mbasic.facebook.com HTML.
 */
export function extractFromMbasicHtml(html: string): {
  caption: string;
  imageUrls: string[];
} {
  const paragraphs: string[] = [];
  const pRegex = /<p[^>]*>([\s\S]*?)<\/p>/gi;
  let m: RegExpExecArray | null;
  while ((m = pRegex.exec(html)) !== null) {
    const stripped = m[1]
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .trim();
    const cleaned = cleanCaptionText(stripped);
    if (cleaned.length >= 2) {
      paragraphs.push(cleaned);
    }
  }

  const imageUrls: string[] = [];
  const imgRegex = /<img[^>]+src=["'](https?:\/\/[^"']+)["'][^>]*>/gi;
  while ((m = imgRegex.exec(html)) !== null) {
    imageUrls.push(m[1]);
  }

  return {
    caption: paragraphs.join('\n\n'),
    imageUrls: deduplicateImageUrls(imageUrls),
  };
}

/**
 * Unified HTML parser combining Relay JSON, OpenGraph, and mbasic fallbacks.
 */
export function parseFacebookHtml(
  html: string,
  sourceUrl: string,
  resolvedUrl: string,
  isMbasic = false
): ExtractedRawPost {
  const blockedByLogin = isLoginBlockedHtml(html, resolvedUrl);

  if (isMbasic) {
    const mbasic = extractFromMbasicHtml(html);
    if (mbasic.caption || mbasic.imageUrls.length > 0) {
      return {
        sourceUrl,
        resolvedUrl,
        caption: mbasic.caption,
        imageUrls: mbasic.imageUrls,
        strategyUsed: 'mbasic',
        blockedByLogin: false,
      };
    }
  }

  const relay = extractFromRelayJson(html);
  const og = extractFromOpenGraph(html);

  // Check whether Relay caption looks truncated or garbage; if OG is clearly better and Relay didn't find full text, prefer the fuller one
  const isTruncatedOg = /\.\.\.$|…$/.test(og.caption);
  let caption = '';
  if (relay.caption && (!og.caption || relay.caption.length >= og.caption.length || isTruncatedOg)) {
    caption = relay.caption;
  } else {
    caption = og.caption || relay.caption;
  }

  // Merge Relay images first (usually multi-photo high-res), then OG images
  const mergedImages = deduplicateImageUrls([...relay.imageUrls, ...og.imageUrls]);

  const strategyUsed =
    relay.caption || relay.imageUrls.length > 0 ? 'relay_json' : 'opengraph';

  return {
    sourceUrl,
    resolvedUrl,
    caption,
    imageUrls: mergedImages,
    authorName: relay.authorName || og.authorName,
    strategyUsed,
    blockedByLogin: blockedByLogin && !caption && mergedImages.length === 0,
  };
}
