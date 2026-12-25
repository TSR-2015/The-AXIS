/**
 * =========================================================
 * THE AXIS // UNIFIED INPUT ABSTRACTION & DEVICE DETECTION
 * Supports:
 * - Desktop Keyboards (W/A/D, Arrows, Space, Shift, P, S, C, Enter, Esc)
 * - Mobile Touchscreens (Integrated Virtual Joystick & Tactile Action Buttons)
 * - Hardware Auto-Detection with Manual Override
 * =========================================================
 */

import { AudioInstance } from '../managers/AudioManager.js';

class InputManager {
  constructor() {
    this.controlMode = 'auto'; // 'auto' | 'keyboard' | 'touch'
    this.detectedHardware = 'pc'; // 'pc' | 'mobile'
    this.activeMode = 'keyboard'; // 'keyboard' | 'touch'

    // Shared Normalized Movement Vector
    this.moveState = {
      forward: false,
      backward: false,
      left: false,
      right: false,
      boost: false,
      brake: false,
      x: 0,
      y: 0
    };

    // Listeners registered by missions
    this.moveListeners = new Set();
    this.actionListeners = new Set();

    // Joystick internal state
    this.joystickActive = false;
    this.joystickPointerId = null;
    this.joystickOrigin = { x: 0, y: 0 };
    this.joystickMaxRadius = 45; // pixels
    this.joystickKnobEl = null;
    this.joystickBaseEl = null;
    this.touchControlsEl = null;

    this.initialized = false;
  }

  init() {
    if (this.initialized) return;
    this.initialized = true;

    this.detectHardware();
    this.setupKeyboardListeners();
    this.setupTouchControls();

    // Listen for orientation or capability changes
    window.addEventListener('resize', () => {
      if (this.controlMode === 'auto') {
        this.detectHardware();
      }
      this.checkOrientationState();
    });

    window.addEventListener('orientationchange', () => {
      setTimeout(() => {
        if (this.controlMode === 'auto') {
          this.detectHardware();
        }
        this.checkOrientationState();
      }, 100);
    });
  }

  /**
   * Robust multi-signal hardware detection
   */
  detectHardware() {
    const hasCoarsePointer = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const hasFinePointer = window.matchMedia && window.matchMedia('(pointer: fine)').matches;
    const hasTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
    const isSmallScreen = window.innerWidth <= 840;

    // A device is mobile touch if coarse pointer or touch on mobile viewport
    if ((hasCoarsePointer && !hasFinePointer) || (hasTouch && isSmallScreen)) {
      this.detectedHardware = 'mobile';
    } else {
      this.detectedHardware = 'pc';
    }

    if (this.controlMode === 'auto') {
      this.activeMode = (this.detectedHardware === 'mobile') ? 'touch' : 'keyboard';
    }

    this.updateDetectionUI();
    return this.detectedHardware;
  }

  setControlMode(mode) {
    if (mode === 'auto') {
      this.controlMode = 'auto';
      this.detectHardware();
    } else {
      this.controlMode = mode;
      this.activeMode = mode;
    }
    this.updateDetectionUI();
  }

  updateDetectionUI() {
    const labelEl = document.getElementById('detect-hardware-val');
    const descEl = document.getElementById('feat-input-desc');
    const toggleBtn = document.getElementById('btn-toggle-device-override');

    const isTouch = (this.activeMode === 'touch');

    if (labelEl) {
      labelEl.textContent = isTouch ? 'MOBILE TOUCHSCREEN' : 'PC (KEYBOARD & MOUSE)';
      labelEl.style.color = isTouch ? '#f59e0b' : '#38bdf8';
    }
    if (descEl) {
      descEl.textContent = isTouch
        ? 'INPUT: VIRTUAL JOYSTICK + TOUCH ACTION BUTTONS'
        : 'INPUT: W/A/D / ARROWS + SHIFT / SPACE';
    }
    if (toggleBtn) {
      toggleBtn.textContent = isTouch ? 'SWITCH TO KEYBOARD MODE' : 'SWITCH TO TOUCH CONTROLS';
    }
  }

  setupKeyboardListeners() {
    window.addEventListener('keydown', (e) => {
      // Don't intercept typing in inputs
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;

      const code = e.code;
      let moveChanged = false;

      if (code === 'KeyW' || code === 'ArrowUp') {
        if (!this.moveState.forward) moveChanged = true;
        this.moveState.forward = true;
      }
      if (code === 'ArrowDown') {
        if (!this.moveState.backward) moveChanged = true;
        this.moveState.backward = true;
      }
      if (code === 'KeyA' || code === 'ArrowLeft') {
        if (!this.moveState.left) moveChanged = true;
        this.moveState.left = true;
      }
      if (code === 'KeyD' || code === 'ArrowRight') {
        if (!this.moveState.right) moveChanged = true;
        this.moveState.right = true;
      }
      if (code === 'ShiftLeft' || code === 'ShiftRight') {
        if (!this.moveState.boost) {
          AudioInstance.playBoostSound();
          moveChanged = true;
        }
        this.moveState.boost = true;
      }
      if (code === 'Space') {
        if (!this.moveState.brake) {
          AudioInstance.playBrakeSound();
          moveChanged = true;
        }
        this.moveState.brake = true;
      }

      if (moveChanged) {
        this.computeNormalizedVector();
        this.broadcastMove();
      }

      if (e.repeat) return;
      // Discrete Action Triggers
      if (code === 'KeyP') this.broadcastAction('photo_mode');
      if (code === 'KeyS') this.broadcastAction('sample_mode');
      if (code === 'KeyC') this.broadcastAction('capture_or_collect');
      if (code === 'Enter') this.broadcastAction('capture_or_collect');
      if (code === 'Escape') this.broadcastAction('toggle_pause');
      if (code === 'KeyM') this.broadcastAction('toggle_data_modal');
    });

    window.addEventListener('keyup', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;

      const code = e.code;
      let moveChanged = false;

      if (code === 'KeyW' || code === 'ArrowUp') {
        this.moveState.forward = false;
        moveChanged = true;
      }
      if (code === 'ArrowDown') {
        this.moveState.backward = false;
        moveChanged = true;
      }
      if (code === 'KeyA' || code === 'ArrowLeft') {
        this.moveState.left = false;
        moveChanged = true;
      }
      if (code === 'KeyD' || code === 'ArrowRight') {
        this.moveState.right = false;
        moveChanged = true;
      }
      if (code === 'ShiftLeft' || code === 'ShiftRight') {
        this.moveState.boost = false;
        moveChanged = true;
      }
      if (code === 'Space') {
        this.moveState.brake = false;
        moveChanged = true;
      }

      if (moveChanged) {
        this.computeNormalizedVector();
        this.broadcastMove();
      }
    });
  }

  computeNormalizedVector() {
    let vx = 0;
    let vy = 0;
    if (this.moveState.forward) vy -= 1;
    if (this.moveState.backward) vy += 1;
    if (this.moveState.left) vx -= 1;
    if (this.moveState.right) vx += 1;

    const len = Math.hypot(vx, vy);
    if (len > 0) {
      this.moveState.x = vx / len;
      this.moveState.y = vy / len;
    } else {
      this.moveState.x = 0;
      this.moveState.y = 0;
    }
  }

  setupTouchControls() {
    this.touchControlsEl = document.getElementById('mobile-touch-controls');
    this.joystickBaseEl = document.getElementById('virtual-joystick-base');
    this.joystickKnobEl = document.getElementById('virtual-joystick-knob');

    if (!this.joystickBaseEl || !this.joystickKnobEl) return;

    // Pointer Events on Joystick
    this.joystickBaseEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();

      this.joystickActive = true;
      this.joystickPointerId = e.pointerId;
      this.joystickBaseEl.setPointerCapture(e.pointerId);

      const rect = this.joystickBaseEl.getBoundingClientRect();
      this.joystickMaxRadius = Math.max(12, (rect.width - this.joystickKnobEl.getBoundingClientRect().width) / 2);
      this.joystickOrigin = {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2
      };

      this.updateJoystickPosition(e.clientX, e.clientY);
    });

    this.joystickBaseEl.addEventListener('pointermove', (e) => {
      if (!this.joystickActive || e.pointerId !== this.joystickPointerId) return;
      e.preventDefault();
      e.stopPropagation();
      this.updateJoystickPosition(e.clientX, e.clientY);
    });

    const endJoystick = (e) => {
      if (!this.joystickActive || (e && e.pointerId !== this.joystickPointerId)) return;
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      this.joystickActive = false;
      this.joystickPointerId = null;

      // Reset knob visually
      if (this.joystickKnobEl) {
        this.joystickKnobEl.style.transform = 'translate(-50%, -50%)';
      }

      // Reset movement state
      this.moveState.forward = false;
      this.moveState.backward = false;
      this.moveState.left = false;
      this.moveState.right = false;
      this.moveState.x = 0;
      this.moveState.y = 0;

      this.broadcastMove();
    };

    this.joystickBaseEl.addEventListener('pointerup', endJoystick);
    this.joystickBaseEl.addEventListener('pointercancel', endJoystick);
    this.joystickBaseEl.addEventListener('lostpointercapture', endJoystick);
    this.releaseLocalInput = () => {
      endJoystick();
      Object.assign(this.moveState, {
        x: 0, y: 0, forward: false, backward: false,
        left: false, right: false, boost: false, brake: false
      });
      this.broadcastMove();
    };
    window.addEventListener('blur', this.releaseLocalInput);
    window.addEventListener('orientationchange', this.releaseLocalInput);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.releaseLocalInput();
    });

    // Bind Tactile Touch Action Buttons
    this.bindTouchButton('btn-touch-boost', (pressed) => {
      this.moveState.boost = pressed;
      if (pressed) AudioInstance.playBoostSound();
      this.broadcastMove();
    });

    this.bindTouchButton('btn-touch-brake', (pressed) => {
      this.moveState.brake = pressed;
      if (pressed) AudioInstance.playBrakeSound();
      this.broadcastMove();
    });

    const bindTap = (btnId, actionName) => {
      const btn = document.getElementById(btnId);
      if (!btn) return;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        try {
          if (navigator.vibrate) navigator.vibrate(25);
        } catch (_) {}
        btn.classList.add('pressed');
        AudioInstance.playSelectSound();
        this.broadcastAction(actionName);
      });

      const release = (e) => {
        btn.classList.remove('pressed');
      };
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', release);
    };

    // Button A: Red Photo Capture
    bindTap('btn-touch-action-a', 'photo_mode');
    bindTap('btn-touch-photo', 'photo_mode');

    // Button B: Blue Mineral Sample
    bindTap('btn-touch-action-b', 'sample_mode');
    bindTap('btn-touch-sample', 'sample_mode');

    // Button C: Green Action / Confirm / Collect
    bindTap('btn-touch-action-c', 'capture_or_collect');
  }

  updateJoystickPosition(clientX, clientY) {
    const dx = clientX - this.joystickOrigin.x;
    const dy = clientY - this.joystickOrigin.y;
    const dist = Math.hypot(dx, dy);

    const clampedDist = Math.min(dist, this.joystickMaxRadius);
    const angle = Math.atan2(dy, dx);

    const knobX = Math.cos(angle) * clampedDist;
    const knobY = Math.sin(angle) * clampedDist;

    if (this.joystickKnobEl) {
      this.joystickKnobEl.style.transform = `translate(calc(-50% + ${knobX}px), calc(-50% + ${knobY}px))`;
    }

    // Normalized vector [-1, 1]
    const normX = clampedDist > 8 ? knobX / this.joystickMaxRadius : 0;
    const normY = clampedDist > 8 ? knobY / this.joystickMaxRadius : 0;

    this.moveState.x = normX;
    this.moveState.y = normY;

    // Discretize for rovers expecting directional keys
    this.moveState.forward = (normY < -0.25);
    this.moveState.backward = (normY > 0.25);
    this.moveState.left = (normX < -0.25);
    this.moveState.right = (normX > 0.25);

    this.broadcastMove();
  }

  bindTouchButton(btnId, callback) {
    const btn = document.getElementById(btnId);
    if (!btn) return;

    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        if (navigator.vibrate) navigator.vibrate(20);
      } catch (_) {}
      btn.classList.add('pressed');
      callback(true);
    });

    const release = (e) => {
      e.preventDefault();
      e.stopPropagation();
      btn.classList.remove('pressed');
      callback(false);
    };

    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('pointerleave', release);
  }

  showTouchControls() {
    if (!this.touchControlsEl) {
      this.touchControlsEl = document.getElementById('mobile-touch-controls');
    }
    if (this.touchControlsEl) {
      this.touchControlsEl.classList.remove('hidden');
      this.touchControlsEl.setAttribute('aria-hidden', 'false');
    }
  }

  hideTouchControls() {
    if (this.joystickActive) this.releaseLocalInput?.();
    if (!this.touchControlsEl) {
      this.touchControlsEl = document.getElementById('mobile-touch-controls');
    }
    if (this.touchControlsEl) {
      this.touchControlsEl.classList.add('hidden');
      this.touchControlsEl.setAttribute('aria-hidden', 'true');
    }
  }

  /**
   * Evaluates if on-screen controls should be rendered based on active mission and hardware.
   * Section 3 Requirement: Mars Rover is the ONLY mission that has the dedicated joystick and A/B/C buttons.
   * On "PC as Screen", mobile joystick and buttons are NEVER shown on the PC gameplay screen.
   */
  syncTouchControlsVisibility(currentState) {
    const isMarsRover = (currentState === 'MARS_ROVER');
    const isPcScreenMultiplayer = (window.__screenSelectionMode === 'pc_screen');
    const shouldUseTouch = (this.activeMode === 'touch');

    if (isMarsRover && shouldUseTouch && !isPcScreenMultiplayer) {
      this.showTouchControls();
    } else {
      this.hideTouchControls();
    }

    this.checkOrientationState(currentState);
  }

  /**
   * Evaluates device orientation for active gameplay screens:
   * Browsing screens (landing, profile, settings, lobby, missions list) allow portrait.
   * Active 3D gameplay screens request landscape or show the "ROTATE YOUR DEVICE" overlay on mobile portrait.
   */
  checkOrientationState(currentState = null) {
    if (currentState) {
      this.lastKnownState = currentState;
    }
    const state = this.lastKnownState || 'LANDING';

    const isGameplay = ['MARS_ROVER', 'EARTH_TO_MOON', 'TELESCOPE', 'PLANETARY_DEFENSE', 'MISSION6', 'ORBIT'].includes(state);
    const isPortrait = (window.innerHeight > window.innerWidth);
    const isMobileDevice = (this.detectedHardware === 'mobile' || ('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || window.innerWidth <= 840);

    const blocker = document.getElementById('orientation-blocker');
    if (!blocker) return;

    if (isGameplay && state !== 'MARS_ROVER' && isMobileDevice && isPortrait) {
      blocker.classList.remove('hidden');
      blocker.setAttribute('aria-hidden', 'false');

      // Request landscape if supported
      try {
        if (screen.orientation && screen.orientation.lock) {
          screen.orientation.lock('landscape').catch(() => {});
        }
      } catch (_) {}
    } else {
      blocker.classList.add('hidden');
      blocker.setAttribute('aria-hidden', 'true');
    }
  }

  onMove(callback) {
    this.moveListeners.add(callback);
    return () => this.moveListeners.delete(callback);
  }

  onAction(callback) {
    this.actionListeners.add(callback);
    return () => this.actionListeners.delete(callback);
  }

  broadcastMove() {
    for (const cb of this.moveListeners) {
      cb({ ...this.moveState });
    }
  }

  broadcastAction(actionName) {
    for (const cb of this.actionListeners) {
      cb(actionName);
    }
  }
}

export const InputManagerInstance = new InputManager();
