# Pixel Arcade Soccer

An arcade football game built with **Three.js**, styled after pixel-art soccer
games like Pixel Cup Soccer: a low, tilted camera over a striped pitch, chunky
big-headed sprite players, and a loud arcade HUD.

```bash
npm install
npm run dev      # http://localhost:5180
```

## Controls

| Key | Action |
| --- | --- |
| `WASD` / arrows | Move |
| `Space` (hold) | Charge & release a shot, struck the way you're running — off the ball it's a slide tackle |
| `K` / `X` | Pass to the best-placed teammate in the direction you're pushing |
| `L` / `C` | Lofted pass / clearance |
| `Ctrl` (or `Shift`) | Run (drains the blue stamina bar) |
| `Q` | Switch to your team's player closest to the ball |
| `T` | Switch which team you are playing as |
| `I` | Toggle the AI on/off |
| `P` / `Esc` | Pause |

You control one team at a time, and `T` swaps sides. `Q` hands you the player
best placed to reach the ball, skipping whoever you already have, so it always
pulls you back towards the action and never selects an opponent.

"Best placed" depends on what the ball is doing. While someone is dribbling it,
it is simply whoever is nearest the ball. Once the ball has been **struck**, the
game runs the real ball physics forward to find where it will come to rest and
picks whoever is nearest *that* — so on a long ball you get the player who can
actually meet it, not the one standing next to whoever kicked it. Your keeper
only becomes selectable when the ball is heading near his own goal.

## Shooting

The ball goes where the player is facing — the direction you are running. Aim
assist only engages when he is *already* pointed within about 35° of the goal,
and even then it pulls the shot at most 60% of the way onto target
(`ASSIST_COS` / `ASSIST_MAX` in `src/game.js`). Running across the face of the
goal, or away from it, sends the ball exactly where you are heading. The AI
turns onto the goal before it strikes, so it shoots under the same rule.

## Manual mode

The AI is currently **off** (`AI.enabled` in `src/config.js`). Nobody moves
unless you move them: you drive one player at a time and `Q` walks through your
team, keepers included, so you can position anyone by hand. Automatic player
switching is suspended — you keep whoever you picked until you cycle again —
and the camera follows the player you are driving rather than the ball, since
in manual mode the ball is usually sitting still.

Press `I` (or set `AI.enabled = true`) to hand the other 15 players back to
the computer; ball-following and switch-to-nearest come back with it.

Two halves of 150 real seconds each, played as 90 in-fiction minutes. 8-a-side
(GK, 3 defenders, 3 midfielders, 1 striker) with goals, goal kicks, corners and
throw-ins.

## The camera

A TV broadcast camera: parked in the main stand at the halfway line looking
straight across the pitch, so the goals sit left and right and the mown bands
run vertically up the screen the way they do on television. The elevation is
deliberately steep (~40°) — high enough to read everyone's position at a
glance, not so high that you are looking at the tops of heads.

It pans along the pitch with the ball and only crabs sideways enough to keep
play on the near touchline inside the frame (`followZ`), with the aim point
biased slightly toward the camera (`lookBias`) so the action sits above the
HUD strip instead of behind the radar. All of it is in `CAMERA` in
`src/config.js`.

## How the look is achieved

The whole scene renders into a small buffer (~480×270) that CSS upscales with
`image-rendering: pixelated`. Everything — geometry, sprites, HUD — lands on
the same pixel grid, so there is no mixed resolution anywhere on screen.

The game fills the entire viewport with no letterboxing. Rather than fitting a
fixed-size picture inside the window, the pixel size is locked to a whole
number of screen pixels (so game pixels stay square and crisp) and the
internal buffer is sized to the window's actual aspect ratio — a 4:3 window
simply renders a 4:3 buffer. The canvas overhangs by less than one game pixel
per axis and `#stage` clips it. The HUD lays itself out relative to the radar
and the screen edges, dropping captions when a narrow window has no room for
them, so it holds together at any aspect. `RES.targetH` in `src/config.js`
sets how chunky the pixels are.

Nothing is lit: every material is
`MeshBasicMaterial` with hand-picked flat colours, and shading is painted into
the textures instead of computed.

No image assets ship with the game. Every texture is drawn pixel by pixel onto
a 2D canvas at authoring size and uploaded with `NearestFilter`:

- `src/sprites.js` — the player atlas (6 frames × 8 facings, generated per kit
  and per player so skin, hair and shirt number vary), ball, blob shadows,
  selection ring, crowd, netting.
- `src/field.js` — the pitch texture, with mown bands and every marking baked
  into one canvas, plus the goals, terraces and perimeter walls.
- `src/hud.js` — scoreboard, radar and gauges. Text is rendered with a normal
  font and then hard-thresholded on alpha, which strips the anti-aliased
  fringes so it stays crisp when scaled up.

Players are `THREE.Sprite` billboards. Their facing index is computed *relative
to the camera*, so the 8-direction sprite sheet stays consistent with the
rotated view.

## Layout

| File | Role |
| --- | --- |
| `src/config.js` | All tuning: pitch size, physics, camera, kits, formation |
| `src/game.js` | Match loop, control, AI, ball contests, rules, camera |
| `src/entities.js` | `Player` and `Ball` — state, animation, presentation |
| `src/field.js` | Pitch, goals, stadium |
| `src/sprites.js` | Procedural pixel art |
| `src/hud.js` | Arcade overlay |
| `src/input.js` | Keyboard → screen-space stick |
| `src/pixel.js` | Canvas/texture/pixel-text helpers |

## Tweaking

Most of the feel lives in `src/config.js`. Useful knobs:

- `CAMERA.dist` / `CAMERA.height` — how far back and how steep the view is.
  Scale both together to zoom without changing the angle; raise `height` alone
  for a more overhead look. `CAMERA.yaw` rotates which way the pitch runs
  across the screen (`Math.PI` is the straight-on broadcast view).
- `PLAY.runSpeed`, `PLAY.shootMax`, `BALL.gravity` — pace of the game.
- `RES` — internal resolution; lower it for bigger pixels.
- `KITS` — team colours; `stripes` turns a shirt into a striped one.

## License

MIT — see [LICENSE](LICENSE).
