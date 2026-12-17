# FB → FB / Zalo (iOS & Android)

Ứng dụng di động đa nền tảng (React Native + Expo SDK 58 + Native Kotlin/Swift module) giúp lấy tự động ảnh và nội dung từ link bài viết Facebook rồi chuyển 1 chạm sang màn hình đăng bài Zalo hoặc Facebook.

## Tính năng chính

1. **Lấy nội dung & ảnh từ link Facebook**
   - Hỗ trợ đầy đủ link `facebook.com/share/...`, `posts`, `permalink.php`, `photo`, `groups`, `m.facebook.com`, `fb.watch`, `l.facebook.com`.
   - Pipeline 4 tầng: Custom API (nếu có) → HTML Relay/GraphQL JSON → Facebook Crawler OG → `mbasic.facebook.com` → **Trình duyệt nhúng WebView tự động** khi Facebook chặn HTTP.
   - **Cài đặt nâng cao**: Đăng nhập Facebook trực tiếp trong trình duyệt nhúng của app, dán Cookie thủ công, đổi User-Agent, cấu hình API proxy riêng.
2. **Chỉnh sửa nội dung & quản lý ảnh**
   - Sửa nhanh chữ, nút **Chép** / **Xoá** gọn trong một chạm.
   - Xem trước ảnh, xoá từng ảnh, đổi thứ tự ảnh bìa, hoặc thêm ảnh từ thư viện máy.
   - Lưu lịch sử 25 bài đã lấy gần nhất để khôi phục nhanh.
3. **Đăng 1 chạm sang Facebook & Zalo (Native Android + iOS)**
   - **Android (`modules/social-poster/android`)**: Kotlin `SocialPosterModule` dùng `FileProvider` + `ACTION_SEND` / `ACTION_SEND_MULTIPLE` + `ClipData` nhắm thẳng package `com.zing.zalo` và `com.facebook.katana` (`com.facebook.lite`), kèm tự chép caption vào clipboard.
   - **iOS (`modules/social-poster/ios`)**: Swift `SocialPosterModule` hỗ trợ 2 chế độ:
     - **Share Extension (Mặc định)**: mở `UIActivityViewController` đính kèm toàn bộ `UIImage[]` + `CaptionActivityItemSource` đẩy trực tiếp vào Zalo / Facebook Share Extension.
     - **Lưu ảnh + Mở thẳng app**: tự lưu ảnh vào Photos (`PHPhotoLibrary`), sao chép chữ vào `UIPasteboard`, rồi deep-link thẳng sang `zalo://` hoặc `fb://`.

## Cách chạy & build

### 1. Chạy thử nhanh (Expo Go)
```bash
npm install
npx expo start
```
Quét mã QR bằng app Expo Go trên iPhone hoặc Android.
> Lưu ý: Expo Go không nạp custom native module `modules/social-poster`; app tự chạy chế độ fallback (`expo-sharing` + `expo-media-library`). Để dùng tính năng **gửi đa ảnh 1 chạm thẳng vào Zalo / Facebook**, hãy build bản Development / Preview bằng EAS Build hoặc Prebuild bên dưới.

### 2. Xuất file `.ipa` (iOS) và `.apk` (Android) MIỄN PHÍ bằng GitHub Actions (không cần máy Mac / không cần Apple Developer $99)
Workflow đã dựng sẵn tại `.github/workflows/build-mobile.yml`:
1. Tạo 1 repo mới trên GitHub rồi push thư mục `fb-reup-app` lên nhánh `main`.
2. Vào tab **Actions → Build iOS IPA & Android APK → Run workflow** (hoặc tự chạy ngay khi push).
3. Chờ ~10–15 phút, tải về 2 artifact:
   - `FBReup-iOS-IPA` (`FBReup-iOS-unsigned.ipa`)
   - `FBReup-Android-APK` (`FBReup-Android.apk`)
4. Cài file `.ipa` lên iPhone:
   - **Windows + Apple ID thường**: dùng **Sideloadly** (https://sideloadly.io), cắm cáp iPhone, kéo file `FBReup-iOS-unsigned.ipa` vào và bấm Start (vào *Cài đặt → Cài đặt chung → Quản lý VPN & Thiết bị* để Tin cậy).
   - **AltStore / SideStore / ESign / TrollStore**: mở thẳng file `.ipa` để ký và cài.

### 3. Build qua EAS Cloud (nếu có Apple Developer Account $99/năm)
```bash
npm install -g eas-cli
eas login
eas init
eas build --platform android --profile preview
eas build --platform ios --profile preview
```

### 4. Build native cục bộ (khi có Android SDK / Xcode)
```bash
npx expo prebuild --clean
npx expo run:android
npx expo run:ios
```

### 5. Kiểm tra TypeScript & Unit Test
```bash
npm run typecheck
npm test
```
