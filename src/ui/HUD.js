import { WEAPON_CATALOG } from '../entities/Player.js';
import { ASTRA_CATALOG } from '../combat/AstraSystem.js';

export class HUD {
  constructor() {
    this.elHud = document.getElementById('hud');
    this.hpBar = document.getElementById('hp-bar');
    this.hpText = document.getElementById('hp-text');
    this.tapasBar = document.getElementById('tapas-bar');
    this.tapasText = document.getElementById('tapas-text');
    this.staminaBar = document.getElementById('stamina-bar');
    this.dharmaMarker = document.getElementById('dharma-marker');
    this.dharmaLabel = document.getElementById('dharma-label');

    this.resSoma = document.getElementById('res-soma');
    this.resRatna = document.getElementById('res-ratna');
    this.resOre = document.getElementById('res-ore');

    this.regionBanner = document.getElementById('region-banner');
    this.timeIcon = document.getElementById('time-icon');
    this.timeText = document.getElementById('time-text');

    this.bossHud = document.getElementById('boss-hud');
    this.bossName = document.getElementById('boss-name');
    this.bossHpBar = document.getElementById('boss-hp-bar');
    this.bossArmorTrack = document.getElementById('boss-armor-track');
    this.bossArmorBar = document.getElementById('boss-armor-bar');

    this.targetHud = document.getElementById('target-hud');
    this.targetName = document.getElementById('target-name');
    this.targetHpBar = document.getElementById('target-hp-bar');
    this.targetArmorTrack = document.getElementById('target-armor-track');
    this.targetArmorBar = document.getElementById('target-armor-bar');

    this.qtTitle = document.getElementById('qt-title');
    this.qtObj = document.getElementById('qt-obj');
    this.interactPrompt = document.getElementById('interact-prompt');

    this.weaponIcon = document.getElementById('active-weapon-icon');
    this.weaponName = document.getElementById('active-weapon-name');
    this.astraIcon = document.getElementById('active-astra-icon');
    this.astraName = document.getElementById('active-astra-name');

    this.fpsCounter = document.getElementById('fps-counter');
    this.toastContainer = document.getElementById('toast-container');
    this.audioIcon = document.getElementById('audio-icon');
    this.bossIntroBanner = document.getElementById('boss-intro-banner');
    this.bossIntroTitle = document.getElementById('boss-intro-title');
    this.bossIntroSub = document.getElementById('boss-intro-sub');
    this._bossIntroTimeout = null;
  }

  showBossIntro(name, subtitle = 'ASTRAL GUARDIAN AWAKENS') {
    if (!this.bossIntroBanner) return;
    if (this.bossIntroTitle) this.bossIntroTitle.textContent = name.toUpperCase();
    if (this.bossIntroSub) this.bossIntroSub.textContent = subtitle;
    this.bossIntroBanner.classList.remove('hidden');
    clearTimeout(this._bossIntroTimeout);
    this._bossIntroTimeout = setTimeout(() => {
      this.bossIntroBanner.classList.add('hidden');
    }, 2600);
  }

  show() {
    this.elHud.classList.remove('hidden');
  }

  hide() {
    this.elHud.classList.add('hidden');
  }

  toast(msg, durationMs = 3200) {
    const div = document.createElement('div');
    div.className = 'toast';
    div.textContent = msg;
    this.toastContainer.appendChild(div);
    setTimeout(() => {
      div.remove();
    }, durationMs);
  }

  update(player, world, questManager, interactables, activeBoss, nearestPrompt, fps, focusTarget = null) {
    // Vitals
    this.hpBar.style.width = `${(player.hp / player.maxHp) * 100}%`;
    this.hpText.textContent = `${Math.ceil(player.hp)}/${player.maxHp}`;
    this.tapasBar.style.width = `${(player.tapas / player.maxTapas) * 100}%`;
    this.tapasText.textContent = `${Math.floor(player.tapas)}/${player.maxTapas}`;
    this.staminaBar.style.width = `${(player.stamina / player.maxStamina) * 100}%`;

    // Dharma (-100..+100 -> 0%..100%)
    const pct = Math.max(0, Math.min(100, ((player.dharma + 100) / 200) * 100));
    this.dharmaMarker.style.left = `${pct}%`;
    const alignText = player.dharma >= 25 ? 'Dharma' : player.dharma <= -25 ? 'Adharma' : 'Balanced';
    this.dharmaLabel.textContent = `${alignText} (${player.dharma >= 0 ? '+' : ''}${player.dharma})`;

    // Resources
    this.resSoma.textContent = player.soma;
    this.resRatna.textContent = player.ratna;
    this.resOre.textContent = player.meteoriteOre;

    // Region & Time
    this.regionBanner.textContent = world.getCurrentRegion(player.position.x, player.position.z);
    const tInfo = world.getFormattedTime();
    this.timeIcon.textContent = tInfo.icon;
    this.timeText.textContent = tInfo.text;

    // Boss Bar
    if (activeBoss && activeBoss.alive && activeBoss.activeEncounter) {
      this.bossHud.classList.remove('hidden');
      this.bossName.textContent = activeBoss.phase > 1 ? `${activeBoss.name} — Phase ${activeBoss.phase}` : activeBoss.name;
      this.bossHpBar.style.width = `${(activeBoss.hp / activeBoss.maxHp) * 100}%`;
      if (activeBoss.maxArmor > 0 && activeBoss.armor > 0) {
        this.bossArmorTrack.classList.remove('hidden');
        this.bossArmorBar.style.width = `${(activeBoss.armor / activeBoss.maxArmor) * 100}%`;
      } else {
        this.bossArmorTrack.classList.add('hidden');
      }
    } else {
      this.bossHud.classList.add('hidden');
    }

    // Hovered / Locked Non-Boss Target Bar
    if (this.targetHud) {
      const showEnemy = focusTarget && focusTarget.alive && focusTarget !== activeBoss && focusTarget.maxHp;
      if (showEnemy) {
        this.targetHud.classList.remove('hidden');
        this.targetName.textContent = focusTarget.name;
        this.targetHpBar.style.width = `${Math.max(0, (focusTarget.hp / focusTarget.maxHp) * 100)}%`;
        if (focusTarget.maxArmor > 0 && focusTarget.armor > 0) {
          this.targetArmorTrack.classList.remove('hidden');
          this.targetArmorBar.style.width = `${(focusTarget.armor / focusTarget.maxArmor) * 100}%`;
        } else {
          this.targetArmorTrack.classList.add('hidden');
        }
      } else {
        this.targetHud.classList.add('hidden');
      }
    }

    // Quest Tracker
    const qt = questManager.getActiveTrackerText(player, interactables);
    this.qtTitle.textContent = qt.title;
    this.qtObj.textContent = qt.obj;

    // Interact Prompt
    if (nearestPrompt) {
      this.interactPrompt.textContent = nearestPrompt;
      this.interactPrompt.classList.remove('hidden');
    } else {
      this.interactPrompt.classList.add('hidden');
    }

    // Loadout
    const wSpec = WEAPON_CATALOG[player.activeWeapon] || WEAPON_CATALOG.khadga;
    const wTier = player.weaponTiers[player.activeWeapon] || 1;
    this.weaponIcon.textContent = wSpec.icon;
    this.weaponName.textContent = `${wSpec.name} (T${wTier})`;

    if (player.activeAstra && ASTRA_CATALOG[player.activeAstra]) {
      const aSpec = ASTRA_CATALOG[player.activeAstra];
      const cd = player.astraCooldowns[player.activeAstra] || 0;
      this.astraIcon.textContent = aSpec.icon;
      this.astraName.textContent = cd > 0 ? `${aSpec.name} (${cd.toFixed(1)}s)` : aSpec.name;
    } else {
      this.astraIcon.textContent = '✨';
      this.astraName.textContent = 'Locked';
    }

    this.fpsCounter.textContent = Math.round(fps);
  }

  setAudioMuted(muted) {
    this.audioIcon.textContent = muted ? '🔇' : '🔊';
  }
}
