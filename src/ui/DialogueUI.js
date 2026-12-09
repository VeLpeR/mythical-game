import { DIALOGUE_TREES } from '../quests/QuestData.js';

export class DialogueUI {
  constructor(onChoiceComplete) {
    this.overlay = document.getElementById('dialogue-overlay');
    this.speakerEl = document.getElementById('dlg-speaker');
    this.roleEl = document.getElementById('dlg-role');
    this.textEl = document.getElementById('dlg-text');
    this.choicesEl = document.getElementById('dlg-choices');
    this.isOpen = false;
    this.onChoiceComplete = onChoiceComplete;
    this._currentTree = null;
    this._ctx = null;

    window.addEventListener('keydown', (e) => {
      if (!this.isOpen) return;
      const m = /^Digit([1-9])$/.exec(e.code);
      if (!m) return;
      const idx = Number(m[1]) - 1;
      const btns = this.choicesEl.querySelectorAll('button');
      if (btns[idx]) {
        e.preventDefault();
        btns[idx].click();
      }
    });
  }

  start(dialogueId, ctx) {
    const tree = DIALOGUE_TREES[dialogueId];
    if (!tree) return false;
    this._currentTree = tree;
    this._ctx = ctx;
    this.isOpen = true;
    this.speakerEl.textContent = tree.speaker;
    this.roleEl.textContent = tree.role;
    const startNodeId = tree.getStartNode(ctx);
    this.renderNode(startNodeId);
    this.overlay.classList.remove('hidden');
    return true;
  }

  renderNode(nodeId) {
    const node = this._currentTree.nodes[nodeId];
    if (!node) {
      this.close();
      return;
    }

    this.textEl.textContent = node.getDynamicText ? node.getDynamicText(this._ctx) : node.text;
    this.choicesEl.innerHTML = '';

    node.choices.forEach((choice) => {
      const btn = document.createElement('button');
      btn.className = 'dlg-choice-btn';
      btn.textContent = choice.label;
      btn.addEventListener('click', () => {
        if (choice.dharma) {
          this._ctx.applyDharma(choice.dharma);
        }
        if (choice.flag) {
          this._ctx.flags[choice.flag] = true;
        }
        if (choice.action) {
          this._ctx.executeAction(choice.action);
        }
        if (choice.next) {
          this.renderNode(choice.next);
        } else if (choice.close) {
          this.close();
        }
      });
      this.choicesEl.appendChild(btn);
    });
  }

  close() {
    this.isOpen = false;
    this.overlay.classList.add('hidden');
    if (this.onChoiceComplete) this.onChoiceComplete();
  }
}
