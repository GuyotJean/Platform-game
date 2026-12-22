// Web Audio API calm indie-rock background music generator (zero external audio files)
class GameMusic {
    constructor() {
        this.ctx = null;
        this.masterGain = null;
        this.delayNode = null;
        this.noiseBuffer = null;
        this.isPlaying = false;
        this.muted = localStorage.getItem('gravityMuted') === 'true';
        this.timerId = null;
        this.nextNoteTime = 0;
        this.currentStep = 0;

        // Laid-back rock tempo: 88 BPM -> 16th note duration in seconds
        this.stepDuration = 60 / 88 / 4;

        // 4-bar calm rock progression (64 steps): Em -> D -> C -> G
        // Warm electric bass (steady, unhurried groove)
        this.bassNotes = [
            // Bar 1: Em (E2 = 82.41 Hz)
            82.41, 0, 0, 0, 82.41, 0, 82.41, 0,
            82.41, 0, 82.41, 0, 98.00, 0, 123.47, 0,
            // Bar 2: D (D3 = 146.83 Hz, A2 = 110.00 Hz)
            146.83, 0, 0, 0, 146.83, 0, 146.83, 0,
            110.00, 0, 146.83, 0, 110.00, 0, 123.47, 0,
            // Bar 3: C (C3 = 130.81 Hz, G2 = 98.00 Hz)
            130.81, 0, 0, 0, 130.81, 0, 130.81, 0,
            130.81, 0, 98.00, 0, 130.81, 0, 110.00, 0,
            // Bar 4: G (G2 = 98.00 Hz, D2/D3)
            98.00, 0, 0, 0, 98.00, 0, 98.00, 0,
            98.00, 0, 123.47, 0, 146.83, 0, 110.00, 0
        ];

        // Power chords strummed gently on beat 1 (and softly on beat 3) of each bar
        // Each entry is [root, fifth, octave] in Hz
        this.chords = {
            0:  [164.81, 246.94, 329.63], // Em (E3, B3, E4)
            16: [146.83, 220.00, 293.66], // D  (D3, A3, D4)
            32: [130.81, 196.00, 261.63], // C  (C3, G3, C4)
            48: [196.00, 293.66, 392.00]  // G  (G3, D4, G4)
        };

        // Calm clean electric guitar picking melody with breathing room
        this.guitarNotes = [
            // Bar 1: Em (E4, G4, B4, F#4)
            0, 0, 329.63, 0, 392.00, 0, 493.88, 0,
            0, 0, 392.00, 0, 369.99, 0, 329.63, 0,
            // Bar 2: D (D4, F#4, A4, G4)
            0, 0, 293.66, 0, 369.99, 0, 440.00, 0,
            0, 0, 369.99, 0, 392.00, 0, 369.99, 0,
            // Bar 3: C (C4, E4, G4, E4)
            0, 0, 261.63, 0, 329.63, 0, 392.00, 0,
            0, 0, 329.63, 0, 293.66, 0, 329.63, 0,
            // Bar 4: G (B3, D4, G4, F#4)
            0, 0, 246.94, 0, 293.66, 0, 392.00, 0,
            0, 0, 369.99, 0, 329.63, 0, 293.66, 0
        ];
    }

    initContext() {
        if (!this.ctx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            this.ctx = new AudioCtx();

            this.masterGain = this.ctx.createGain();
            this.masterGain.gain.value = this.muted ? 0 : 0.22;
            this.masterGain.connect(this.ctx.destination);

            // Warm ambient delay for guitar & chords
            this.delayNode = this.ctx.createDelay(1.0);
            this.delayNode.delayTime.value = this.stepDuration * 3; // dotted 8th feel

            const delayFeedback = this.ctx.createGain();
            delayFeedback.gain.value = 0.28;

            const delayFilter = this.ctx.createBiquadFilter();
            delayFilter.type = 'lowpass';
            delayFilter.frequency.value = 950;

            const delayWet = this.ctx.createGain();
            delayWet.gain.value = 0.25;

            this.delayNode.connect(delayFilter);
            delayFilter.connect(delayFeedback);
            delayFeedback.connect(this.delayNode);
            delayFilter.connect(delayWet);
            delayWet.connect(this.masterGain);

            // Pre-build noise buffer for natural snare & hi-hat
            const bufferSize = this.ctx.sampleRate * 0.5;
            this.noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
            const data = this.noiseBuffer.getChannelData(0);
            for (let i = 0; i < bufferSize; i++) {
                data[i] = Math.random() * 2 - 1;
            }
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
            this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.22, this.ctx.currentTime, 0.04);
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
        const barStep = step % 16;

        // 1. Electric Bass
        const bassFreq = this.bassNotes[step];
        if (bassFreq > 0) {
            this.playElectricBass(bassFreq, time, this.stepDuration * 2.4);
        }

        // 2. Warm Rock Power Chord Strum on downbeat of each bar
        if (this.chords[step]) {
            this.playRockChord(this.chords[step], time, this.stepDuration * 12, 0.14);
        } else if (barStep === 8) {
            // Subtle re-strum on beat 3
            const chordStart = step - 8;
            if (this.chords[chordStart]) {
                this.playRockChord(this.chords[chordStart], time, this.stepDuration * 7, 0.08);
            }
        }

        // 3. Clean Guitar Picking
        const guitarFreq = this.guitarNotes[step];
        if (guitarFreq > 0) {
            this.playCleanGuitar(guitarFreq, time, this.stepDuration * 3.5);
        }

        // 4. Calm Rock Drum Groove (Kick on 1, 3, & of 3; Snare on 2 & 4; 8th hi-hats)
        if (barStep === 0 || barStep === 8 || barStep === 10) {
            this.playKick(time, barStep === 10 ? 0.28 : 0.42);
        }
        if (barStep === 4 || barStep === 12) {
            this.playSnare(time);
        }
        if (barStep % 2 === 0) {
            this.playHiHat(time, barStep % 4 === 0 ? 0.045 : 0.025);
        }
    }

    playElectricBass(freq, time, duration) {
        const osc1 = this.ctx.createOscillator();
        const osc2 = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();

        // Warm fundamental + muted pluck harmonic
        osc1.type = 'triangle';
        osc1.frequency.setValueAtTime(freq, time);

        osc2.type = 'sawtooth';
        osc2.frequency.setValueAtTime(freq, time);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(480, time);
        filter.frequency.exponentialRampToValueAtTime(190, time + duration);

        gain.gain.setValueAtTime(0.001, time);
        gain.gain.linearRampToValueAtTime(0.4, time + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

        osc1.connect(filter);
        osc2.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);

        osc1.start(time);
        osc2.start(time);
        osc1.stop(time + duration + 0.02);
        osc2.stop(time + duration + 0.02);
    }

    playRockChord(freqs, time, duration, volume) {
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1150, time);
        filter.frequency.exponentialRampToValueAtTime(520, time + duration);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.001, time);
        gain.gain.linearRampToValueAtTime(volume, time + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

        filter.connect(gain);
        gain.connect(this.masterGain);
        gain.connect(this.delayNode);

        // Slight strum stagger (12ms between strings) for realistic guitar feel
        freqs.forEach((freq, idx) => {
            const osc = this.ctx.createOscillator();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(freq, time + idx * 0.012);
            osc.connect(filter);
            osc.start(time + idx * 0.012);
            osc.stop(time + duration + 0.03);
        });
    }

    playCleanGuitar(freq, time, duration) {
        const osc = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, time);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1400, time);
        filter.frequency.exponentialRampToValueAtTime(650, time + duration);

        gain.gain.setValueAtTime(0.001, time);
        gain.gain.linearRampToValueAtTime(0.18, time + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);
        gain.connect(this.delayNode);

        osc.start(time);
        osc.stop(time + duration + 0.02);
    }

    playKick(time, volume) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(105, time);
        osc.frequency.exponentialRampToValueAtTime(45, time + 0.12);

        gain.gain.setValueAtTime(volume, time);
        gain.gain.exponentialRampToValueAtTime(0.001, time + 0.16);

        osc.connect(gain);
        gain.connect(this.masterGain);

        osc.start(time);
        osc.stop(time + 0.17);
    }

    playSnare(time) {
        // Warm noise brush
        const noise = this.ctx.createBufferSource();
        noise.buffer = this.noiseBuffer;

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1400, time);
        filter.Q.value = 0.8;

        const noiseGain = this.ctx.createGain();
        noiseGain.gain.setValueAtTime(0.16, time);
        noiseGain.gain.exponentialRampToValueAtTime(0.001, time + 0.14);

        noise.connect(filter);
        filter.connect(noiseGain);
        noiseGain.connect(this.masterGain);

        noise.start(time);
        noise.stop(time + 0.15);

        // Soft snare drum body
        const osc = this.ctx.createOscillator();
        const oscGain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(170, time);
        osc.frequency.exponentialRampToValueAtTime(95, time + 0.08);

        oscGain.gain.setValueAtTime(0.12, time);
        oscGain.gain.exponentialRampToValueAtTime(0.001, time + 0.09);

        osc.connect(oscGain);
        oscGain.connect(this.masterGain);

        osc.start(time);
        osc.stop(time + 0.1);
    }

    playHiHat(time, volume) {
        const noise = this.ctx.createBufferSource();
        noise.buffer = this.noiseBuffer;

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'highpass';
        filter.frequency.setValueAtTime(6500, time);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(volume, time);
        gain.gain.exponentialRampToValueAtTime(0.001, time + 0.045);

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);

        noise.start(time);
        noise.stop(time + 0.05);
    }
}
