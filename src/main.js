import { Game } from './game.js';

const game = new Game(
  document.getElementById('scene'),
  document.getElementById('hud'),
);

document.getElementById('boot').classList.add('hidden');

let last = performance.now();
let acc = 0;
const STEP = 1 / 60;
let frameId = 0;

function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  acc += dt;
  let guard = 0;
  while (acc >= STEP && guard++ < 5) {
    game.frameId = ++frameId;
    game.update(STEP);
    acc -= STEP;
  }
  game.render();
}
requestAnimationFrame(loop);

window.game = game;
