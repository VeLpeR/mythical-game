/**
 * Unified keyboard & mouse input manager with edge-triggered press buffers,
 * Pointer Lock mouse-look deltas, and Right-Drag vs Quick-Click disambiguation.
 */
export class InputManager {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();
    this.mouseDown = new Set();
    this.mousePressed = new Set();
    this.mouseReleased = new Set();
    this.mouseNDC = { x: 0, y: 0 };
    this.mouseDelta = { x: 0, y: 0 };
    this._lastClientX = null;
    this._lastClientY = null;
    this._rightDownPos = null;
    this.rightDragDist = 0;
    this.rightQuickClick = false;
    this.wheelDelta = 0;
    this.lockedByUI = false;
    this._prevPadButtons = [];
    this.padMove = { x: 0, z: 0 };
    this.padLook = { x: 0, y: 0 };
    this.padSprint = false;
    this.padAttackPressed = false;
    this.padPrevWeaponPressed = false;
    this.padNextWeaponPressed = false;

    this._onKeyDown = (e) => {
      const code = e.code;
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
        e.preventDefault();
      }
      if (!this.keys.has(code)) {
        this.pressed.add(code);
      }
      this.keys.add(code);
    };

    this._onKeyUp = (e) => {
      this.keys.delete(e.code);
    };

    this._onMouseDown = (e) => {
      if (e.target !== this.canvas) return;
      if (!this.mouseDown.has(e.button)) {
        this.mousePressed.add(e.button);
      }
      this.mouseDown.add(e.button);
      if (e.button === 2) {
        this._rightDownPos = { x: e.clientX, y: e.clientY };
        this.rightDragDist = 0;
      }
    };

    this._onMouseUp = (e) => {
      this.mouseDown.delete(e.button);
      this.mouseReleased.add(e.button);
      if (e.button === 2 && this._rightDownPos) {
        if (this.rightDragDist < 7 && !this.isPointerLocked()) {
          this.rightQuickClick = true;
        }
        this._rightDownPos = null;
      }
    };

    this._onMouseMove = (e) => {
      if (this.isPointerLocked()) {
        this.mouseNDC.x = 0;
        this.mouseNDC.y = 0;
        this.mouseDelta.x += e.movementX || 0;
        this.mouseDelta.y += e.movementY || 0;
        return;
      }

      const rect = this.canvas.getBoundingClientRect();
      this.mouseNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.mouseNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      const dx = this._lastClientX !== null ? e.clientX - this._lastClientX : (e.movementX || 0);
      const dy = this._lastClientY !== null ? e.clientY - this._lastClientY : (e.movementY || 0);
      this.mouseDelta.x += dx;
      this.mouseDelta.y += dy;

      if (this._rightDownPos && this.mouseDown.has(2)) {
        this.rightDragDist = Math.hypot(e.clientX - this._rightDownPos.x, e.clientY - this._rightDownPos.y);
      }

      this._lastClientX = e.clientX;
      this._lastClientY = e.clientY;
    };

    this._onWheel = (e) => {
      this.wheelDelta += Math.sign(e.deltaY);
    };

    this._onContextMenu = (e) => {
      if (e.target === this.canvas) e.preventDefault();
    };

    this._onBlur = () => {
      this.keys.clear();
      this.mouseDown.clear();
      this._rightDownPos = null;
    };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
    window.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('wheel', this._onWheel, { passive: true });
    window.addEventListener('contextmenu', this._onContextMenu);
    window.addEventListener('blur', this._onBlur);
  }

  isPointerLocked() {
    return typeof document !== 'undefined' && document.pointerLockElement === this.canvas;
  }

  isDown(code) {
    if (this.lockedByUI) return false;
    return this.keys.has(code);
  }

  wasPressed(code) {
    if (this.lockedByUI) return false;
    return this.pressed.has(code);
  }

  wasPressedAny(codes) {
    if (this.lockedByUI) return false;
    return codes.some((c) => this.pressed.has(c));
  }

  pollGamepad() {
    this.padMove.x = 0;
    this.padMove.z = 0;
    this.padLook.x = 0;
    this.padLook.y = 0;
    this.padSprint = false;
    this.padAttackPressed = false;
    this.padPrevWeaponPressed = false;
    this.padNextWeaponPressed = false;

    if (typeof navigator === 'undefined' || !navigator.getGamepads) return;
    const pads = navigator.getGamepads();
    let pad = null;
    for (let i = 0; i < pads.length; i++) {
      if (pads[i] && pads[i].connected) { pad = pads[i]; break; }
    }
    if (!pad) return;

    const deadzone = (v, dz = 0.18) => (Math.abs(v) < dz ? 0 : (v - Math.sign(v) * dz) / (1 - dz));
    this.padMove.x = deadzone(pad.axes[0] || 0);
    this.padMove.z = deadzone(pad.axes[1] || 0);
    this.padLook.x = deadzone(pad.axes[2] || 0, 0.2);
    this.padLook.y = deadzone(pad.axes[3] || 0, 0.2);

    const btns = pad.buttons || [];
    const down = (idx) => Boolean(btns[idx]?.pressed);
    const justPressed = (idx) => down(idx) && !this._prevPadButtons[idx];

    if (justPressed(9)) this.pressed.add('Escape');
    if (this.lockedByUI) {
      this._prevPadButtons = btns.map((b) => Boolean(b?.pressed));
      return;
    }

    this.padSprint = down(6) || down(10);
    if (justPressed(0)) this.pressed.add('Space');
    if (justPressed(1)) this.pressed.add('KeyF');
    if (justPressed(2)) this.padAttackPressed = true;
    if (justPressed(3)) this.pressed.add('KeyK');
    if (justPressed(4)) this.pressed.add('KeyG');
    if (justPressed(5)) this.pressed.add('KeyC');
    if (justPressed(7)) this.pressed.add('KeyE');
    if (justPressed(11)) this.pressed.add('KeyL');
    if (justPressed(12)) this.pressed.add('KeyH');
    if (justPressed(13)) this.pressed.add('KeyM');
    if (justPressed(14)) this.padPrevWeaponPressed = true;
    if (justPressed(15)) this.padNextWeaponPressed = true;

    this._prevPadButtons = btns.map((b) => Boolean(b?.pressed));
  }

  wasMousePressed(button = 0) {
    if (this.lockedByUI) return false;
    if (button === 0 && this.padAttackPressed) return true;
    return this.mousePressed.has(button);
  }

  isMouseDown(button = 0) {
    if (this.lockedByUI) return false;
    return this.mouseDown.has(button);
  }

  wasRightQuickClicked() {
    if (this.lockedByUI) return false;
    return this.rightQuickClick;
  }

  getMovementVector() {
    if (this.lockedByUI) return { x: 0, z: 0 };
    let x = this.padMove.x;
    let z = this.padMove.z;
    if (this.isDown('KeyW') || this.isDown('ArrowUp')) z -= 1;
    if (this.isDown('KeyS') || this.isDown('ArrowDown')) z += 1;
    if (this.isDown('KeyA') || this.isDown('ArrowLeft')) x -= 1;
    if (this.isDown('KeyD') || this.isDown('ArrowRight')) x += 1;
    const len = Math.hypot(x, z);
    if (len > 1) {
      x /= len;
      z /= len;
    } else if (len > 0 && Math.abs(this.padMove.x) < 0.01 && Math.abs(this.padMove.z) < 0.01) {
      x /= len;
      z /= len;
    }
    return { x, z };
  }

  endFrame() {
    this.pressed.clear();
    this.mousePressed.clear();
    this.mouseReleased.clear();
    this.rightQuickClick = false;
    this.mouseDelta.x = 0;
    this.mouseDelta.y = 0;
    this.wheelDelta = 0;
  }

  destroy() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('mousedown', this._onMouseDown);
    window.removeEventListener('mouseup', this._onMouseUp);
    window.removeEventListener('mousemove', this._onMouseMove);
    window.removeEventListener('wheel', this._onWheel);
    window.removeEventListener('contextmenu', this._onContextMenu);
    window.removeEventListener('blur', this._onBlur);
  }
}
