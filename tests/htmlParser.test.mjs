// tests/htmlParser.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  deduplicateImageUrls,
  extractFromMbasicHtml,
  extractFromOpenGraph,
  extractFromRelayJson,
  isLoginBlockedHtml,
  normalizeFacebookUrl,
  parseFacebookHtml,
} from '../src/services/htmlParser.ts';

test('normalizeFacebookUrl preserves /share/ links and strips tracking on standard post URLs', () => {
  const shareInput =
    'Xem bài này nè https://www.facebook.com/share/19yeABC/?mibextid=wwXIfr.';
  assert.equal(
    normalizeFacebookUrl(shareInput),
    'https://www.facebook.com/share/19yeABC/?mibextid=wwXIfr'
  );

  const postInput =
    'https://www.facebook.com/somepage/posts/12345/?mibextid=wwXIfr&rdid=xyz123';
  assert.equal(
    normalizeFacebookUrl(postInput),
    'https://www.facebook.com/somepage/posts/12345/'
  );
});

test('normalizeFacebookUrl unwraps l.facebook.com redirect links', () => {
  const input =
    'https://l.facebook.com/l.php?u=https%3A%2F%2Fwww.facebook.com%2Fpermalink.php%3Fstory_fbid%3D123%26id%3D456&h=AT0';
  const normalized = normalizeFacebookUrl(input);
  assert.equal(
    normalized,
    'https://www.facebook.com/permalink.php?story_fbid=123&id=456'
  );
});

test('normalizeFacebookUrl rejects non-Facebook URLs', () => {
  assert.throws(() => normalizeFacebookUrl('https://google.com/search?q=test'));
});

test('extractFromRelayJson parses Vietnamese caption with emojis and multiple photos', () => {
  const fakeHtml = `
    <html><head></head><body>
      <script type="application/json" data-sjs>
        {
          "require": [[
            "ScheduledServerJS",
            "handle",
            null,
            [{
              "story": {
                "actors": [{"name": "Bếp Nhà Kun"}],
                "message": {"text": "Hoành thánh nấu món gì cũng ngon\\n\\ud83c\\udf40 Hoành thánh hấp\\n\\ud83c\\udf40 Hoành thánh chiên"},
                "attachments": [
                  {
                    "photo_image": {"uri": "https://scontent.fhan5-1.fna.fbcdn.net/v/t39.30808-6/111111_n.jpg?stp=dst-jpg", "width": 1080, "height": 1080}
                  },
                  {
                    "viewer_image": {"uri": "https://scontent.fhan5-2.fna.fbcdn.net/v/t39.30808-6/222222_n.jpg", "width": 1200, "height": 900}
                  },
                  {
                    "image": {"uri": "https://scontent.fhan5-1.fna.fbcdn.net/v/t39.30808-1/avatar_p40x40.jpg", "width": 40, "height": 40}
                  }
                ]
              }
            }]
          ]]
        }
      </script>
    </body></html>
  `;

  const result = extractFromRelayJson(fakeHtml);
  assert.equal(result.authorName, 'Bếp Nhà Kun');
  assert.ok(result.caption.includes('Hoành thánh nấu món gì cũng ngon'));
  assert.ok(result.caption.includes('🍀 Hoành thánh hấp'));
  assert.ok(result.caption.includes('🍀 Hoành thánh chiên'));
  assert.equal(result.imageUrls.length, 2);
});

test('extractFromOpenGraph decodes HTML entities and filters static icons', () => {
  const html = `
    <html><head>
      <meta property="og:title" content="Món Ngon Mỗi Ngày | Facebook" />
      <meta content="Ho&#224;nh th&#225;nh n&#7845;u m&#243;n g&#236; c&#361;ng ngon &amp; d&#7877; l&#224;m" property="og:description" />
      <meta property="og:image" content="https://scontent.fsgn5-1.fna.fbcdn.net/v/t39.30808-6/999_n.jpg?_nc_cat=1&amp;oh=abc" />
    </head></html>
  `;

  const og = extractFromOpenGraph(html);
  assert.equal(og.caption, 'Hoành thánh nấu món gì cũng ngon & dễ làm');
  assert.equal(og.authorName, 'Món Ngon Mỗi Ngày');
  assert.equal(og.imageUrls.length, 1);
  assert.equal(
    og.imageUrls[0],
    'https://scontent.fsgn5-1.fna.fbcdn.net/v/t39.30808-6/999_n.jpg?_nc_cat=1&oh=abc'
  );
});

test('extractFromMbasicHtml parses paragraphs and deduplicates scontent sizes', () => {
  const html = `
    <div>
      <p>Dòng 1: Hoành thánh hấp<br/>Dòng 2: Hoành thánh chiên</p>
      <img src="https://scontent.fhan5-1.fna.fbcdn.net/v/t39.30808-6/s720x720/555_n.jpg" />
      <img src="https://scontent.fhan5-1.fna.fbcdn.net/v/t39.30808-6/555_n.jpg" />
      <img src="https://static.xx.fbcdn.net/rsrc.php/v3/icon.png" />
    </div>
  `;

  const parsed = extractFromMbasicHtml(html);
  assert.equal(parsed.caption, 'Dòng 1: Hoành thánh hấp\nDòng 2: Hoành thánh chiên');
  assert.equal(parsed.imageUrls.length, 1);
  assert.equal(
    parsed.imageUrls[0],
    'https://scontent.fhan5-1.fna.fbcdn.net/v/t39.30808-6/555_n.jpg'
  );
});

test('deduplicateImageUrls prefers non-downscaled variant', () => {
  const deduped = deduplicateImageUrls([
    'https://scontent.fhan5-1.fna.fbcdn.net/v/t39.30808-6/p240x240/777_n.jpg?a=1',
    'https://scontent.fhan5-1.fna.fbcdn.net/v/t39.30808-6/777_n.jpg?a=2',
  ]);
  assert.equal(deduped.length, 1);
  assert.equal(
    deduped[0],
    'https://scontent.fhan5-1.fna.fbcdn.net/v/t39.30808-6/777_n.jpg?a=2'
  );
});

test('isLoginBlockedHtml detects login wall accurately', () => {
  const blocked =
    '<html><body><form action="/login/device-based/regular/login/"><input type="password"/></form></body></html>';
  assert.equal(
    isLoginBlockedHtml(blocked, 'https://m.facebook.com/login.php?next=123'),
    true
  );

  const parsed = parseFacebookHtml(
    blocked,
    'https://www.facebook.com/share/19ye',
    'https://m.facebook.com/login.php'
  );
  assert.equal(parsed.blockedByLogin, true);
});

test('extractFromRelayJson ignores related stories, comments, and avatars', () => {
  const multiStoryHtml = `
    <html><body>
      <script type="application/json" data-sjs>
        {
          "require": [[
            "ScheduledServerJS",
            "handle",
            null,
            [{
              "comet_sections": {
                "content": {
                  "story": {
                    "message": {"text": "Bài viết chính xác duy nhất"},
                    "attachments": [{
                      "styles": {
                        "attachment": {
                          "media": {
                            "photo_image": {"uri": "https://scontent.fhan5-1.fna.fbcdn.net/v/t39.30808-6/main_post_img.jpg", "width": 1080, "height": 1080}
                          }
                        }
                      }
                    }]
                  }
                }
              },
              "comments": {
                "nodes": [{
                  "__typename": "Comment",
                  "message": {"text": "Comment rác không được lấy"},
                  "attachments": [{
                    "photo_image": {"uri": "https://scontent.fhan5-1.fna.fbcdn.net/v/t39.30808-6/comment_trash.jpg", "width": 800, "height": 800}
                  }]
                }]
              },
              "related_stories": [{
                "story": {
                  "message": {"text": "Bài viết gợi ý bên dưới"},
                  "attachments": [{
                    "photo_image": {"uri": "https://scontent.fhan5-1.fna.fbcdn.net/v/t39.30808-6/suggested_trash.jpg", "width": 1080, "height": 1080}
                  }]
                }
              }]
            }]
          ]]
        }
      </script>
    </body></html>
  `;

  const result = extractFromRelayJson(multiStoryHtml);
  assert.equal(result.caption, 'Bài viết chính xác duy nhất');
  assert.deepEqual(result.imageUrls, [
    'https://scontent.fhan5-1.fna.fbcdn.net/v/t39.30808-6/main_post_img.jpg',
  ]);
});
