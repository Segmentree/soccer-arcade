const MAP = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  shoot: ['Space', 'KeyJ'],
  pass: ['KeyK', 'KeyX'],
  lob: ['KeyL', 'KeyC'],
  sprint: ['ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight'],
  switch: ['KeyQ', 'Tab'],
  toggleAi: ['KeyI'],
  toggleTeam: ['KeyT'],
  pause: ['Escape', 'KeyP'],
};

export class Input {
  constructor() {
    this.down = new Set();
    this.pressed = new Set();
    this.released = new Set();

    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const a = this.actionOf(e.code);
      if (a) {
        e.preventDefault();
        if (!this.down.has(a)) this.pressed.add(a);
        this.down.add(a);
      }
    });
    addEventListener('keyup', (e) => {
      const a = this.actionOf(e.code);
      if (a) {
        e.preventDefault();
        this.down.delete(a);
        this.released.add(a);
      }
    });
    addEventListener('blur', () => this.down.clear());
  }

  actionOf(code) {
    for (const k in MAP) if (MAP[k].includes(code)) return k;
    return null;
  }

  held(a) { return this.down.has(a); }
  hit(a) { return this.pressed.has(a); }
  let_go(a) { return this.released.has(a); }

  /** Stick vector in screen space: x = right, y = "up the screen" (away). */
  axis() {
    let x = 0;
    let y = 0;
    if (this.held('left')) x -= 1;
    if (this.held('right')) x += 1;
    if (this.held('up')) y += 1;
    if (this.held('down')) y -= 1;
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    return { x, y, len: Math.min(1, l) };
  }

  endFrame() {
    this.pressed.clear();
    this.released.clear();
  }
}
