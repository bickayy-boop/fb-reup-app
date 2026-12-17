// modules/social-poster/ios/SocialPosterModule.swift
import ExpoModulesCore
import Photos
import UIKit

struct ShareOptionsRecord: Record {
  @Field
  var platform: String = "zalo"

  @Field
  var text: String = ""

  @Field
  var imageUris: [String] = []

  @Field
  var copyToClipboard: Bool = true

  @Field
  var iosStrategy: String = "share_sheet"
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

    let activityVC = UIActivityViewController(activityItems: items, applicationActivities: nil)
    activityVC.completionWithItemsHandler = { activityType, completed, _, error in
      if let error {
        promise.reject("ERR_SHARE_FAILED", error.localizedDescription)
        return
      }
      promise.resolve([
        "launched": true,
        "mode": "ios_share_sheet",
        "completed": completed,
        "activityType": activityType?.rawValue ?? "",
        "imageCount": fileUrls.count,
        "copiedCaption": copiedCaption
      ])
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

  private func handleSaveAndOpen(
    platform: String,
    fileUrls: [URL],
    copiedCaption: Bool,
    promise: Promise
  ) {
    let openTargetApp: () -> Void = {
      DispatchQueue.main.async {
        let schemes = platform.lowercased() == "zalo"
          ? ["zalo://"]
          : ["fb://composer", "fb://publish/profile/me", "fb://"]

        for scheme in schemes {
          if let url = URL(string: scheme), UIApplication.shared.canOpenURL(url) {
            UIApplication.shared.open(url, options: [:]) { opened in
              if opened {
                promise.resolve([
                  "launched": true,
                  "mode": "ios_save_open",
                  "imageCount": fileUrls.count,
                  "copiedCaption": copiedCaption
                ])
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

    if fileUrls.isEmpty {
      openTargetApp()
      return
    }

    PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
      guard status == .authorized || status == .limited else {
        promise.reject("ERR_PHOTO_PERMISSION", "Cần cấp quyền lưu ảnh vào Thư viện ảnh để mở nhanh trên iOS.")
        return
      }

      PHPhotoLibrary.shared().performChanges({
        for fileUrl in fileUrls {
          PHAssetChangeRequest.creationRequestForAssetFromImage(atFileURL: fileUrl)
        }
      }) { success, error in
        if let error, !success {
          promise.reject("ERR_PHOTO_SAVE", error.localizedDescription)
          return
        }
        openTargetApp()
      }
    }
  }
}
