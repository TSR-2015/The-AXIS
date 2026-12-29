/**
 * IN THE OUTER // PLAYER PROFILE & PERSISTENT HISTORY MANAGER
 * Manages stable user ID, 10 space avatars, onboarding flow,
 * profile settings modal, and event-based history tracking.
 */

export class ProfileManager {
  constructor() {
    this.userId = null;
    this.profile = null;
    this.avatars = [];
    this.isNewUser = false;
    this.onProfileChange = null;
    this.pendingOnboardingCallback = null;

    this.defaultInterests = [
      { id: 'spacecraft', label: 'SPACECRAFT' },
      { id: 'planets', label: 'PLANETS' },
      { id: 'moon', label: 'MOON' },
      { id: 'mars', label: 'MARS' },
      { id: 'sun', label: 'SUN' },
      { id: 'rovers', label: 'ROVERS' },
      { id: 'asteroids', label: 'ASTEROIDS' },
      { id: 'telescopes', label: 'TELESCOPES' },
      { id: 'space-science', label: 'SPACE SCIENCE' },
      { id: 'mission-control', label: 'MISSION CONTROL' }
    ];

    this.selectedOnboardingAvatar = 'astronaut_01';
    this.selectedOnboardingInterests = new Set(['mars', 'rovers', 'spacecraft']);
    this.selectedSettingsAvatar = 'astronaut_01';
    this.selectedSettingsInterests = new Set();
  }

  async init() {
    // 1. Stable User ID resolution
    let uid = localStorage.getItem('ito_user_id');
    if (!uid) {
      uid = `usr_${Date.now().toString(16).slice(-4)}${Math.random().toString(16).slice(2, 6)}`;
      localStorage.setItem('ito_user_id', uid);
    }
    this.userId = uid;

    // 2. Load Avatars Catalog
    const catalog = this.loadAvatarsCatalog();

    // 3. Check existing profile in localStorage
    const cached = localStorage.getItem('ito_user_profile');
    if (cached) {
      try {
        this.profile = JSON.parse(cached);
        this.isNewUser = false;
      } catch (e) {
        this.profile = null;
        this.isNewUser = true;
      }
    } else {
      this.isNewUser = true;
    }

    await catalog;
    this.onProfileChange?.(this.getProfile());
    const initial = this.profile;
    // 4. Background sync with backend API
    try {
      const res = await fetch(`/api/profile/${this.userId}`);
      if (res.ok) {
        const data = await res.json();
        if (data?.user?.profile && this.profile === initial && !cached) {
          this.profile = data.user.profile;
          this.onProfileChange?.(this.getProfile());
          this.isNewUser = false;
          localStorage.setItem('ito_user_profile', JSON.stringify(this.profile));
        }
      }
    } catch (err) {
      console.warn('[ProfileManager] Backend offline or unreachable, using local storage.');
    }

    // 5. Setup DOM Listeners for Modals
    this.setupModalListeners();
  }

  async loadAvatarsCatalog() {
    try {
      const res = await fetch('/avatars.json');
      if (res.ok) {
        this.avatars = await res.json();
      } else {
        this.fallbackAvatars();
      }
    } catch (e) {
      this.fallbackAvatars();
    }
  }

  fallbackAvatars() {
    this.avatars = [
      { id: 'astronaut_01', name: 'Astronaut', role: 'EVA Specialist', image: '/avatars/astronaut_01.png' },
      { id: 'commander_02', name: 'Mission Commander', role: 'Flight Lead', image: '/avatars/commander_02.png' },
      { id: 'scientist_03', name: 'Space Scientist', role: 'Astrophysicist', image: '/avatars/scientist_03.png' },
      { id: 'rover_operator_04', name: 'Rover Operator', role: 'Surface Pilot', image: '/avatars/rover_operator_04.png' },
      { id: 'satellite_engineer_05', name: 'Satellite Engineer', role: 'Orbital Systems', image: '/avatars/satellite_engineer_05.png' },
      { id: 'planetary_explorer_06', name: 'Planetary Explorer', role: 'Surface Geologist', image: '/avatars/planetary_explorer_06.png' },
      { id: 'mission_control_07', name: 'Mission Control', role: 'CapCom Operator', image: '/avatars/mission_control_07.png' },
      { id: 'space_explorer_08', name: 'Space Suit Explorer', role: 'Deep Space Pioneer', image: '/avatars/space_explorer_08.png' },
      { id: 'observatory_09', name: 'Observatory Specialist', role: 'Deep Sky Observer', image: '/avatars/observatory_09.png' },
      { id: 'robotic_explorer_10', name: 'Robotic Explorer', role: 'Autonomous Drone AI', image: '/avatars/robotic_explorer_10.png' }
    ];
  }

  hasProfile() {
    return !this.isNewUser && !!this.profile && !!this.profile.name;
  }

  getProfile() {
    if (!this.profile) {
      return {
        id: this.userId,
        name: 'EXPLORER',
        avatarId: 'astronaut_01',
        avatarUrl: '/avatars/astronaut_01.png',
        interests: ['mars', 'rovers']
      };
    }
    return {
      id: this.userId,
      name: this.profile.name || 'EXPLORER',
      avatarId: this.profile.avatarId || 'astronaut_01',
      avatarUrl: this.avatars.find(a => a.id === this.profile.avatarId)?.image || `/avatars/${this.profile.avatarId || 'astronaut_01'}.png`,
      interests: this.profile.interests || ['mars', 'rovers']
    };
  }

  requireProfile(onComplete) {
    // The PC screen is the main console / big screen; onboarding is handled on the mobile controller.
    if (typeof onComplete === 'function') onComplete();
  }

  openOnboardingModal() {
    const modal = document.getElementById('profile-onboarding-modal');
    if (!modal) return;

    this.renderOnboardingAvatars();
    this.renderOnboardingInterests();

    const nameInput = document.getElementById('input-onboarding-name');
    if (nameInput) {
      nameInput.value = this.profile?.name || '';
      setTimeout(() => nameInput.focus(), 150);
    }

    this.updateOnboardingPreview();
    modal.classList.add('active');
    modal.setAttribute('aria-hidden', 'false');
  }

  closeOnboardingModal() {
    const modal = document.getElementById('profile-onboarding-modal');
    if (modal) {
      modal.classList.remove('active');
      modal.setAttribute('aria-hidden', 'true');
    }
  }

  renderOnboardingAvatars() {
    const grid = document.getElementById('onboarding-avatars-grid');
    if (!grid) return;
    grid.innerHTML = '';

    this.avatars.forEach(av => {
      const card = document.createElement('div');
      const isSelected = av.id === this.selectedOnboardingAvatar;
      card.className = `onboarding-avatar-thumb ${isSelected ? 'selected' : ''}`;
      card.dataset.id = av.id;

      card.innerHTML = `
        <img src="${av.image}" alt="${av.name}" />
        <span class="avatar-tag font-mono">${av.name}</span>
      `;

      card.addEventListener('click', () => {
        this.selectedOnboardingAvatar = av.id;
        document.querySelectorAll('.onboarding-avatar-thumb').forEach(c => c.classList.remove('selected'));
        card.classList.add('selected');
        this.updateOnboardingPreview();
      });

      grid.appendChild(card);
    });
  }

  renderOnboardingInterests() {
    const grid = document.getElementById('onboarding-interests-grid');
    if (!grid) return;
    grid.innerHTML = '';

    this.defaultInterests.forEach(item => {
      const chip = document.createElement('button');
      const isSelected = this.selectedOnboardingInterests.has(item.id);
      chip.type = 'button';
      chip.className = `interest-chip ${isSelected ? 'selected' : ''}`;
      chip.textContent = item.label;

      chip.addEventListener('click', () => {
        if (this.selectedOnboardingInterests.has(item.id)) {
          this.selectedOnboardingInterests.delete(item.id);
          chip.classList.remove('selected');
        } else {
          this.selectedOnboardingInterests.add(item.id);
          chip.classList.add('selected');
        }
      });

      grid.appendChild(chip);
    });
  }

  updateOnboardingPreview() {
    const av = this.avatars.find(a => a.id === this.selectedOnboardingAvatar) || this.avatars[0];
    const previewImg = document.getElementById('onboarding-preview-img');
    const previewRole = document.getElementById('onboarding-preview-role');
    const previewName = document.getElementById('onboarding-preview-name');
    const nameInput = document.getElementById('input-onboarding-name');

    if (previewImg && av) previewImg.src = av.image;
    if (previewRole && av) previewRole.textContent = av.role ? av.role.toUpperCase() : 'CREW MEMBER';
    if (previewName) {
      const val = (nameInput && nameInput.value.trim()) || 'EXPLORER';
      previewName.textContent = val.toUpperCase();
    }
  }

  async saveOnboardingProfile() {
    const nameInput = document.getElementById('input-onboarding-name');
    let name = (nameInput && nameInput.value.trim()) || '';
    if (!name) {
      name = 'PILOT ' + Math.floor(100 + Math.random() * 900);
    }
    name = name.toUpperCase().slice(0, 18);

    const avatarId = this.selectedOnboardingAvatar || 'astronaut_01';
    const interests = Array.from(this.selectedOnboardingInterests);

    await this.applyProfileUpdate({
      name,
      avatarId,
      interests
    });

    this.closeOnboardingModal();

    if (typeof this.pendingOnboardingCallback === 'function') {
      const cb = this.pendingOnboardingCallback;
      this.pendingOnboardingCallback = null;
      cb();
    }
  }

  // -------------------------------------------------------------
  // PC GAME SETTINGS MODAL DELEGATION
  // -------------------------------------------------------------
  openSettingsModal() {
    const pcModal = document.getElementById('pc-game-settings-modal');
    if (pcModal) {
      pcModal.classList.remove('hidden');
      pcModal.classList.add('active');
      pcModal.setAttribute('aria-hidden', 'false');
    }
  }

  closeSettingsModal() {
    const pcModal = document.getElementById('pc-game-settings-modal');
    if (pcModal) {
      pcModal.classList.remove('active');
      pcModal.classList.add('hidden');
      pcModal.setAttribute('aria-hidden', 'true');
    }
  }

  renderSettingsAvatars() {
    const grid = document.getElementById('settings-avatars-grid');
    if (!grid) return;
    grid.innerHTML = '';

    this.avatars.forEach(av => {
      const card = document.createElement('div');
      const isSelected = av.id === this.selectedSettingsAvatar;
      card.className = `settings-avatar-thumb ${isSelected ? 'selected' : ''}`;
      card.dataset.id = av.id;

      card.innerHTML = `<img src="${av.image}" alt="${av.name}" title="${av.name}" />`;

      card.addEventListener('click', () => {
        this.selectedSettingsAvatar = av.id;
        document.querySelectorAll('.settings-avatar-thumb').forEach(c => c.classList.remove('selected'));
        card.classList.add('selected');
        this.updateSettingsPreview();
      });

      grid.appendChild(card);
    });
  }

  renderSettingsInterests() {
    const grid = document.getElementById('settings-interests-grid');
    if (!grid) return;
    grid.innerHTML = '';

    this.defaultInterests.forEach(item => {
      const chip = document.createElement('button');
      const isSelected = this.selectedSettingsInterests.has(item.id);
      chip.type = 'button';
      chip.className = `interest-chip ${isSelected ? 'selected' : ''}`;
      chip.textContent = item.label;

      chip.addEventListener('click', () => {
        if (this.selectedSettingsInterests.has(item.id)) {
          this.selectedSettingsInterests.delete(item.id);
          chip.classList.remove('selected');
        } else {
          this.selectedSettingsInterests.add(item.id);
          chip.classList.add('selected');
        }
      });

      grid.appendChild(chip);
    });
  }

  updateSettingsPreview() {
    const av = this.avatars.find(a => a.id === this.selectedSettingsAvatar) || this.avatars[0];
    const previewImg = document.getElementById('settings-preview-img');
    const previewName = document.getElementById('settings-preview-name');
    const nameInput = document.getElementById('input-settings-name');

    if (previewImg && av) previewImg.src = av.image;
    if (previewName) {
      const val = (nameInput && nameInput.value.trim()) || this.profile?.name || 'EXPLORER';
      previewName.textContent = val.toUpperCase();
    }
  }

  async saveSettingsProfile() {
    const nameInput = document.getElementById('input-settings-name');
    let name = (nameInput && nameInput.value.trim()) || (this.profile && this.profile.name) || 'PILOT';
    name = name.toUpperCase().slice(0, 18);

    const avatarId = this.selectedSettingsAvatar || 'astronaut_01';
    const interests = Array.from(this.selectedSettingsInterests);

    await this.applyProfileUpdate({
      name,
      avatarId,
      interests
    });

    this.closeSettingsModal();
  }

  // -------------------------------------------------------------
  // APPLY & PERSIST PROFILE
  // -------------------------------------------------------------
  async applyProfileUpdate({ name, avatarId, interests }) {
    const current = this.getProfile();
    name = name?.trim() || current.name;
    avatarId ??= current.avatarId;
    interests ??= current.interests;
    this.isNewUser = false;
    this.profile = {
      name,
      avatarId,
      avatarUrl: `/avatars/${avatarId}.png`,
      interests
    };

    localStorage.setItem('ito_user_profile', JSON.stringify(this.profile));

    this.onProfileChange?.(this.getProfile());

    // Save to server
    try {
      await fetch('/api/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: this.userId,
          name,
          avatarId,
          interests
        })
      });
    } catch (e) {
      console.warn('[ProfileManager] Failed to post profile to backend, cached locally:', e);
    }

  }

  async recordMissionComplete(missionId, title, score) {
    if(!this.userId)return;
    try {
      await fetch('/api/profile/mission-complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: this.userId,
          missionId,
          title,
          score
        })
      });
    } catch (e) {
      console.warn('[ProfileManager] Could not record single player history to backend:', e);
    }
  }

  setupModalListeners() {
    // Live name preview update on input typing
    const onbName = document.getElementById('input-onboarding-name');
    if (onbName) {
      onbName.addEventListener('input', () => this.updateOnboardingPreview());
    }

    const setName = document.getElementById('input-settings-name');
    if (setName) {
      setName.addEventListener('input', () => this.updateSettingsPreview());
    }

    // Onboarding Save
    const onbSave = document.getElementById('btn-onboarding-save');
    if (onbSave) {
      onbSave.addEventListener('click', (e) => {
        e.preventDefault();
        this.saveOnboardingProfile();
      });
    }

    // Settings Save & Cancel
    const setSave = document.getElementById('btn-settings-save');
    if (setSave) {
      setSave.addEventListener('click', (e) => {
        e.preventDefault();
        this.saveSettingsProfile();
      });
    }

    const setCancel = document.getElementById('btn-settings-cancel');
    if (setCancel) {
      setCancel.addEventListener('click', (e) => {
        e.preventDefault();
        this.closeSettingsModal();
      });
    }

    const setClose = document.getElementById('btn-settings-close');
    if (setClose) {
      setClose.addEventListener('click', (e) => {
        e.preventDefault();
        this.closeSettingsModal();
      });
    }
  }
}

export const ProfileInstance = new ProfileManager();
