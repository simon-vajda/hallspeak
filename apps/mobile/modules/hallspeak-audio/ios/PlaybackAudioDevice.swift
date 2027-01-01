import AVFoundation
import AudioToolbox
import WebRTC

/**
 An output-only audio device for libwebrtc.

 libwebrtc's built-in device plays through the voice-processing I/O unit, which only starts
 under `playAndRecord` and treats the app as a call. This one pulls decoded audio from
 libwebrtc into a plain RemoteIO unit with input disabled, so the session can be `.playback`:
 ordinary media routing, no microphone.
 */
final class PlaybackAudioDevice: NSObject, RTCAudioDevice {
  static let shared = PlaybackAudioDevice()

  // RemoteIO converts from this client format to whatever rate the current route runs at,
  // so a route change never alters what libwebrtc is asked for.
  private static let sampleRate: Double = 48_000

  private var delegate: RTCAudioDeviceDelegate?
  fileprivate var playoutData: RTCAudioDeviceGetPlayoutDataBlock?
  private var unit: AudioUnit?
  fileprivate var running = false

  private(set) var isInitialized = false
  private(set) var isPlayoutInitialized = false
  private(set) var isPlaying = false

  var deviceInputSampleRate: Double { Self.sampleRate }
  var inputIOBufferDuration: TimeInterval { AVAudioSession.sharedInstance().ioBufferDuration }
  var inputNumberOfChannels: Int { 1 }
  var inputLatency: TimeInterval { 0 }
  var deviceOutputSampleRate: Double { Self.sampleRate }
  var outputIOBufferDuration: TimeInterval { AVAudioSession.sharedInstance().ioBufferDuration }
  var outputNumberOfChannels: Int { 1 }
  var outputLatency: TimeInterval { AVAudioSession.sharedInstance().outputLatency }
  var isRecordingInitialized: Bool { false }
  var isRecording: Bool { false }

  static func install() {
    guard
      let type = NSClassFromString("WebRTCModuleOptions") as? NSObject.Type,
      let options = type.perform(NSSelectorFromString("sharedInstance"))?.takeUnretainedValue()
        as? NSObject
    else {
      return
    }
    options.setValue(shared, forKey: "audioDevice")
  }

  private override init() {
    super.init()
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(interrupted(_:)),
      name: AVAudioSession.interruptionNotification,
      object: nil
    )
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(mediaServicesReset),
      name: AVAudioSession.mediaServicesWereResetNotification,
      object: nil
    )
  }

  func initialize(with delegate: RTCAudioDeviceDelegate) -> Bool {
    self.delegate = delegate
    playoutData = delegate.getPlayoutData
    isInitialized = true
    return true
  }

  func terminateDevice() -> Bool {
    _ = stopPlayout()
    disposeUnit()
    delegate = nil
    playoutData = nil
    isInitialized = false
    return true
  }

  func initializePlayout() -> Bool {
    if isPlayoutInitialized {
      return true
    }
    isPlayoutInitialized = makeUnit()
    return isPlayoutInitialized
  }

  func startPlayout() -> Bool {
    guard isPlayoutInitialized || initializePlayout(), let unit else {
      return false
    }
    isPlaying = true
    return start(unit)
  }

  func stopPlayout() -> Bool {
    isPlaying = false
    running = false
    if let unit {
      AudioOutputUnitStop(unit)
    }
    return true
  }

  func initializeRecording() -> Bool { false }
  func startRecording() -> Bool { false }
  func stopRecording() -> Bool { true }

  private func start(_ unit: AudioUnit) -> Bool {
    let status = AudioOutputUnitStart(unit)
    running = status == noErr
    if !running {
      NSLog("[HallspeakAudio] AudioOutputUnitStart failed: %d", status)
    }
    return running
  }

  private func makeUnit() -> Bool {
    var description = AudioComponentDescription(
      componentType: kAudioUnitType_Output,
      componentSubType: kAudioUnitSubType_RemoteIO,
      componentManufacturer: kAudioUnitManufacturer_Apple,
      componentFlags: 0,
      componentFlagsMask: 0
    )
    guard let component = AudioComponentFindNext(nil, &description) else {
      return false
    }

    var created: AudioUnit?
    guard AudioComponentInstanceNew(component, &created) == noErr, let unit = created else {
      return false
    }

    var disabled: UInt32 = 0
    var format = AudioStreamBasicDescription(
      mSampleRate: Self.sampleRate,
      mFormatID: kAudioFormatLinearPCM,
      mFormatFlags: kLinearPCMFormatFlagIsSignedInteger | kLinearPCMFormatFlagIsPacked,
      mBytesPerPacket: 2,
      mFramesPerPacket: 1,
      mBytesPerFrame: 2,
      mChannelsPerFrame: 1,
      mBitsPerChannel: 16,
      mReserved: 0
    )
    var callback = AURenderCallbackStruct(
      inputProc: renderPlayout,
      inputProcRefCon: Unmanaged.passUnretained(self).toOpaque()
    )

    let statuses = [
      AudioUnitSetProperty(
        unit, kAudioOutputUnitProperty_EnableIO, kAudioUnitScope_Input, 1, &disabled,
        UInt32(MemoryLayout<UInt32>.size)),
      AudioUnitSetProperty(
        unit, kAudioUnitProperty_StreamFormat, kAudioUnitScope_Input, 0, &format,
        UInt32(MemoryLayout<AudioStreamBasicDescription>.size)),
      AudioUnitSetProperty(
        unit, kAudioUnitProperty_SetRenderCallback, kAudioUnitScope_Input, 0, &callback,
        UInt32(MemoryLayout<AURenderCallbackStruct>.size)),
      AudioUnitInitialize(unit),
    ]

    if let failure = statuses.first(where: { $0 != noErr }) {
      NSLog("[HallspeakAudio] RemoteIO setup failed: %d", failure)
      AudioComponentInstanceDispose(unit)
      return false
    }

    self.unit = unit
    return true
  }

  private func disposeUnit() {
    if let unit {
      AudioOutputUnitStop(unit)
      AudioUnitUninitialize(unit)
      AudioComponentInstanceDispose(unit)
    }
    unit = nil
    running = false
    isPlayoutInitialized = false
  }

  /// Restarts output that an interruption stopped. libwebrtc still believes it is playing, so
  /// it never asks again by itself.
  func resume() {
    delegate?.dispatchAsync { [weak self] in
      guard let self, self.isPlaying, !self.running, let unit = self.unit else { return }
      _ = self.start(unit)
    }
  }

  /// Stops output before the session is deactivated, which stops the unit without telling it.
  /// Left marked as running, `resume` would find nothing to restart.
  func suspend() {
    delegate?.dispatchSync { [weak self] in
      guard let self, self.running, let unit = self.unit else { return }
      AudioOutputUnitStop(unit)
      self.running = false
    }
  }

  @objc private func interrupted(_ notification: Notification) {
    guard
      let raw = notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
      AVAudioSession.InterruptionType(rawValue: raw) == .began
    else {
      return
    }

    delegate?.dispatchAsync { [weak self] in
      self?.running = false
      self?.delegate?.notifyAudioOutputInterrupted()
    }
  }

  @objc private func mediaServicesReset() {
    delegate?.dispatchAsync { [weak self] in
      guard let self else { return }
      let wasPlaying = self.isPlaying
      self.disposeUnit()
      self.delegate?.notifyAudioOutputInterrupted()
      if wasPlaying {
        _ = self.startPlayout()
      }
    }
  }
}

private func renderPlayout(
  refCon: UnsafeMutableRawPointer,
  actionFlags: UnsafeMutablePointer<AudioUnitRenderActionFlags>,
  timestamp: UnsafePointer<AudioTimeStamp>,
  bus: UInt32,
  frameCount: UInt32,
  data: UnsafeMutablePointer<AudioBufferList>?
) -> OSStatus {
  guard let data else {
    return noErr
  }

  let device = Unmanaged<PlaybackAudioDevice>.fromOpaque(refCon).takeUnretainedValue()
  if device.running, let pull = device.playoutData {
    return pull(actionFlags, timestamp, Int(bus), frameCount, data)
  }

  for buffer in UnsafeMutableAudioBufferListPointer(data) {
    if let bytes = buffer.mData {
      memset(bytes, 0, Int(buffer.mDataByteSize))
    }
  }
  actionFlags.pointee.insert(.unitRenderAction_OutputIsSilence)
  return noErr
}
