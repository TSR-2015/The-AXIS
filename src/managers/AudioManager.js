// Web Audio API Synthesizer for IN THE OUTER (High Fidelity Sound Engine)
class AudioManager {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.muted = globalThis.localStorage?.getItem('axisMuted') === 'true';
    this.noiseBuffer = null;
    this.sources=new Set();
    this.musicVolume=Number(globalThis.localStorage?.getItem('axisMusic')??30)/100;
  }

  source(method) {
    const node=this.ctx[method]();
    this.sources.add(node);
    node.addEventListener('ended',()=>{
      this.sources.delete(node);
      node.disconnect();
    },{once:true});
    return node;
  }

  stopEffects() {
    for(const source of this.sources) {
      try {source.stop()} catch {}
      source.disconnect();
    }
    this.sources.clear();
  }

  setTrack(track) {
    if(!this.music) {
      this.music=new Audio();
      this.music.loop=true;
      const sync=()=>this.syncMusic();
      document.addEventListener('visibilitychange',sync);
      window.addEventListener('pagehide',()=>{this.music.pause();this.stopEffects()});
      window.addEventListener('pageshow',sync);
      window.addEventListener('pointerdown',sync);
      window.addEventListener('keydown',sync);
    }
    if(track!==this.track) {
      this.music.pause();
      this.track=track;
      if(track) this.music.src='/audio/'+track+'.mp3';
    }
    this.syncMusic();
  }

  syncMusic() {
    if(!this.music)return;
    this.music.volume=Math.min(1,Math.max(0,(this.masterLevel??.85)*this.musicVolume));
    if(!this.track||this.muted||document.hidden||!this.music.volume) this.music.pause();
    else if(this.music.paused) this.music.play().catch(()=>{});
  }

  ensureContext() {
    if (typeof window === 'undefined' || document.hidden || this.muted) return false;
    if (!this.ctx) {
      this.init();
    } else if (!this.muted && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return !!this.ctx && typeof this.ctx.createGain === 'function';
  }

  init() {
    if (this.ctx) {
      if (!this.muted && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
      
      // Master Gain Node set to healthy 70% level
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.volume ?? .7, this.ctx.currentTime);
      this.masterGain.connect(this.ctx.destination);

      this.createNoiseBuffer();

      // Ensure AudioContext unlocks on any user gesture
      const unlock = () => {
        if (!this.muted && !document.hidden && this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
      };
      window.addEventListener('pointerdown', unlock);
      window.addEventListener('keydown', unlock);
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) this.ctx.suspend();
        else unlock();
      });
      if (this.muted) this.ctx.suspend();
    } catch (e) {
      console.warn("Web Audio API initialization error:", e);
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem('axisMuted', String(this.muted));
    this.syncMusic();
    if (this.ctx) {
      if (this.muted) {
        this.stopEffects();
        this.ctx.suspend();
      } else {
        this.ctx.resume();
        this.init();
      }
    }
    return this.muted;
  }

  setMasterVolume(val) {
    this.syncMusic();
    this.volume = Math.max(0, Math.min(1, Number(val)));
    if (this.masterGain && this.ctx) {
      const v = Math.max(0, Math.min(1, Number(val)));
      this.masterGain.gain.setValueAtTime(v, this.ctx.currentTime);
    }
  }

  createNoiseBuffer() {
    if (!this.ctx) return;
    const bufferSize = this.ctx.sampleRate * 2; // 2 seconds of noise
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  // --- UI SOUND EFFECTS ---

  playClick() {
    if (!this.ensureContext()) return;
    const now = this.ctx.currentTime;
    
    const osc = this.source('createOscillator');
    const gain = this.ctx.createGain();
    
    osc.type = "sine";
    osc.frequency.setValueAtTime(900, now);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.08);
    
    gain.gain.setValueAtTime(0.35, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    
    osc.connect(gain);
    gain.connect(this.masterGain);
    
    osc.start(now);
    osc.stop(now + 0.1);
  }

  playHover() {
    if (!this.ensureContext()) return;
    const now = this.ctx.currentTime;
    
    const osc = this.source('createOscillator');
    const gain = this.ctx.createGain();
    
    osc.type = "sine";
    osc.frequency.setValueAtTime(1200, now);
    osc.frequency.exponentialRampToValueAtTime(1600, now + 0.04);
    
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    
    osc.connect(gain);
    gain.connect(this.masterGain);
    
    osc.start(now);
    osc.stop(now + 0.06);
  }

  playBeep() {
    if (!this.ensureContext()) return;
    const now = this.ctx.currentTime;
    
    const osc = this.source('createOscillator');
    const gain = this.ctx.createGain();
    
    osc.type = "triangle";
    osc.frequency.setValueAtTime(1050, now);
    
    gain.gain.setValueAtTime(0.3, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    
    osc.connect(gain);
    gain.connect(this.masterGain);
    
    osc.start(now);
    osc.stop(now + 0.13);
  }

  playSelectProbe() {
    if (!this.ensureContext()) return;
    const now = this.ctx.currentTime;
    
    const osc1 = this.source('createOscillator');
    const osc2 = this.source('createOscillator');
    const gain = this.ctx.createGain();

    osc1.type = "sine";
    osc2.type = "triangle";
    
    osc1.frequency.setValueAtTime(587.33, now); // D5
    osc1.frequency.setValueAtTime(880.00, now + 0.08); // A5
    osc2.frequency.setValueAtTime(1174.66, now + 0.08); // D6

    gain.gain.setValueAtTime(0.35, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(this.masterGain);

    osc1.start(now);
    osc2.start(now + 0.08);
    osc1.stop(now + 0.25);
    osc2.stop(now + 0.25);
  }

  playTransition() {
    if (!this.ensureContext()) return;
    const now = this.ctx.currentTime;

    const osc = this.source('createOscillator');
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(200, now);
    osc.frequency.exponentialRampToValueAtTime(800, now + 0.25);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(400, now);
    filter.frequency.exponentialRampToValueAtTime(2400, now + 0.25);

    gain.gain.setValueAtTime(0.25, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + 0.3);
  }

  // --- GAME / MISSION SOUND EFFECTS ---

  playAlarm() {
    if (!this.ensureContext()) return;
    const now = this.ctx.currentTime;
    
    const osc = this.source('createOscillator');
    const gain = this.ctx.createGain();
    
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(300, now);
    osc.frequency.linearRampToValueAtTime(600, now + 0.2);
    osc.frequency.linearRampToValueAtTime(300, now + 0.4);
    osc.frequency.linearRampToValueAtTime(600, now + 0.6);
    osc.frequency.linearRampToValueAtTime(300, now + 0.8);
    
    gain.gain.setValueAtTime(0.35, now);
    gain.gain.linearRampToValueAtTime(0.35, now + 0.8);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    
    osc.connect(gain);
    gain.connect(this.masterGain);
    
    osc.start(now);
    osc.stop(now + 1.0);
  }

  playScienceBeep() {
    if (!this.ensureContext()) return;
    const now = this.ctx.currentTime;
    
    const osc = this.source('createOscillator');
    const gain = this.ctx.createGain();
    
    osc.type = "sine";
    osc.frequency.setValueAtTime(523.25, now); // C5
    osc.frequency.setValueAtTime(659.25, now + 0.08); // E5
    osc.frequency.setValueAtTime(783.99, now + 0.16); // G5
    osc.frequency.setValueAtTime(1046.50, now + 0.24); // C6
    
    gain.gain.setValueAtTime(0.35, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    
    osc.connect(gain);
    gain.connect(this.masterGain);
    
    osc.start(now);
    osc.stop(now + 0.5);
  }

  playSuccessJingle() {
    if (!this.ensureContext()) return;
    const now = this.ctx.currentTime;
    
    const playNote = (freq, start, duration) => {
      const osc = this.source('createOscillator');
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now + start);
      gain.gain.setValueAtTime(0.38, now + start);
      gain.gain.exponentialRampToValueAtTime(0.001, now + start + duration);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + start);
      osc.stop(now + start + duration + 0.05);
    };
    
    // Bright C Major fanfare
    playNote(261.63, 0.0, 0.25); // C4
    playNote(329.63, 0.1, 0.25); // E4
    playNote(392.00, 0.2, 0.25); // G4
    playNote(493.88, 0.3, 0.25); // B4
    playNote(523.25, 0.4, 0.5);  // C5
    playNote(659.25, 0.55, 0.8); // E5
  }

  playLevelComplete() {
    this.playSuccessJingle();
  }

  playDiscoveryFanfare() {
    if (!this.ensureContext()) return;
    const now = this.ctx.currentTime;

    const playNote = (freq, start, duration) => {
      const osc = this.source('createOscillator');
      const gain = this.ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(freq, now + start);
      gain.gain.setValueAtTime(0.4, now + start);
      gain.gain.exponentialRampToValueAtTime(0.001, now + start + duration);
      
      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(1600, now + start);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);

      osc.start(now + start);
      osc.stop(now + start + duration + 0.05);
    };

    playNote(440.00, 0.0, 0.2); // A4
    playNote(554.37, 0.12, 0.2); // C#5
    playNote(659.25, 0.24, 0.2); // E5
    playNote(880.00, 0.36, 0.7); // A5
  }

  playExplosion() {
    if (!this.ensureContext() || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    
    const noiseSource = this.source('createBufferSource');
    noiseSource.buffer = this.noiseBuffer;
    
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.setValueAtTime(5, now);
    filter.frequency.setValueAtTime(500, now);
    filter.frequency.exponentialRampToValueAtTime(40, now + 1.6);
    
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.5, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.8);
    
    noiseSource.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    
    noiseSource.start(now);
    noiseSource.stop(now + 1.85);
  }

  playLaunchRumble() {
    if (!this.ensureContext() || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const noiseSource = this.source('createBufferSource');
    noiseSource.buffer = this.noiseBuffer;
    noiseSource.loop = true;
    
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(90, now);
    filter.frequency.linearRampToValueAtTime(220, now + 3);
    
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.linearRampToValueAtTime(0.45, now + 2); // Powerful rumble
    gain.gain.linearRampToValueAtTime(0.15, now + 4.5);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 5.5);
    
    noiseSource.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    
    noiseSource.start(now);
    noiseSource.stop(now + 5.6);
  }

  playThrusterPulse() {
    if (!this.ensureContext() || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const noiseSource = this.source('createBufferSource');
    noiseSource.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(140, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.35, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

    noiseSource.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    noiseSource.start(now);
    noiseSource.stop(now + 0.4);
  }

  playTouchdown() {
    if (!this.ensureContext()) return;
    const now = this.ctx.currentTime;

    // Metallic chime
    const osc = this.source('createOscillator');
    const gain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(523.25, now);
    osc.frequency.exponentialRampToValueAtTime(1046.5, now + 0.3);
    gain.gain.setValueAtTime(0.45, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.8);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.85);

    // Soft thump
    if (this.noiseBuffer) {
      const noise = this.source('createBufferSource');
      noise.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(120, now);
      const thudGain = this.ctx.createGain();
      thudGain.gain.setValueAtTime(0.4, now);
      thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
      noise.connect(filter);
      filter.connect(thudGain);
      thudGain.connect(this.masterGain);
      noise.start(now);
      noise.stop(now + 0.45);
    }
  }


  playRoverDrive() {
    if (!this.ensureContext()) return;
    const now = this.ctx.currentTime;
    
    const osc = this.source('createOscillator');
    const gain = this.ctx.createGain();
    
    osc.type = "triangle";
    osc.frequency.setValueAtTime(75, now);
    osc.frequency.linearRampToValueAtTime(140, now + 0.15);
    
    gain.gain.setValueAtTime(0.25, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    
    osc.connect(gain);
    gain.connect(this.masterGain);
    
    osc.start(now);
    osc.stop(now + 0.2);
  }

  playBoostSound() {
    if (!this.ensureContext()) return;
    const now = this.ctx.currentTime;

    const osc = this.source('createOscillator');
    const gain = this.ctx.createGain();

    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(480, now + 0.3);

    gain.gain.setValueAtTime(0.35, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

    osc.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + 0.38);
  }

  playBrakeSound() {
    if (!this.ensureContext()) return;
    const now = this.ctx.currentTime;

    const osc = this.source('createOscillator');
    const gain = this.ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.linearRampToValueAtTime(120, now + 0.2);

    gain.gain.setValueAtTime(0.3, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    osc.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + 0.25);
  }

  playWindGust() {
    if (!this.ensureContext() || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const noiseSource = this.source('createBufferSource');
    noiseSource.buffer = this.noiseBuffer;
    
    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(240, now);
    filter.frequency.linearRampToValueAtTime(750, now + 0.6);
    filter.frequency.linearRampToValueAtTime(200, now + 1.2);
    
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.02, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.5);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
    
    noiseSource.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    
    noiseSource.start(now);
    noiseSource.stop(now + 1.3);
  }

  playCameraShutter() {
    if (!this.ensureContext()) return;
    const now = this.ctx.currentTime;
    
    // Mechanical shutter click part 1
    const osc1 = this.source('createOscillator');
    const gain1 = this.ctx.createGain();
    osc1.type = "square";
    osc1.frequency.setValueAtTime(2200, now);
    osc1.frequency.exponentialRampToValueAtTime(350, now + 0.04);
    gain1.gain.setValueAtTime(0.45, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc1.connect(gain1);
    gain1.connect(this.masterGain);
    osc1.start(now);
    osc1.stop(now + 0.06);

    // Mechanical shutter click part 2
    const osc2 = this.source('createOscillator');
    const gain2 = this.ctx.createGain();
    osc2.type = "sine";
    osc2.frequency.setValueAtTime(2800, now + 0.08);
    osc2.frequency.exponentialRampToValueAtTime(500, now + 0.14);
    gain2.gain.setValueAtTime(0.4, now + 0.08);
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc2.connect(gain2);
    gain2.connect(this.masterGain);
    osc2.start(now + 0.08);
    osc2.stop(now + 0.16);
  }

  playViewfinderOpen() {
    if (!this.ensureContext()) return;
    const now = this.ctx.currentTime;

    const osc = this.source('createOscillator');
    const gain = this.ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(400, now);
    osc.frequency.exponentialRampToValueAtTime(1400, now + 0.18);

    gain.gain.setValueAtTime(0.35, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

    osc.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + 0.22);
  }

  playArmMotor() {
    if (!this.ensureContext()) return;
    const now = this.ctx.currentTime;
    
    const osc = this.source('createOscillator');
    const gain = this.ctx.createGain();
    
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(300, now);
    osc.frequency.linearRampToValueAtTime(420, now + 0.4);
    osc.frequency.linearRampToValueAtTime(240, now + 0.8);
    
    gain.gain.setValueAtTime(0.3, now);
    gain.gain.linearRampToValueAtTime(0.35, now + 0.4);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
    
    osc.connect(gain);
    gain.connect(this.masterGain);
    
    osc.start(now);
    osc.stop(now + 0.9);
  }

  playWaterPing() {
    if (!this.ensureContext()) return;
    const now = this.ctx.currentTime;
    
    const osc = this.source('createOscillator');
    const gain = this.ctx.createGain();
    
    osc.type = "sine";
    osc.frequency.setValueAtTime(1318.51, now); // E6
    osc.frequency.exponentialRampToValueAtTime(1760.00, now + 0.2); // A6
    
    gain.gain.setValueAtTime(0.4, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    
    osc.connect(gain);
    gain.connect(this.masterGain);
    
    osc.start(now);
    osc.stop(now + 0.65);
  }

  playQuizCorrect() {
    if (!this.ensureContext()) return;
    const now = this.ctx.currentTime;

    const playNote = (freq, start, duration) => {
      const osc = this.source('createOscillator');
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + start);
      gain.gain.setValueAtTime(0.45, now + start);
      gain.gain.exponentialRampToValueAtTime(0.001, now + start + duration);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + start);
      osc.stop(now + start + duration + 0.05);
    };

    playNote(523.25, 0.0, 0.2); // C5
    playNote(659.25, 0.1, 0.4); // E5
  }

  playQuizWrong() {
    if (!this.ensureContext()) return;
    const now = this.ctx.currentTime;

    const osc = this.source('createOscillator');
    const gain = this.ctx.createGain();

    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.setValueAtTime(140, now + 0.15);

    gain.gain.setValueAtTime(0.4, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

    osc.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + 0.48);
  }

  playHit() {
    if (!this.ensureContext()) return;
    const now = this.ctx.currentTime;

    const osc = this.source('createOscillator');
    const gain = this.ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(1320, now + 0.12);

    gain.gain.setValueAtTime(0.45, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

    osc.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + 0.22);
  }

  playMiss() {
    if (!this.ensureContext()) return;
    const now = this.ctx.currentTime;

    const osc = this.source('createOscillator');
    const gain = this.ctx.createGain();

    osc.type = "square";
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.15);

    gain.gain.setValueAtTime(0.35, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

    osc.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + 0.22);
  }

  playTickSound() {
    if (!this.ensureContext()) return;
    const now = this.ctx.currentTime;

    const osc = this.source('createOscillator');
    const gain = this.ctx.createGain();

    osc.type = "triangle";
    osc.frequency.setValueAtTime(1200, now);

    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);

    osc.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + 0.04);
  }



}

export const AudioInstance = new AudioManager();
export { AudioManager };
