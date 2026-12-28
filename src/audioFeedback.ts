export class AudioFeedback {
  private synth: SpeechSynthesis | null;
  private voice: SpeechSynthesisVoice | null;
  private enabled: boolean;
  private lastSpeakTime: number;
  private minSpeakInterval: number;
  private language: string;
  private rate: number;

  constructor(language: string = 'tr-TR', rate: number = 1.0) {
    this.synth = window.speechSynthesis || null;
    this.voice = null;
    this.enabled = true;
    this.lastSpeakTime = 0;
    this.minSpeakInterval = 2500;
    this.language = language;
    this.rate = rate;

    if (this.synth) {
      this.loadVoice();
    }
  }

  private loadVoice(): void {
    if (!this.synth) return;

    const voices = this.synth.getVoices();
    this.voice = voices.find(v => v.lang.startsWith(this.language)) || voices[0] || null;
  }

  speak(message: string, force: boolean = false): void {
    if (!this.enabled || !this.synth || !message) {
      return;
    }

    const now = Date.now();
    const timeSinceLastSpeak = now - this.lastSpeakTime;

    if (!force && timeSinceLastSpeak < this.minSpeakInterval) {
      return;
    }

    this.synth.cancel();

    const utterance = new SpeechSynthesisUtterance(message);
    utterance.lang = this.language;
    utterance.rate = this.rate;
    utterance.pitch = 1.0;

    if (this.voice) {
      utterance.voice = this.voice;
    }

    utterance.onerror = (event) => {
      console.warn('Ses hatası:', event.error);
    };

    try {
      this.synth.speak(utterance);
      this.lastSpeakTime = now;
    } catch (e) {
      console.error('Ses çalınamadı:', e);
    }
  }

  speakPraise(): void {
    const praises = [
      'Mükemmel gidiyorsun!',
      'Güzel gidiyorsun!',
      'Aynen böyle, devam!',
      'Süpersin!',
      'Harika, devam et!',
    ];
    const message = praises[Math.floor(Math.random() * praises.length)];
    this.speak(message);
  }

  speakEncouragement(): void {
    const encouragements = [
      'Biraz daha aşağı in.',
      'Biraz daha yüksel.',
      'Sırtını dik tut.',
      'Dengeni koru.',
      'Yavaşça devam et.',
    ];
    const message = encouragements[Math.floor(Math.random() * encouragements.length)];
    this.speak(message);
  }

  speakFormCorrection(feedback: string): void {
    if (feedback && feedback.length < 80) {
      this.speak(feedback);
    }
  }

  speakRepetitionComplete(): void {
    const messages = [
      'Bir tane daha!',
      'Harika!',
      'Devam!',
      'Tekrar tamamlandı!',
    ];
    const message = messages[Math.floor(Math.random() * messages.length)];
    this.speak(message);
  }

  speakWorkoutComplete(): void {
    this.speak('You came, you saw, you do your sport!', true);
  }

  speakMovementNotFound(): void {
    this.speak('Hareket algılanamadı.');
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled && this.synth) {
      this.synth.cancel();
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setMinSpeakInterval(interval: number): void {
    this.minSpeakInterval = interval;
  }

  cancel(): void {
    if (this.synth) {
      this.synth.cancel();
    }
  }

  pause(): void {
    if (this.synth) {
      this.synth.pause();
    }
  }

  resume(): void {
    if (this.synth) {
      this.synth.resume();
    }
  }
}
