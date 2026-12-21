export type AudioCue =
  | 'click'
  | 'step'
  | 'turn'
  | 'jump'
  | 'push'
  | 'switch'
  | 'collect'
  | 'error'
  | 'win'

interface Tone {
  frequency: number
  endFrequency?: number
  delay: number
  duration: number
  waveform: OscillatorType
  volume: number
}

const CUES: Record<AudioCue, readonly Tone[]> = {
  click: [
    { frequency: 660, delay: 0, duration: 0.045, waveform: 'sine', volume: 0.08 },
  ],
  step: [
    { frequency: 420, delay: 0, duration: 0.07, waveform: 'triangle', volume: 0.09 },
  ],
  turn: [
    { frequency: 520, delay: 0, duration: 0.06, waveform: 'sine', volume: 0.08 },
    { frequency: 650, delay: 0.045, duration: 0.06, waveform: 'sine', volume: 0.07 },
  ],
  jump: [
    {
      frequency: 380,
      endFrequency: 760,
      delay: 0,
      duration: 0.22,
      waveform: 'triangle',
      volume: 0.11,
    },
  ],
  push: [
    { frequency: 260, delay: 0, duration: 0.08, waveform: 'triangle', volume: 0.1 },
    { frequency: 210, delay: 0.07, duration: 0.1, waveform: 'triangle', volume: 0.09 },
  ],
  switch: [
    { frequency: 540, delay: 0, duration: 0.1, waveform: 'sine', volume: 0.08 },
    { frequency: 810, delay: 0.08, duration: 0.16, waveform: 'sine', volume: 0.08 },
  ],
  collect: [
    { frequency: 880, delay: 0, duration: 0.08, waveform: 'sine', volume: 0.1 },
    { frequency: 1175, delay: 0.065, duration: 0.16, waveform: 'sine', volume: 0.09 },
  ],
  error: [
    { frequency: 360, delay: 0, duration: 0.11, waveform: 'triangle', volume: 0.11 },
    { frequency: 230, delay: 0.09, duration: 0.18, waveform: 'triangle', volume: 0.1 },
  ],
  win: [
    { frequency: 523, delay: 0, duration: 0.14, waveform: 'sine', volume: 0.09 },
    { frequency: 659, delay: 0.12, duration: 0.14, waveform: 'sine', volume: 0.09 },
    { frequency: 784, delay: 0.24, duration: 0.2, waveform: 'sine', volume: 0.1 },
    { frequency: 1047, delay: 0.42, duration: 0.28, waveform: 'sine', volume: 0.1 },
  ],
}

export class AudioManager {
  private context: AudioContext | null = null
  private muted = false

  isMuted(): boolean {
    return this.muted
  }

  setMuted(isMuted: boolean): void {
    this.muted = isMuted
  }

  play(cue: AudioCue): void {
    if (this.muted) {
      return
    }

    try {
      const context = this.getContext()
      if (context.state === 'suspended') {
        void context.resume().catch((error: unknown) => {
          console.error('Unable to resume audio playback.', error)
        })
      }
      const startTime = context.currentTime
      for (const tone of CUES[cue]) {
        this.playTone(context, tone, startTime)
      }
    } catch (error) {
      console.error('Unable to play game audio.', error)
    }
  }

  dispose(): void {
    const context = this.context
    this.context = null
    if (context && context.state !== 'closed') {
      void context.close().catch((error: unknown) => {
        console.error('Unable to close audio context.', error)
      })
    }
  }

  private getContext(): AudioContext {
    if (!this.context) {
      this.context = new AudioContext()
    }
    return this.context
  }

  private playTone(
    context: AudioContext,
    tone: Tone,
    startTime: number,
  ): void {
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    const start = startTime + tone.delay
    const end = start + tone.duration

    oscillator.type = tone.waveform
    oscillator.frequency.setValueAtTime(tone.frequency, start)
    if (tone.endFrequency !== undefined) {
      oscillator.frequency.exponentialRampToValueAtTime(tone.endFrequency, end)
    }
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(tone.volume, start + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001, end)
    oscillator.connect(gain)
    gain.connect(context.destination)
    oscillator.start(start)
    oscillator.stop(end + 0.015)
  }
}
