// Optional reference adapter. Compile on macOS 13+ with swiftc.
import AVFoundation
import Foundation

struct Request: Decodable {
    let text: String
    let rate: Float
    let voiceURI: String?
}

struct Boundary: Encodable {
    let charIndex: Int
    let charLength: Int
    let elapsedTime: Double
}

struct Response: Encodable {
    let audioBase64: String
    let audioContentType = "audio/wav"
    let boundaries: [Boundary]
}

func wav(_ samples: Data, sampleRate: UInt32) -> Data {
    var data = Data()
    func tag(_ value: String) { data.append(contentsOf: value.utf8) }
    func number<T: FixedWidthInteger>(_ n: T) {
        withUnsafeBytes(of: n.littleEndian) { data.append(contentsOf: $0) }
    }
    tag("RIFF")
    number(UInt32(samples.count + 36))
    tag("WAVEfmt ")
    number(UInt32(16))
    number(UInt16(1))
    number(UInt16(1))
    number(sampleRate)
    number(sampleRate * 2)
    number(UInt16(2))
    number(UInt16(16))
    tag("data")
    number(UInt32(samples.count))
    data.append(samples)
    return data
}

final class Recording: @unchecked Sendable {
    private let lock = NSLock()
    private var samples = Data()
    private var markers: [(NSRange, Int)] = []
    private var rate = 0.0
    private var bytesPerFrame = 0
    private var finished = false

    func append(_ buffer: AVAudioBuffer) {
        lock.lock()
        defer { lock.unlock() }
        guard let pcm = buffer as? AVAudioPCMBuffer else { exit(2) }
        if pcm.frameLength == 0 { finished = true; return }
        guard pcm.format.channelCount == 1, let channel = pcm.floatChannelData?[0],
              samples.count + 2 * Int(pcm.frameLength) <= 20 * 1024 * 1024 else { exit(2) }
        if rate != 0 && rate != pcm.format.sampleRate { exit(2) }
        rate = pcm.format.sampleRate
        bytesPerFrame = Int(pcm.format.streamDescription.pointee.mBytesPerFrame)
        let frames = UnsafeBufferPointer(start: channel, count: Int(pcm.frameLength))
        let signed = frames.map { Int16(max(-1, min(1, $0)) * 32767).littleEndian }
        signed.withUnsafeBytes { samples.append(contentsOf: $0) }
    }

    func mark(_ batch: [AVSpeechSynthesisMarker]) {
        lock.lock()
        defer { lock.unlock() }
        for marker in batch where marker.mark == .word {
            markers.append((marker.textRange, Int(marker.byteSampleOffset)))
        }
    }

    func response() -> Response? {
        lock.lock()
        defer { lock.unlock() }
        guard finished, rate > 0, bytesPerFrame > 0 else { return nil }
        let audio = wav(samples, sampleRate: UInt32(rate))
        // Positions refer to the original float PCM, before 16-bit conversion.
        let boundaries = markers.compactMap { range, offset -> Boundary? in
            guard offset >= 0, offset / bytesPerFrame < samples.count / 2 else { return nil }
            return Boundary(charIndex: range.location, charLength: range.length,
                            elapsedTime: Double(offset) / Double(bytesPerFrame) / rate)
        }
        return Response(audioBase64: audio.base64EncodedString(), boundaries: boundaries)
    }
}

func run() throws {
    let input = FileHandle.standardInput.readDataToEndOfFile()
    let request = try JSONDecoder().decode(Request.self, from: input)
    guard (1...1200).contains(request.text.utf16.count) else { exit(2) }
    let utterance = AVSpeechUtterance(string: request.text)
    let name = ProcessInfo.processInfo.environment["TTS_VOICE"] ?? request.voiceURI ?? "Samantha"
    let installed = AVSpeechSynthesisVoice.speechVoices()
    guard let voice = installed.first(where: { $0.identifier == name || $0.name == name }) else { exit(2) }
    utterance.voice = voice
    utterance.rate = min(AVSpeechUtteranceMaximumSpeechRate,
                         max(AVSpeechUtteranceMinimumSpeechRate, request.rate * AVSpeechUtteranceDefaultSpeechRate))
    let recording = Recording()
    let synth = AVSpeechSynthesizer()
    synth.write(utterance, toBufferCallback: recording.append, toMarkerCallback: recording.mark)
    let deadline = Date(timeIntervalSinceNow: 25)
    while Date() < deadline {
        RunLoop.current.run(until: Date(timeIntervalSinceNow: 0.02))
        if let result = recording.response() {
            FileHandle.standardOutput.write(try JSONEncoder().encode(result))
            return
        }
    }
    exit(2)
}

do { try run() } catch { exit(2) }
