// modules/social-poster/ios/SocialPosterModule.swift
import ExpoModulesCore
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

private final class CaptionActivityItemSource: NSObject, UIActivityItemSource {
  private let caption: String

  init(caption: String) {
    self.caption = caption
    super.init()
  }

  func activityViewControllerPlaceholderItem(_ activityViewController: UIActivityViewController) -> Any {
    return caption
  }

  func activityViewController(
    _ activityViewController: UIActivityViewController,
    itemForActivityType activityType: UIActivity.ActivityType?
  ) -> Any? {
    return caption
  }

  func activityViewController(
    _ activityViewController: UIActivityViewController,
    subjectForActivityType activityType: UIActivity.ActivityType?
  ) -> String {
    return String(caption.prefix(120))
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

      let fileUrls = self.resolveLocalFileUrls(from: options.imageUris)

      if fileUrls.isEmpty && cleanText.isEmpty {
        promise.reject("ERR_EMPTY_CONTENT", "Chưa có nội dung hoặc ảnh để đăng.")
        return
      }

      if options.iosStrategy == "save_and_open" {
        self.handleSaveAndOpen(
          platform: options.platform,
          fileUrls: fileUrls,
          copiedCaption: copiedCaption,
          promise: promise
        )
        return
      }

      self.presentShareSheet(
        text: cleanText,
        fileUrls: fileUrls,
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

  private func presentShareSheet(
    text: String,
    fileUrls: [URL],
    copiedCaption: Bool,
    promise: Promise
  ) {
    var items: [Any] = []
    if !text.isEmpty {
      items.append(CaptionActivityItemSource(caption: text))
    }

    for url in fileUrls {
      if let image = UIImage(contentsOfFile: url.path) {
        items.append(image)
      } else {
        items.append(url)
      }
    }

    guard let controller = appContext?.utilities?.currentViewController() else {
      promise.reject("ERR_NO_VIEW_CONTROLLER", "Không tìm thấy màn hình hiện tại để mở bảng chia sẻ.")
      return
    }

    let imageCount = fileUrls.count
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
    fileUrls: [URL],
    copiedCaption: Bool,
    promise: Promise
  ) {
    let imageCount = fileUrls.count
    if fileUrls.isEmpty {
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
        for fileUrl in fileUrls {
          _ = PHAssetChangeRequest.creationRequestForAssetFromImage(atFileURL: fileUrl)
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
