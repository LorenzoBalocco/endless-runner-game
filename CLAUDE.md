# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Workflow Rule

For every code modification in this repository, use the `game-developer` subagent via the Task tool (`subagent_type: "game-developer"`). Do not edit game files directly without delegating to that agent.

## Running the Game

No build step required. Open `index.html` directly in a browser or serve over HTTP:

```bash
npx http-server .
# Visit http://localhost:8080
```

## Architecture

Vanilla JavaScript endless runner on HTML5 Canvas. No frameworks, no bundler, no dependencies. Scripts load in strict order in `index.html`:

```
config.js → input.js → player.js → obstacles.js → coins.js → renderer.js → game.js
```

Each module is a global class. `game.js` instantiates `Game` on page load, which owns and orchestrates all other systems.

### Core Systems

| File | Responsibility |
|------|----------------|
| `js/config.js` | Single `CONFIG` object with all game constants (speeds, colors, spawn intervals, collision tolerances, perspective params, visual effects) |
| `js/input.js` | `InputHandler` — keyboard + swipe touch gestures; frame-aware `isJustPressed()` / `clearJustPressed()` |
| `js/player.js` | `Player` — state only (lane, jump, animation timers); no rendering, no input |
| `js/obstacles.js` | `Obstacle` + `ObstacleManager` — two types (cars, cones); object pool of 12 reused instances |
| `js/coins.js` | `Coin`, `CoinPickup`, `CoinManager` — collectibles with spawn patterns and pickup effects |
| `js/renderer.js` | `Renderer` — all canvas drawing; no game logic |
| `js/game.js` | `Game` — main `requestAnimationFrame` loop, state machine (`start → playing → dead`), collision detection |

### Perspective Projection

Obstacles and coins use a `t` parameter [0..1] where 0 = horizon and 1 = player level. All screen coordinates derive from:

```js
screenX = VP_X + worldX * LANE_SPREAD * t   // VP_X=240, LANE_SPREAD=105
screenY = VP_Y + (GROUND_Y - VP_Y) * t      // VP_Y=195, GROUND_Y=630
```

Change `CONFIG.VP_X/VP_Y/GROUND_Y/LANE_SPREAD` to adjust the 3D illusion.

### Object Pooling

Both `ObstacleManager` and `CoinManager` pre-allocate a fixed pool and reuse objects via an `.active` flag. Never create `new Obstacle()` or `new Coin()` outside their respective managers.

### Difficulty Progression

- Speed follows `CONFIG.SPEED_MILESTONES` — lookup + interpolation based on score
- Spawn interval: `INITIAL_SPAWN_INTERVAL - score * 0.18`, floored at `MIN_SPAWN_INTERVAL`
- Score increases per frame: `score += speed * dt * 0.055`
- Coins don't add to score (visual reward only)

### Collision Detection

Checked in `game.js._checkCollisions()` when obstacle `t ∈ [0.88, 1.08]`. Player must be in the same lane (`distX < 0.70`) and jump not high enough (`jumpY < clearHeight`). Forgiveness values differ between cars and cones — tune via `CONFIG.JUMP_FORGIVENESS` / `CONFIG.CONE_JUMP_FORGIVENESS`.

## Key CONFIG Values to Know

- `CONFIG.SPEED_MILESTONES` — score breakpoints for speed changes
- `CONFIG.INITIAL_SPAWN_INTERVAL / MIN_SPAWN_INTERVAL` — controls obstacle frequency
- `CONFIG.CONE_SPAWN_CHANCE` — fraction of spawns that are cone groups vs cars
- `CONFIG.JUMP_HEIGHT / JUMP_DURATION` — player jump feel
- `CONFIG.COLORS` — all visual colors in one place
- `CONFIG.FOG_MIN` — minimum alpha for distant obstacles (depth fog effect)
- `CONFIG.DEPTH_BLEND_COLOR / DEPTH_BLEND_STRENGTH` — color desaturation at distance
- `CONFIG.SPEED_LINE_COUNT / SPEED_LINE_MIN_SPEED / SPEED_LINE_MAX_SPEED / SPEED_LINE_MAX_LENGTH` — radial speed lines at high velocity
- `CONFIG.DODGE_FLASH_DURATION` — ms of green glow on player after successful dodge
- `CONFIG.SHAKE_DURATION / SHAKE_MAX_AMPLITUDE` — screen shake on death
- `CONFIG.COIN_PICKUP_RING_MAX_R / COIN_PICKUP_DURATION` — coin pickup animation size/duration

## Changes Made (session 2026-02-15)

### Start screen
- Fixed "ENDLESS RUNNER" title overflow: uses `measureText()` + proportional scale-down to always fit inside canvas with 8px margin. Glow offsets scale proportionally.

### Touch controls
- Removed on-screen buttons (up/left/right) from `index.html`, `renderer.js`, and `style.css`
- Added swipe gesture detection in `input.js`: `touchstart` records position, `touchend` computes delta with 30px threshold
  - Swipe up → jump (Space)
  - Swipe right → move right (ArrowRight)
  - Swipe left → move left (ArrowLeft)
- Gestures synthesize `justPressed` events — same lifecycle as keyboard taps

### Game over screen
- Fixed "GAME OVER" title overflow: same `measureText()` fix as start screen
- Redesigned `_drawGameOver()`: dark overlay (88% opacity), red radial vignette, 7-layer glow on title, prominent score + coins, gold "NUOVO RECORD! 🏆" on new best
- **Restart gating**: pressing ArrowUp/Space in `dead` state no longer restarts — only the "Ricomincia" button works

### 3D depth perception
- **Depth fog**: obstacles/coins fade in from `CONFIG.FOG_MIN` alpha at horizon to fully opaque at player level
- **Color blend**: obstacles desaturate toward `CONFIG.DEPTH_BLEND_COLOR` at distance, become vivid up close
- **Shadow scaling**: elliptical road shadow grows with `t`
- **Scrolling lane dividers**: dashed lines scroll toward player in perspective (thin/faint far, thick/bright near) via `_drawScrollingDashedLane()`

### Visual effects
- **Speed lines**: `_drawSpeedLines()` draws 16 radial lines from vanishing point; intensity scales with speed above `SPEED_LINE_MIN_SPEED`
- **Screen shake**: 420ms on death, quadratically decreasing amplitude; implemented via `ctx.save/translate/restore` in `render()`
- **Dodge flash**: `_checkDodge()` in `game.js` detects when an obstacle exits the collision zone without hitting; triggers 200ms green glow on player
- **Coin pickup**: larger ring (42px max), burst flash in first 15%, brighter gold text (24px)
