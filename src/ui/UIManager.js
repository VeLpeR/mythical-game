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

    this.isJournalOpen = false;
    this.isEndingOpen = false;
    this.isPauseOpen = false;

    this.btnCloseJournal.addEventListener('click', () => this.closeJournal());
    this.btnContinueFree.addEventListener('click', () => this.closeEnding());
    this.btnPauseResume.addEventListener('click', () => this.closePause());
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
      <div><strong>Weapons Owned:</strong> ${player.unlockedWeapons.length}/4</div>
      <div><strong>Surya-Kavacha Forged:</strong> ${player.hasKavacha ? 'Yes' : 'No'}</div>
    `;
    this.endingOverlay.classList.remove('hidden');
  }

  closeEnding() {
    this.isEndingOpen = false;
    this.endingOverlay.classList.add('hidden');
  }
}
