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

  // Preserve /share/ URLs intact; strip tracking params on standard post/permalink URLs.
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
    lower.includes('/t39.30808-1/') || // Facebook profile avatars live under t39.30808-1
    lower.includes('p50x50') ||
    lower.includes('p40x40') ||
    lower.includes('p32x32') ||
    lower.includes('p64x64') ||
    lower.includes('p100x100') ||
    lower.includes('p160x160') ||
    lower.includes('s32x32') ||
    lower.includes('s40x40') ||
    lower.includes('s50x50') ||
    lower.includes('s60x60') ||
    lower.includes('s100x100') ||
    lower.includes('s160x160') ||
    lower.includes('cp0_dst-jpg_p48x48') ||
    lower.includes('cp0_dst-jpg_p60x60') ||
    lower.includes('cp0_dst-jpg_s60x60') ||
    lower.includes('cp0_dst-jpg_p80x80') ||
    lower.includes('c0.0.40.40') ||
    lower.includes('c0.0.50.50')
  ) {
    return false;
  }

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

interface StoryCandidate {
  caption: string;
  imageUrls: string[];
  authorName?: string;
  priority: number;
}

/**
 * Extracts caption and multi-photo attachments strictly scoped to the PRIMARY story
 * embedded in Relay/GraphQL JSON blocks, ignoring feed recommendations, comments, and avatars.
 */
export function extractFromRelayJson(html: string): {
  caption: string;
  imageUrls: string[];
  authorName?: string;
} {
  const candidates: StoryCandidate[] = [];

  const scriptRegex = /<script[^>]+type=["']application\/json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;

  while ((match = scriptRegex.exec(html)) !== null) {
    const body = match[1];
    if (!body || body.length < 40) continue;
    if (
      !body.includes('message') &&
      !body.includes('photo_image') &&
      !body.includes('viewer_image') &&
      !body.includes('attachments') &&
      !body.includes('currMedia')
    ) {
      continue;
    }

    try {
      const parsed = JSON.parse(body);
      collectStoryCandidates(parsed, candidates, 0);
    } catch {
      // Only regex-scan inside a single story-like script block if JSON.parse failed
      if (body.includes('comet_sections') || body.includes('story_fbid') || body.includes('attachments')) {
        const fallback = regexScanSingleScriptBlock(body);
        if (fallback.caption || fallback.imageUrls.length > 0) {
          candidates.push(fallback);
        }
      }
    }
  }

  if (candidates.length === 0) {
    return { caption: '', imageUrls: [] };
  }

  // Pick the highest-priority primary story (Comet story with caption + attachments > story with attachments > caption-only)
  candidates.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    const scoreA = (a.caption ? 10 : 0) + (a.imageUrls.length > 0 ? 10 : 0) + Math.min(a.caption.length, 500) / 500;
    const scoreB = (b.caption ? 10 : 0) + (b.imageUrls.length > 0 ? 10 : 0) + Math.min(b.caption.length, 500) / 500;
    return scoreB - scoreA;
  });

  const best = candidates[0];
  return {
    caption: best.caption,
    imageUrls: deduplicateImageUrls(best.imageUrls),
    authorName: best.authorName,
  };
}

function collectMediaUrisFromAttachmentNode(node: unknown, out: string[], depth = 0): void {
  if (!node || depth > 14) return;
  if (Array.isArray(node)) {
    for (const item of node) {
      collectMediaUrisFromAttachmentNode(item, out, depth + 1);
    }
    return;
  }
  if (typeof node !== 'object') return;

  const obj = node as Record<string, unknown>;
  const typeName = typeof obj.__typename === 'string' ? obj.__typename : '';
  if (typeName.toLowerCase().includes('comment')) return;

  // Prefer high-res viewer/photo fields inside an attachment or subattachment media node
  const preferredFields = ['viewer_image', 'photo_image', 'flexible_height_image', 'large_share_image', 'image'];
  let foundPreferredOnThisNode = false;

  for (const field of preferredFields) {
    const media = obj[field] as Record<string, unknown> | undefined;
    if (media && typeof media === 'object' && typeof media.uri === 'string') {
      const width = typeof media.width === 'number' ? media.width : 999;
      const height = typeof media.height === 'number' ? media.height : 999;
      if (width >= 180 && height >= 180) {
        out.push(media.uri);
        foundPreferredOnThisNode = true;
      }
    }
  }

  for (const [key, val] of Object.entries(obj)) {
    if (
      key === 'comments' ||
      key === 'display_comments' ||
      key === 'feedback' ||
      key === 'actor' ||
      key === 'actors' ||
      key === 'profile_picture' ||
      key === 'owner'
    ) {
      continue;
    }
    // If this node already had viewer_image/photo_image, don't re-read lower-res sibling image keys on the same node
    if (foundPreferredOnThisNode && (key === 'thumbnail' || key === 'preview_image')) {
      continue;
    }
    if (val && typeof val === 'object') {
      collectMediaUrisFromAttachmentNode(val, out, depth + 1);
    }
  }
}

function extractSingleStoryObject(
  storyObj: Record<string, unknown>,
  priority: number
): StoryCandidate | null {
  let rawCaption = '';
  const imageUrls: string[] = [];
  let authorName: string | undefined;

  // 1. Comet primary message
  const cs = storyObj.comet_sections as Record<string, unknown> | undefined;
  if (cs && typeof cs === 'object') {
    const content = cs.content as Record<string, unknown> | undefined;
    const innerStory = (content?.story as Record<string, unknown> | undefined) ?? storyObj;
    const msg = innerStory.message as Record<string, unknown> | undefined;
    if (msg && typeof msg.text === 'string') {
      rawCaption = msg.text;
    }
    if (Array.isArray(innerStory.attachments)) {
      collectMediaUrisFromAttachmentNode(innerStory.attachments, imageUrls);
    }
    if (innerStory.attached_story && typeof innerStory.attached_story === 'object') {
      const shared = extractSingleStoryObject(innerStory.attached_story as Record<string, unknown>, priority - 1);
      if (shared) {
        if (!rawCaption && shared.caption) rawCaption = shared.caption;
        imageUrls.push(...shared.imageUrls);
      }
    }
  }

  // 2. Direct story.message & story.attachments
  if (!rawCaption && storyObj.message && typeof storyObj.message === 'object') {
    const msgText = (storyObj.message as Record<string, unknown>).text;
    if (typeof msgText === 'string') {
      rawCaption = msgText;
    }
  }

  if (imageUrls.length === 0 && Array.isArray(storyObj.attachments)) {
    collectMediaUrisFromAttachmentNode(storyObj.attachments, imageUrls);
  }

  if (
    imageUrls.length === 0 &&
    storyObj.attached_story &&
    typeof storyObj.attached_story === 'object'
  ) {
    const shared = extractSingleStoryObject(storyObj.attached_story as Record<string, unknown>, priority - 1);
    if (shared) {
      if (!rawCaption && shared.caption) rawCaption = shared.caption;
      imageUrls.push(...shared.imageUrls);
    }
  }

  if (Array.isArray(storyObj.actors) && storyObj.actors.length > 0) {
    const firstActor = storyObj.actors[0] as Record<string, unknown> | undefined;
    if (firstActor && typeof firstActor.name === 'string') {
      authorName = firstActor.name;
    }
  }

  const caption = cleanCaptionText(rawCaption);
  const deduped = deduplicateImageUrls(imageUrls);

  if (!caption && deduped.length === 0) return null;
  if (/^(xem thêm|see more|đăng nhập|log in|facebook|tạo tài khoản)/i.test(caption)) {
    return null;
  }

  return {
    caption,
    imageUrls: deduped,
    authorName,
    priority,
  };
}

function collectStoryCandidates(
  node: unknown,
  candidates: StoryCandidate[],
  depth = 0
): void {
  if (!node || depth > 22) return;

  if (Array.isArray(node)) {
    for (const item of node) {
      collectStoryCandidates(item, candidates, depth + 1);
    }
    return;
  }

  if (typeof node !== 'object') return;
  const obj = node as Record<string, unknown>;

  const typeName = typeof obj.__typename === 'string' ? obj.__typename : '';
  const isCommentNode =
    typeName.toLowerCase().includes('comment') ||
    typeof obj.comment_action_links !== 'undefined' ||
    (typeof obj.legacy_fbid === 'string' && typeof obj.body === 'object');
  if (isCommentNode) return;

  // Pattern A: Node with `comet_sections` (Comet primary post viewer)
  if (obj.comet_sections && typeof obj.comet_sections === 'object') {
    const extracted = extractSingleStoryObject(obj, 100);
    if (extracted) {
      candidates.push(extracted);
      return;
    }
  }

  // Pattern B: Direct `story` object with message/attachments
  if (obj.story && typeof obj.story === 'object' && !Array.isArray(obj.story)) {
    const extracted = extractSingleStoryObject(obj.story as Record<string, unknown>, 90);
    if (extracted) {
      candidates.push(extracted);
      return;
    }
  }

  // Pattern C: Direct Story-shaped node (`__typename === 'Story'` or has both `message` and `attachments`)
  if (
    typeName === 'Story' ||
    (obj.message && typeof obj.message === 'object' && Array.isArray(obj.attachments))
  ) {
    const extracted = extractSingleStoryObject(obj, 85);
    if (extracted) {
      candidates.push(extracted);
      return;
    }
  }

  // Pattern D: Single-photo viewer node (`currMedia`)
  if (obj.currMedia && typeof obj.currMedia === 'object') {
    const mediaImgs: string[] = [];
    collectMediaUrisFromAttachmentNode(obj.currMedia, mediaImgs);
    const deduped = deduplicateImageUrls(mediaImgs);
    if (deduped.length > 0) {
      candidates.push({
        caption: '',
        imageUrls: deduped,
        priority: 60,
      });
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
      key === 'related_stories' ||
      key === 'recommended_stories' ||
      key === 'more_stories' ||
      key === 'suggested_stories' ||
      key === 'feed_units' ||
      key === 'sub_stories'
    ) {
      continue;
    }
    if (value && typeof value === 'object') {
      collectStoryCandidates(value, candidates, depth + 1);
    }
  }
}

function regexScanSingleScriptBlock(text: string): StoryCandidate {
  let caption = '';
  const msgRegex = /"message"\s*:\s*\{\s*"text"\s*:\s*"((?:\\.|[^"\\]){2,8000})"/;
  const msgMatch = msgRegex.exec(text);
  if (msgMatch) {
    caption = cleanCaptionText(decodeJsonEscapes(msgMatch[1]));
  }

  const imageUrls: string[] = [];
  const imgRegex =
    /"(?:photo_image|viewer_image|flexible_height_image)"\s*:\s*\{\s*"uri"\s*:\s*"(https?:\\\/\\\/[^"]+)"/g;
  let m: RegExpExecArray | null;
  while ((m = imgRegex.exec(text)) !== null) {
    imageUrls.push(decodeJsonEscapes(m[1]));
  }

  return {
    caption,
    imageUrls: deduplicateImageUrls(imageUrls),
    priority: 40,
  };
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
  // Scope to main story container when present, avoiding related stories / comments below
  const storyChunkMatch = html.match(/<div[^>]+id=["']m_story_permalink_view["'][^>]*>([\s\S]*?)(?:<div[^>]+id=["']ufi_|$)/i);
  const targetHtml = storyChunkMatch ? storyChunkMatch[1] : html;

  const paragraphs: string[] = [];
  const pRegex = /<p[^>]*>([\s\S]*?)<\/p>/gi;
  let m: RegExpExecArray | null;
  while ((m = pRegex.exec(targetHtml)) !== null) {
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
  while ((m = imgRegex.exec(targetHtml)) !== null) {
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

  const isTruncatedOg = /\.\.\.$|…$/.test(og.caption);
  let caption = '';
  if (relay.caption && (!og.caption || relay.caption.length >= og.caption.length || isTruncatedOg)) {
    caption = relay.caption;
  } else {
    caption = og.caption || relay.caption;
  }

  // Strictly prefer Relay primary-story images when found so we don't leak unrelated/cropped OG images
  const imageUrls =
    relay.imageUrls.length > 0 ? relay.imageUrls : og.imageUrls;

  const strategyUsed =
    relay.caption || relay.imageUrls.length > 0 ? 'relay_json' : 'opengraph';

  return {
    sourceUrl,
    resolvedUrl,
    caption,
    imageUrls,
    authorName: relay.authorName || og.authorName,
    strategyUsed,
    blockedByLogin: blockedByLogin && !caption && imageUrls.length === 0,
  };
}
