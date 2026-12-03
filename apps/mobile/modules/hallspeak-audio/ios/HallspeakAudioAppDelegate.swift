import ExpoModulesCore

/// react-native-webrtc reads its audio device once, when its module first loads, so the
/// device is handed over before any app code runs.
public class HallspeakAudioAppDelegate: BaseExpoAppDelegateSubscriber, ExpoAppDelegateSubscriberProtocol {
  @MainActor
  public func subscriberDidRegister() {
    PlaybackAudioDevice.install()
  }
}
