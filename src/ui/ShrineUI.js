export class ShrineUI {
  constructor(callbacks) {
    this.overlay = document.getElementById('shrine-overlay');
    this.subtitleEl = document.getElementById('shrine-subtitle');
    this.blessingEl = document.getElementById('shrine-blessing');
    this.travelListEl = document.getElementById('shrine-travel-list');
    this.rematchListEl = document.getElementById('shrine-rematch-list');
    this.sadhanaListEl = document.getElementById('shrine-sadhana-list');
    this.btnMeditate = document.getElementById('btn-meditate');
    this.btnUpgrade = document.getElementById('btn-upgrade-weapon');
    this.btnClose = document.getElementById('btn-close-shrine');

    this.isOpen = false;
    this.callbacks = callbacks;

    this.btnMeditate.addEventListener('click', () => {
      if (this.callbacks.onMeditate) this.callbacks.onMeditate();
    });
    this.btnUpgrade.addEventListener('click', () => {
      if (this.callbacks.onUpgradeWeapon) this.callbacks.onUpgradeWeapon();
    });
    this.btnClose.addEventListener('click', () => this.close());
  }

  open(shrine, player, shrines, bosses = []) {
    this.isOpen = true;
    this.subtitleEl.textContent = `${shrine.name} — Rest, upgrade your arsenal, or fast-travel.`;

    if (player.dharma >= 25) {
      this.blessingEl.textContent = '✨ Dharma Blessing Active: +25% Astra Power & Faster Tapas Regeneration.';
    } else if (player.dharma <= -25) {
      this.blessingEl.textContent = '🔥 Adharma Fury Active: +18% Melee Damage.';
    } else {
      this.blessingEl.textContent = '⚖️ Balanced Path: Harmonious Prana & Tapas flow.';
    }

    const tier = player.weaponTiers[player.activeWeapon] || 1;
    this.btnUpgrade.textContent =
      tier >= 5
        ? `${player.activeWeapon.toUpperCase()} at Max Tier (T5)`
        : `Forge ${player.activeWeapon.toUpperCase()} T${tier + 1} (Need 2 Soma + 2 Ratna)`;
    this.btnUpgrade.disabled = tier >= 5;

    this.travelListEl.innerHTML = '';
    shrines.forEach((s) => {
      if (!s.discovered) return;
      const btn = document.createElement('button');
      btn.className = 'travel-btn';
      btn.innerHTML = `<span>🔥 ${s.name}</span><span>${s.id === shrine.id ? 'Current' : 'Fast Travel →'}</span>`;
      if (s.id !== shrine.id) {
        btn.addEventListener('click', () => {
          this.close();
          if (this.callbacks.onFastTravel) this.callbacks.onFastTravel(s);
        });
      } else {
        btn.disabled = true;
      }
      this.travelListEl.appendChild(btn);
    });

    if (this.sadhanaListEl) {
      this.sadhanaListEl.innerHTML = '';
      const perks = [
        { id: 'pranaSurge', name: 'Prana Surge (+30 HP & +25 Tapas)', cost: 2 },
        { id: 'vajraTempo', name: 'Vajra Tempo (+18% Attack Speed)', cost: 3 },
        { id: 'rudraRiposte', name: 'Rudra Riposte (Wider Parry + Shockwave)', cost: 3 },
        { id: 'astraMastery', name: 'Astra Mastery (-25% Cost, +18% Power)', cost: 4 },
      ];
      perks.forEach((p) => {
        const owned = Boolean(player.sadhanaPerks?.[p.id]);
        const btn = document.createElement('button');
        btn.className = 'travel-btn';
        btn.innerHTML = `<span>✨ ${p.name}</span><span>${owned ? 'Awakened ✓' : `Awaken (${p.cost} 💎)`}</span>`;
        btn.disabled = owned;
        if (!owned) {
          btn.addEventListener('click', () => {
            if (this.callbacks.onUnlockSadhana) {
              this.callbacks.onUnlockSadhana(p);
            }
          });
        }
        this.sadhanaListEl.appendChild(btn);
      });
    }

    if (this.rematchListEl) {
      this.rematchListEl.innerHTML = '';
      const defeated = bosses.filter((b) => !b.alive);
      if (defeated.length === 0) {
        this.rematchListEl.innerHTML = '<div class="muted-note">Defeat regional Guardians to unlock Boss Rematches.</div>';
      } else {
        defeated.forEach((b) => {
          const btn = document.createElement('button');
          btn.className = 'travel-btn';
          btn.innerHTML = `<span>⚔️ Rematch: ${b.name}</span><span>Challenge →</span>`;
          btn.addEventListener('click', () => {
            this.close();
            if (this.callbacks.onBossRematch) this.callbacks.onBossRematch(b);
          });
          this.rematchListEl.appendChild(btn);
        });
      }
    }

    this.overlay.classList.remove('hidden');
  }

  close() {
    this.isOpen = false;
    this.overlay.classList.add('hidden');
    if (this.callbacks.onClose) this.callbacks.onClose();
  }
}
