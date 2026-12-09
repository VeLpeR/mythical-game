/**
 * Unified keyboard & mouse input manager with edge-triggered press buffers.
 */
export class InputManager {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();
    this.mouseDown = new Set();
    this.mousePressed = new Set();
    this.mouseNDC = { x: 0, y: 0 };
    this.mouseDelta = { x: 0, y: 0 };
    this._lastClientX = null;
    this._lastClientY = null;
    this.wheelDelta = 0;
    this.lockedByUI = false;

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
    };

    this._onMouseUp = (e) => {
      this.mouseDown.delete(e.button);
    };

    this._onMouseMove = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      this.mouseNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.mouseNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      if (this._lastClientX !== null) {
        this.mouseDelta.x += e.clientX - this._lastClientX;
        this.mouseDelta.y += e.clientY - this._lastClientY;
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

  wasMousePressed(button = 0) {
    if (this.lockedByUI) return false;
    return this.mousePressed.has(button);
  }

  getMovementVector() {
    if (this.lockedByUI) return { x: 0, z: 0 };
    let x = 0;
    let z = 0;
    if (this.isDown('KeyW') || this.isDown('ArrowUp')) z -= 1;
    if (this.isDown('KeyS') || this.isDown('ArrowDown')) z += 1;
    if (this.isDown('KeyA') || this.isDown('ArrowLeft')) x -= 1;
    if (this.isDown('KeyD') || this.isDown('ArrowRight')) x += 1;
    const len = Math.hypot(x, z);
    if (len > 0) {
      x /= len;
      z /= len;
    }
    return { x, z };
  }

  endFrame() {
    this.pressed.clear();
    this.mousePressed.clear();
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
