// modules/social-poster/ios/SocialPosterModule.swift
import ExpoModulesCore
import ImageIO
import Photos
import UIKit

internal struct ShareOptionsRecord: Record {
  @Field var platform: String = "zalo"
  @Field var text: String = ""
  @Field var imageUris: [String] = []
  @Field var copyToClipboard: Bool = true
  @Field var iosStrategy: String = "share_sheet"

  init() {}
}

internal struct ShareResultRecord: Record {
  @Field var launched: Bool = true
  @Field var mode: String = "ios_share_sheet"
  @Field var completed: Bool = true
  @Field var activityType: String = ""
  @Field var imageCount: Int = 0
  @Field var copiedCaption: Bool = false

  init() {}

  init(
    launched: Bool,
    mode: String,
    completed: Bool,
    activityType: String,
    imageCount: Int,
    copiedCaption: Bool
  ) {
    self.launched = launched
    self.mode = mode
    self.completed = completed
    self.activityType = activityType
    self.imageCount = imageCount
    self.copiedCaption = copiedCaption
  }
}

public final class SocialPosterModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SocialPoster")

    AsyncFunction("isAppInstalledAsync") { (platform: String) -> Bool in
      let scheme = platform.lowercased() == "zalo" ? "zalo://" : "fb://"
      guard let url = URL(string: scheme) else {
        return false
      }
      return UIApplication.shared.canOpenURL(url)
    }
    .runOnQueue(.main)

    AsyncFunction("isAccessibilityEnabledAsync") { () -> Bool in
      return false
    }

    AsyncFunction("openAccessibilitySettingsAsync") { () -> Bool in
      return false
    }

    AsyncFunction("shareToAppAsync") { (options: ShareOptionsRecord, promise: Promise) in
      let cleanText = options.text.trimmingCharacters(in: .whitespacesAndNewlines)
      var copiedCaption = false

      if options.copyToClipboard && !cleanText.isEmpty {
        UIPasteboard.general.string = cleanText
        copiedCaption = true
      }

      let rawUrls = self.resolveLocalFileUrls(from: options.imageUris)

      if rawUrls.isEmpty && cleanText.isEmpty {
        promise.reject("ERR_EMPTY_CONTENT", "Chưa có nội dung hoặc ảnh để đăng.")
        return
      }

      let preparedImages = self.prepareImages(from: rawUrls)

      if options.iosStrategy == "save_and_open" {
        self.handleSaveAndOpen(
          platform: options.platform,
          preparedImages: preparedImages,
          copiedCaption: copiedCaption,
          promise: promise
        )
        return
      }

      self.presentShareSheet(
        platform: options.platform,
        text: cleanText,
        preparedImages: preparedImages,
        copiedCaption: copiedCaption,
        promise: promise
      )
    }
    .runOnQueue(.main)
  }

  private func resolveLocalFileUrls(from rawUris: [String]) -> [URL] {
    var urls: [URL] = []
    for raw in rawUris {
      if let url = URL(string: raw), url.isFileURL {
        if FileManager.default.fileExists(atPath: url.path) {
          urls.append(url)
        }
      } else if FileManager.default.fileExists(atPath: raw) {
        urls.append(URL(fileURLWithPath: raw))
      }
    }
    return urls
  }

  private func loadDecodedImage(at url: URL) -> UIImage? {
    if let img = UIImage(contentsOfFile: url.path) {
      return img
    }
    guard let data = try? Data(contentsOf: url),
          let source = CGImageSourceCreateWithData(data as CFData, nil),
          let cgImage = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
      return nil
    }
    return UIImage(cgImage: cgImage)
  }

  /// Downscales oversized images to max 2048px on longest edge so Zalo's iOS Share Extension
  /// ("Nhật ký") never crashes or OOMs when loading multiple UIImage attachments.
  private func normalizedImageForShare(_ image: UIImage, maxDimension: CGFloat = 2048) -> UIImage {
    let pixelWidth = image.size.width * image.scale
    let pixelHeight = image.size.height * image.scale
    let longest = max(pixelWidth, pixelHeight)

    let targetSize: CGSize
    if longest > maxDimension && longest > 0 {
      let ratio = maxDimension / longest
      targetSize = CGSize(
        width: floor(pixelWidth * ratio),
        height: floor(pixelHeight * ratio)
      )
    } else {
      targetSize = CGSize(width: pixelWidth, height: pixelHeight)
    }

    let format = UIGraphicsImageRendererFormat()
    format.scale = 1.0
    format.opaque = true
    let renderer = UIGraphicsImageRenderer(size: targetSize, format: format)
    return renderer.image { _ in
      image.draw(in: CGRect(origin: .zero, size: targetSize))
    }
  }

  private func prepareImages(from rawUrls: [URL]) -> [(url: URL, image: UIImage?)] {
    let fm = FileManager.default
    let stagingDir = fm.temporaryDirectory.appendingPathComponent("social_poster_staged", isDirectory: true)
    try? fm.createDirectory(at: stagingDir, withIntermediateDirectories: true)

    // Keep files for 10 minutes instead of wiping immediately so background Share Extensions
    // (like Zalo Nhật ký) can still finish reading if another share starts soon.
    let cutoff = Date().addingTimeInterval(-600)
    if let existing = try? fm.contentsOfDirectory(
      at: stagingDir,
      includingPropertiesForKeys: [.creationDateKey]
    ) {
      for old in existing {
        let created = (try? old.resourceValues(forKeys: [.creationDateKey]).creationDate) ?? Date.distantPast
        if created < cutoff {
          try? fm.removeItem(at: old)
        }
      }
    }

    var results: [(url: URL, image: UIImage?)] = []
    let stamp = Int(Date().timeIntervalSince1970)

    for (idx, sourceUrl) in rawUrls.enumerated() {
      let decoded = loadDecodedImage(at: sourceUrl)
      let destUrl = stagingDir.appendingPathComponent("post_\(stamp)_\(idx).jpg")

      if let rawImage = decoded {
        let safeImage = normalizedImageForShare(rawImage)
        if let jpegData = safeImage.jpegData(compressionQuality: 0.9) {
          do {
            try jpegData.write(to: destUrl, options: .atomic)
            results.append((url: destUrl, image: safeImage))
            continue
          } catch {
            // Fall through
          }
        }
        results.append((url: sourceUrl, image: safeImage))
        continue
      }

      results.append((url: sourceUrl, image: nil))
    }

    return results
  }

  private func presentShareSheet(
    platform: String,
    text: String,
    preparedImages: [(url: URL, image: UIImage?)],
    copiedCaption: Bool,
    promise: Promise
  ) {
    // CRITICAL FOR ZALO "NHẬT KÝ" ON iOS:
    // Zalo's iOS Share Extension ("Đăng Nhật ký") crashes with "Có lỗi xảy ra. Vui lòng thử lại."
    // when given a file:// URL inside another app's sandbox tmp/ directory OR a mixed [String + file:// URL]
    // payload via UIActivityItemSource. Passing native UIImage objects (public.image, pre-normalized to <=2048px)
    // alongside plain String (or image-only when Zalo drops mixed items) works reliably for both
    // Zalo Nhật ký and Facebook Feed Share Extension.
    var items: [Any] = []
    let isZalo = platform.lowercased() == "zalo"

    for entry in preparedImages {
      if let image = entry.image {
        items.append(image)
      } else {
        items.append(entry.url)
      }
    }

    if !text.isEmpty {
      if isZalo && !preparedImages.isEmpty {
        // Zalo's iOS "Nhật ký" Share Extension handles pure [UIImage] cleanly and lets the user
        // paste the auto-copied caption directly into the composer without triggering "Có lỗi xảy ra"
        // caused by Zalo's Timeline parser failing on mixed NSExtensionItem (text + image) payloads.
        // Caption is already in UIPasteboard.general.string.
      } else {
        items.insert(text as NSString, at: 0)
      }
    }

    guard let controller = appContext?.utilities?.currentViewController() else {
      promise.reject("ERR_NO_VIEW_CONTROLLER", "Không tìm thấy màn hình hiện tại để mở bảng chia sẻ.")
      return
    }

    let imageCount = preparedImages.count
    let activityVC = UIActivityViewController(activityItems: items, applicationActivities: nil)
    activityVC.completionWithItemsHandler = { activityType, completed, _, error in
      if let error {
        promise.reject("ERR_SHARE_FAILED", error.localizedDescription)
        return
      }
      let result = ShareResultRecord(
        launched: true,
        mode: "ios_share_sheet",
        completed: completed,
        activityType: activityType?.rawValue ?? "",
        imageCount: imageCount,
        copiedCaption: copiedCaption
      )
      promise.resolve(result)
    }

    if let popover = activityVC.popoverPresentationController {
      popover.sourceView = controller.view
      popover.sourceRect = CGRect(
        x: controller.view.bounds.midX,
        y: controller.view.bounds.maxY - 60,
        width: 1,
        height: 1
      )
      popover.permittedArrowDirections = []
    }

    controller.present(activityVC, animated: true)
  }

  private func openTargetSocialApp(
    platform: String,
    imageCount: Int,
    copiedCaption: Bool,
    promise: Promise
  ) {
    DispatchQueue.main.async {
      let schemes = platform.lowercased() == "zalo"
        ? ["zalo://timeline", "zalo://"]
        : ["fb://publish/profile/me", "fb://composer", "fb://"]

      func tryNext(_ index: Int) {
        guard index < schemes.count else {
          promise.reject(
            "ERR_APP_NOT_INSTALLED",
            platform.lowercased() == "zalo"
              ? "Chưa cài đặt Zalo trên iPhone/iPad này."
              : "Chưa cài đặt Facebook trên iPhone/iPad này."
          )
          return
        }

        let scheme = schemes[index]
        guard let url = URL(string: scheme), UIApplication.shared.canOpenURL(url) else {
          tryNext(index + 1)
          return
        }

        UIApplication.shared.open(url, options: [:]) { opened in
          if opened {
            let result = ShareResultRecord(
              launched: true,
              mode: "ios_save_open",
              completed: true,
              activityType: scheme,
              imageCount: imageCount,
              copiedCaption: copiedCaption
            )
            promise.resolve(result)
          } else {
            tryNext(index + 1)
          }
        }
      }

      tryNext(0)
    }
  }

  private func handleSaveAndOpen(
    platform: String,
    preparedImages: [(url: URL, image: UIImage?)],
    copiedCaption: Bool,
    promise: Promise
  ) {
    let imageCount = preparedImages.count
    if preparedImages.isEmpty {
      self.openTargetSocialApp(
        platform: platform,
        imageCount: 0,
        copiedCaption: copiedCaption,
        promise: promise
      )
      return
    }

    PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
      guard status == .authorized || status == .limited else {
        promise.reject("ERR_PHOTO_PERMISSION", "Cần cấp quyền lưu ảnh vào Thư viện ảnh để mở nhanh trên iOS.")
        return
      }

      PHPhotoLibrary.shared().performChanges({
        for entry in preparedImages {
          _ = PHAssetChangeRequest.creationRequestForAssetFromImage(atFileURL: entry.url)
        }
      }) { success, error in
        if let error, !success {
          promise.reject("ERR_PHOTO_SAVE", error.localizedDescription)
          return
        }
        self.openTargetSocialApp(
          platform: platform,
          imageCount: imageCount,
          copiedCaption: copiedCaption,
          promise: promise
        )
      }
    }
  }
}
