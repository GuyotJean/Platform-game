// Web Audio API synthwave background music generator (zero external audio files)
class GameMusic {
    constructor() {
        this.ctx = null;
        this.masterGain = null;
        this.isPlaying = false;
        this.muted = localStorage.getItem('gravityMuted') === 'true';
        this.timerId = null;
        this.nextNoteTime = 0;
        this.currentStep = 0;

        // 118 BPM -> 16th note duration in seconds
        this.stepDuration = 60 / 118 / 4;

        // 4-bar progression (64 steps total): Am -> F -> C -> G
        this.bassNotes = [
            // Bar 1: Am (A2 = 110 Hz, A3 = 220 Hz)
            110.00, 0, 110.00, 220.00, 110.00, 0, 110.00, 220.00,
            110.00, 0, 110.00, 220.00, 110.00, 0, 164.81, 0,
            // Bar 2: F (F2 = 87.31 Hz, F3 = 174.61 Hz)
            87.31, 0, 87.31, 174.61, 87.31, 0, 87.31, 174.61,
            87.31, 0, 87.31, 174.61, 87.31, 0, 130.81, 0,
            // Bar 3: C (C3 = 130.81 Hz, C4 = 261.63 Hz)
            130.81, 0, 130.81, 261.63, 130.81, 0, 130.81, 261.63,
            130.81, 0, 130.81, 261.63, 130.81, 0, 196.00, 0,
            // Bar 4: G (G2 = 98.00 Hz, G3 = 196.00 Hz)
            98.00, 0, 98.00, 196.00, 98.00, 0, 98.00, 196.00,
            98.00, 0, 98.00, 196.00, 98.00, 146.83, 196.00, 0
        ];

        // Neon synth arpeggio / melody over the 64 steps
        this.arpNotes = [
            // Bar 1: A minor (A4, C5, E5, A5)
            440.00, 0, 523.25, 0, 659.25, 0, 523.25, 0,
            440.00, 0, 659.25, 0, 880.00, 0, 659.25, 0,
            // Bar 2: F major (F4, A4, C5, F5)
            349.23, 0, 440.00, 0, 523.25, 0, 440.00, 0,
            349.23, 0, 523.25, 0, 698.46, 0, 523.25, 0,
            // Bar 3: C major (C5, E5, G5, E5)
            523.25, 0, 659.25, 0, 783.99, 0, 659.25, 0,
            523.25, 0, 783.99, 0, 1046.50, 0, 783.99, 0,
            // Bar 4: G major (G4, B4, D5, G5)
            392.00, 0, 493.88, 0, 587.33, 0, 493.88, 0,
            392.00, 0, 587.33, 0, 783.99, 0, 659.25, 0
        ];
    }

    initContext() {
        if (!this.ctx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            this.ctx = new AudioCtx();
            this.masterGain = this.ctx.createGain();
            this.masterGain.gain.value = this.muted ? 0 : 0.2;
            this.masterGain.connect(this.ctx.destination);
        }
        if (this.ctx.state === 'suspended') {
            this.ctx.resume();
        }
    }

    start() {
        this.initContext();
        if (this.isPlaying) return;

        this.isPlaying = true;
        this.currentStep = 0;
        this.nextNoteTime = this.ctx.currentTime + 0.05;

        // Lookahead scheduler runs every 25ms, schedules 100ms ahead
        this.timerId = setInterval(() => this.scheduler(), 25);
    }

    stop() {
        this.isPlaying = false;
        if (this.timerId) {
            clearInterval(this.timerId);
            this.timerId = null;
        }
    }

    toggleMute() {
        this.muted = !this.muted;
        localStorage.setItem('gravityMuted', String(this.muted));
        if (this.masterGain && this.ctx) {
            this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.2, this.ctx.currentTime, 0.03);
        }
        return this.muted;
    }

    scheduler() {
        if (!this.isPlaying || !this.ctx) return;
        while (this.nextNoteTime < this.ctx.currentTime + 0.1) {
            this.scheduleStep(this.currentStep, this.nextNoteTime);
            this.nextNoteTime += this.stepDuration;
            this.currentStep = (this.currentStep + 1) % 64;
        }
    }

    scheduleStep(step, time) {
        const bassFreq = this.bassNotes[step];
        if (bassFreq > 0) {
            this.playBass(bassFreq, time, this.stepDuration * 1.4);
        }

        const arpFreq = this.arpNotes[step];
        if (arpFreq > 0) {
            this.playLead(arpFreq, time, this.stepDuration * 1.7);
        }

        // Kick on quarter beats (steps 0, 4, 8, 12)
        if (step % 4 === 0) {
            this.playKick(time);
        }

        // Soft off-beat hi-hat pulse
        if (step % 4 === 2) {
            this.playHiHat(time);
        }
    }

    playBass(freq, time, duration) {
        const osc = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();

        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, time);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(420, time);
        filter.frequency.exponentialRampToValueAtTime(160, time + duration);

        gain.gain.setValueAtTime(0.001, time);
        gain.gain.linearRampToValueAtTime(0.45, time + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);

        osc.start(time);
        osc.stop(time + duration + 0.02);
    }

    playLead(freq, time, duration) {
        const osc = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, time);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1800, time);

        gain.gain.setValueAtTime(0.001, time);
        gain.gain.linearRampToValueAtTime(0.22, time + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);

        osc.start(time);
        osc.stop(time + duration + 0.02);
    }

    playKick(time) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(125, time);
        osc.frequency.exponentialRampToValueAtTime(42, time + 0.11);

        gain.gain.setValueAtTime(0.5, time);
        gain.gain.exponentialRampToValueAtTime(0.001, time + 0.12);

        osc.connect(gain);
        gain.connect(this.masterGain);

        osc.start(time);
        osc.stop(time + 0.13);
    }

    playHiHat(time) {
        const osc = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();

        osc.type = 'square';
        osc.frequency.setValueAtTime(6200, time);

        filter.type = 'highpass';
        filter.frequency.setValueAtTime(5000, time);

        gain.gain.setValueAtTime(0.04, time);
        gain.gain.exponentialRampToValueAtTime(0.001, time + 0.035);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);

        osc.start(time);
        osc.stop(time + 0.04);
    }
}
