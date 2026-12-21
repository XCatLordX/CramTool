import AVFoundation
import UIKit
import CramCore

/// 答題音效與震動
final class Feedback {
    private let library: Library
    private var players: [Cue: AVAudioPlayer] = [:]

    init(library: Library) {
        self.library = library
        // 環境音：靜音模式時不出聲、不打斷其他 App 的音樂
        try? AVAudioSession.sharedInstance().setCategory(.ambient, options: [.mixWithOthers])
        for cue in [Cue.correct, .wrong, .finish] {
            if let p = try? AVAudioPlayer(data: Synth.wav(for: cue)) {
                p.prepareToPlay()
                players[cue] = p
            }
        }
    }

    func play(_ cue: Cue) {
        if library.settings.soundEnabled, let p = players[cue] {
            p.currentTime = 0
            p.play()
        }
        if library.settings.hapticsEnabled {
            let g = UINotificationFeedbackGenerator()
            switch cue {
            case .correct, .finish: g.notificationOccurred(.success)
            case .wrong: g.notificationOccurred(.error)
            }
        }
    }
}

/// 用程式合成提示音（不需要音效檔）
enum Synth {
    static let rate = 44_100

    /// (頻率 Hz, 秒數)
    static func notes(for cue: Cue) -> [(Double, Double)] {
        switch cue {
        case .correct: [(1046.5, 0.09), (1568.0, 0.16)]          // C6 → G6 上揚
        case .wrong: [(220.0, 0.12), (196.0, 0.2)]               // 低音下降
        case .finish: [(784.0, 0.1), (988.0, 0.1), (1175.0, 0.1), (1568.0, 0.25)]
        }
    }

    static func wav(for cue: Cue) -> Data {
        var samples: [Int16] = []
        for (freq, dur) in notes(for: cue) {
            let n = Int(Double(rate) * dur)
            for i in 0..<n {
                let t = Double(i) / Double(rate)
                // 起音 5ms、指數衰減
                let env = min(1, t / 0.005) * exp(-t * 9)
                let v = sin(2 * .pi * freq * t) * 0.8 + sin(4 * .pi * freq * t) * 0.15
                samples.append(Int16(max(-1, min(1, v * env * 0.45)) * Double(Int16.max)))
            }
        }
        var d = Data()
        func u32(_ v: UInt32) { var x = v.littleEndian; d.append(Data(bytes: &x, count: 4)) }
        func u16(_ v: UInt16) { var x = v.littleEndian; d.append(Data(bytes: &x, count: 2)) }
        let bytes = UInt32(samples.count * 2)
        d.append(contentsOf: Array("RIFF".utf8)); u32(36 + bytes)
        d.append(contentsOf: Array("WAVE".utf8))
        d.append(contentsOf: Array("fmt ".utf8)); u32(16); u16(1); u16(1); u32(UInt32(rate)); u32(UInt32(rate * 2)); u16(2); u16(16)
        d.append(contentsOf: Array("data".utf8)); u32(bytes)
        samples.withUnsafeBufferPointer { d.append(Data(buffer: $0)) }
        return d
    }
}
