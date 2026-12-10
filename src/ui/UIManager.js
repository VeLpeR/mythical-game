import { WEAPON_CATALOG } from '../entities/Player.js';
import { ASTRA_CATALOG } from '../combat/AstraSystem.js';

export class UIManager {
  constructor() {
    this.titleScreen = document.getElementById('title-screen');
    this.btnNewGame = document.getElementById('btn-new-game');
    this.btnContinue = document.getElementById('btn-continue-game');

    this.journalOverlay = document.getElementById('journal-overlay');
    this.invWeapons = document.getElementById('inv-weapons');
    this.invAstras = document.getElementById('inv-astras');
    this.journalQuests = document.getElementById('journal-quests');
    this.btnCloseJournal = document.getElementById('btn-close-journal');

    this.endingOverlay = document.getElementById('ending-overlay');
    this.endingTitle = document.getElementById('ending-title');
    this.endingText = document.getElementById('ending-text');
    this.endingStats = document.getElementById('ending-stats');
    this.btnContinueFree = document.getElementById('btn-continue-free');
    this.btnRestartEnding = document.getElementById('btn-restart-ending');

    this.pauseOverlay = document.getElementById('pause-overlay');
    this.btnPauseResume = document.getElementById('btn-pause-resume');
    this.btnPauseSave = document.getElementById('btn-pause-save');
    this.btnPauseFullscreen = document.getElementById('btn-pause-fullscreen');
    this.btnPauseExit = document.getElementById('btn-pause-exit');

    this.settingVolume = document.getElementById('setting-volume');
    this.settingSensitivity = document.getElementById('setting-sensitivity');
    this.settingSensitivityVal = document.getElementById('setting-sensitivity-val');
    this.settingBloom = document.getElementById('setting-bloom');
    this.settingGtao = document.getElementById('setting-gtao');
    this.settingOts = document.getElementById('setting-ots');
    this.settingShadows = document.getElementById('setting-shadows');
    this.settingDpr = document.getElementById('setting-dpr');
    this.settingSaveSlot = document.getElementById('setting-save-slot');
    this.btnSlotLoad = document.getElementById('btn-slot-load');
    this.btnSlotExport = document.getElementById('btn-slot-export');
    this.btnSlotImport = document.getElementById('btn-slot-import');

    this.isJournalOpen = false;
    this.isEndingOpen = false;
    this.isPauseOpen = false;
    this.onSettingsChanged = null;

    this.btnCloseJournal.addEventListener('click', () => this.closeJournal());
    this.btnContinueFree.addEventListener('click', () => this.closeEnding());
    this.btnPauseResume.addEventListener('click', () => this.closePause());
    this._initSettings();
  }

  _initSettings() {
    this.settings = { volume: 0.36, sensitivity: 1.0, bloom: true, gtao: false, ots: true, shadows: true, dpr: 1 };
    try {
      const saved = localStorage.getItem('astra_settings_v2');
      if (saved) Object.assign(this.settings, JSON.parse(saved));
    } catch {
      // Ignore storage failures
    }

    if (this.settingVolume) this.settingVolume.value = String(Math.round(this.settings.volume * 100));
    if (this.settingSensitivity) this.settingSensitivity.value = String(Math.round((this.settings.sensitivity || 1.0) * 100));
    if (this.settingSensitivityVal) this.settingSensitivityVal.textContent = `${Number(this.settings.sensitivity || 1.0).toFixed(1)}x`;
    if (this.settingBloom) this.settingBloom.checked = Boolean(this.settings.bloom);
    if (this.settingGtao) this.settingGtao.checked = Boolean(this.settings.gtao);
    if (this.settingOts) this.settingOts.checked = Boolean(this.settings.ots);
    if (this.settingShadows) this.settingShadows.checked = Boolean(this.settings.shadows);
    if (this.settingDpr) this.settingDpr.value = String(this.settings.dpr);

    const emit = () => {
      this.settings.volume = this.settingVolume ? Number(this.settingVolume.value) / 100 : 0.36;
      this.settings.sensitivity = this.settingSensitivity ? Number(this.settingSensitivity.value) / 100 : 1.0;
      if (this.settingSensitivityVal) this.settingSensitivityVal.textContent = `${this.settings.sensitivity.toFixed(1)}x`;
      this.settings.bloom = this.settingBloom ? this.settingBloom.checked : true;
      this.settings.gtao = this.settingGtao ? this.settingGtao.checked : false;
      this.settings.ots = this.settingOts ? this.settingOts.checked : true;
      this.settings.shadows = this.settingShadows ? this.settingShadows.checked : true;
      this.settings.dpr = this.settingDpr ? Number(this.settingDpr.value) : 1;
      try {
        localStorage.setItem('astra_settings_v2', JSON.stringify(this.settings));
      } catch {
        // Ignore storage failures
      }
      if (this.onSettingsChanged) this.onSettingsChanged(this.settings);
    };

    this.settingVolume?.addEventListener('input', emit);
    this.settingSensitivity?.addEventListener('input', emit);
    this.settingBloom?.addEventListener('change', emit);
    this.settingGtao?.addEventListener('change', emit);
    this.settingOts?.addEventListener('change', emit);
    this.settingShadows?.addEventListener('change', emit);
    this.settingDpr?.addEventListener('change', emit);
  }

  syncOtsCheckbox(enabled) {
    this.settings.ots = Boolean(enabled);
    if (this.settingOts) this.settingOts.checked = Boolean(enabled);
    try {
      localStorage.setItem('astra_settings_v2', JSON.stringify(this.settings));
    } catch {
      // Ignore storage failures
    }
  }

  openPause() {
    this.isPauseOpen = true;
    this.pauseOverlay.classList.remove('hidden');
  }

  closePause() {
    this.isPauseOpen = false;
    this.pauseOverlay.classList.add('hidden');
  }

  showTitle(hasSave) {
    this.titleScreen.classList.remove('hidden');
    this.btnContinue.classList.toggle('hidden', !hasSave);
  }

  hideTitle() {
    this.titleScreen.classList.add('hidden');
  }

  openJournal(player, questManager, interactables, onSelectWeapon, onSelectAstra) {
    this.isJournalOpen = true;

    // Weapons
    this.invWeapons.innerHTML = '';
    player.unlockedWeapons.forEach((wId) => {
      const spec = WEAPON_CATALOG[wId];
      const tier = player.weaponTiers[wId] || 1;
      const div = document.createElement('div');
      div.className = `inv-item ${player.activeWeapon === wId ? 'active-item' : ''}`;
      div.style.cursor = 'pointer';
      div.innerHTML = `<strong>${spec.icon} ${spec.name} — Tier ${tier}</strong><span>${spec.desc}</span>`;
      div.addEventListener('click', () => {
        onSelectWeapon(wId);
        this.openJournal(player, questManager, interactables, onSelectWeapon, onSelectAstra);
      });
      this.invWeapons.appendChild(div);
    });

    if (player.hasKavacha) {
      const armorDiv = document.createElement('div');
      armorDiv.className = 'inv-item active-item';
      armorDiv.innerHTML = '<strong>🛡️ Surya-Kavacha (Equipped)</strong><span>Sun-Forged Golden Armor (-35% incoming damage).</span>';
      this.invWeapons.appendChild(armorDiv);
    }

    // Astras
    this.invAstras.innerHTML = '';
    if (player.unlockedAstras.length === 0) {
      this.invAstras.innerHTML = '<div class="inv-item">Complete Act I to awaken your first Divya Astra.</div>';
    } else {
      player.unlockedAstras.forEach((aId) => {
        const spec = ASTRA_CATALOG[aId];
        const div = document.createElement('div');
        div.className = `inv-item ${player.activeAstra === aId ? 'active-item' : ''}`;
        div.style.cursor = 'pointer';
        div.innerHTML = `<strong>${spec.icon} ${spec.name} (${spec.cost} Tapas)</strong><span>${spec.desc}</span>`;
        div.addEventListener('click', () => {
          onSelectAstra(aId);
          this.openJournal(player, questManager, interactables, onSelectWeapon, onSelectAstra);
        });
        this.invAstras.appendChild(div);
      });
    }

    // Quests
    this.journalQuests.innerHTML = '';
    questManager.getJournalEntries(player, interactables).forEach((q) => {
      const div = document.createElement('div');
      div.className = 'inv-item';
      div.innerHTML = `<strong>${q.title} [${q.status}]</strong><span>${q.desc}</span>`;
      this.journalQuests.appendChild(div);
    });

    this.journalOverlay.classList.remove('hidden');
  }

  closeJournal() {
    this.isJournalOpen = false;
    this.journalOverlay.classList.add('hidden');
  }

  showEnding(summary, player) {
    this.isEndingOpen = true;
    this.endingTitle.textContent = summary.title;
    this.endingText.textContent = summary.text;
    this.endingStats.innerHTML = `
      <div><strong>Final Dharma Alignment:</strong> ${player.dharma}</div>
      <div><strong>Unlocked Astras:</strong> ${player.unlockedAstras.length}/4</div>
      <div><strong>Weapons Owned:</strong> ${player.unlockedWeapons.length}/5</div>
      <div><strong>Surya-Kavacha Forged:</strong> ${player.hasKavacha ? 'Yes' : 'No'}</div>
    `;
    this.endingOverlay.classList.remove('hidden');
  }

  closeEnding() {
    this.isEndingOpen = false;
    this.endingOverlay.classList.add('hidden');
  }
}
