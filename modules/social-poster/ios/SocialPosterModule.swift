// modules/social-poster/ios/SocialPosterModule.swift
import ExpoModulesCore
import ImageIO
import LinkPresentation
import Photos
import UIKit
import UniformTypeIdentifiers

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

/// Supplies a real local JPEG file URL (plus UIImage thumbnail metadata) so both Zalo
/// and Facebook Share Extensions receive valid public.jpeg attachments even when the
/// source downloaded from Facebook CDN was WebP or had an arbitrary cache path.
private final class ShareImageItemSource: NSObject, UIActivityItemSource {
  private let fileUrl: URL
  private let previewImage: UIImage?
  private let captionPreview: String

  init(fileUrl: URL, previewImage: UIImage?, captionPreview: String) {
    self.fileUrl = fileUrl
    self.previewImage = previewImage
    self.captionPreview = captionPreview
    super.init()
  }

  func activityViewControllerPlaceholderItem(_ activityViewController: UIActivityViewController) -> Any {
    return previewImage ?? fileUrl
  }

  func activityViewController(
    _ activityViewController: UIActivityViewController,
    itemForActivityType activityType: UIActivity.ActivityType?
  ) -> Any? {
    // Passing a real file:// .jpg URL lets iOS Share Extensions (Zalo, Facebook, Messenger)
    // load public.jpeg / public.file-url directly without hitting Share Extension 120MB RAM limits.
    return fileUrl
  }

  func activityViewController(
    _ activityViewController: UIActivityViewController,
    dataTypeIdentifierForActivityType activityType: UIActivity.ActivityType?
  ) -> String {
    return UTType.jpeg.identifier
  }

  func activityViewControllerLinkMetadata(_ activityViewController: UIActivityViewController) -> LPLinkMetadata? {
    let meta = LPLinkMetadata()
    if !captionPreview.isEmpty {
      meta.title = String(captionPreview.prefix(120))
    }
    if let previewImage {
      meta.imageProvider = NSItemProvider(object: previewImage)
    }
    return meta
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

      // Convert every cached/picked image (including WebP / HEIC) to standard JPEG files
      // so Zalo & Facebook iOS Share Extensions and Photos library always accept them cleanly.
      let preparedImages = self.prepareJpegFiles(from: rawUrls)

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
    // Fallback via ImageIO (handles WebP / HEIC / AVIF formats that UIImage(contentsOfFile:) may skip)
    guard let data = try? Data(contentsOf: url),
          let source = CGImageSourceCreateWithData(data as CFData, nil),
          let cgImage = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
      return nil
    }
    return UIImage(cgImage: cgImage)
  }

  private func prepareJpegFiles(from rawUrls: [URL]) -> [(url: URL, image: UIImage?)] {
    let fm = FileManager.default
    let stagingDir = fm.temporaryDirectory.appendingPathComponent("social_poster_staged", isDirectory: true)
    try? fm.createDirectory(at: stagingDir, withIntermediateDirectories: true)

    // Remove older staged files from previous share runs
    if let existing = try? fm.contentsOfDirectory(at: stagingDir, includingPropertiesForKeys: nil) {
      for old in existing {
        try? fm.removeItem(at: old)
      }
    }

    var results: [(url: URL, image: UIImage?)] = []
    let stamp = Int(Date().timeIntervalSince1970)

    for (idx, sourceUrl) in rawUrls.enumerated() {
      let decoded = loadDecodedImage(at: sourceUrl)
      let destUrl = stagingDir.appendingPathComponent("post_\(stamp)_\(idx).jpg")

      if let image = decoded, let jpegData = image.jpegData(compressionQuality: 0.92) {
        do {
          try jpegData.write(to: destUrl, options: .atomic)
          results.append((url: destUrl, image: image))
          continue
        } catch {
          // Fall through to raw copy
        }
      }

      // If conversion failed, copy the original file directly
      do {
        let fallbackUrl = stagingDir.appendingPathComponent("post_\(stamp)_\(idx).\(sourceUrl.pathExtension.isEmpty ? "jpg" : sourceUrl.pathExtension)")
        try fm.copyItem(at: sourceUrl, to: fallbackUrl)
        results.append((url: fallbackUrl, image: decoded))
      } catch {
        results.append((url: sourceUrl, image: decoded))
      }
    }

    return results
  }

  private func presentShareSheet(
    text: String,
    preparedImages: [(url: URL, image: UIImage?)],
    copiedCaption: Bool,
    promise: Promise
  ) {
    // IMPORTANT for Zalo & Facebook Share Extensions on iOS:
    // Pass plain NSString first (Zalo's Share Extension checks NSExtensionItem attachments
    // for kUTTypePlainText / String directly; wrapping text in a custom UIActivityItemSource
    // causes Zalo to drop the caption). Follow with JPEG file-backed ShareImageItemSources.
    var items: [Any] = []
    if !text.isEmpty {
      items.append(text as NSString)
    }

    for entry in preparedImages {
      items.append(
        ShareImageItemSource(
          fileUrl: entry.url,
          previewImage: entry.image,
          captionPreview: text
        )
      )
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
        ? ["zalo://"]
        : ["fb://composer", "fb://publish/profile/me", "fb://"]

      for scheme in schemes {
        if let url = URL(string: scheme), UIApplication.shared.canOpenURL(url) {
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
              promise.reject("ERR_OPEN_FAILED", "Không thể mở ứng dụng \(platform).")
            }
          }
          return
        }
      }

      promise.reject(
        "ERR_APP_NOT_INSTALLED",
        platform.lowercased() == "zalo"
          ? "Chưa cài đặt Zalo trên iPhone/iPad này."
          : "Chưa cài đặt Facebook trên iPhone/iPad này."
      )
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
