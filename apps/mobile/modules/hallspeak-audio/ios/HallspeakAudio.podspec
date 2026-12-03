Pod::Spec.new do |s|
  s.name           = 'HallspeakAudio'
  s.version        = '1.0.0'
  s.summary        = 'Owns the listener audio session and its system media controls.'
  s.description    = 'Local Expo module: audio session, background survival, now playing.'
  s.author         = ''
  s.homepage       = 'https://hallspeak.app'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  # The same WebRTC build react-native-webrtc links: PlaybackAudioDevice implements its
  # RTCAudioDevice protocol and is handed to that library's peer connection factory.
  s.dependency 'JitsiWebRTC', '~> 124.0.0'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
  s.resource_bundles = { 'HallspeakAudioArtwork' => ['Artwork/*.png'] }
end
