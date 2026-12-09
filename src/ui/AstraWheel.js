export class AstraWheel {
  constructor(onSelect) {
    this.overlay = document.getElementById('astra-wheel-overlay');
    this.buttons = Array.from(this.overlay.querySelectorAll('.wheel-slice'));
    this.isOpen = false;
    this.onSelect = onSelect;

    this.buttons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.astra;
        if (!btn.classList.contains('locked')) {
          this.onSelect(id);
          this.close();
        }
      });
    });
  }

  open(player) {
    this.isOpen = true;
    this.buttons.forEach((btn) => {
      const id = btn.dataset.astra;
      const unlocked = player.unlockedAstras.includes(id);
      btn.classList.toggle('locked', !unlocked);
      btn.classList.toggle('selected', player.activeAstra === id);
    });
    this.overlay.classList.remove('hidden');
  }

  close() {
    this.isOpen = false;
    this.overlay.classList.add('hidden');
  }

  toggle(player) {
    if (this.isOpen) this.close();
    else this.open(player);
    return this.isOpen;
  }
}
