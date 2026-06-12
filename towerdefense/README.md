# 🏰 Endless Bastion — Tower Defense

A complete browser tower-defense game inspired by the *Endless Siege* gameplay loop
(100% original code & art — everything is vector-drawn on canvas, all sounds are
synthesized with WebAudio, no external assets or backend).

## ▶ How to run

Just open `index.html` in any modern browser (double-click it), or serve the folder:

```bash
cd towerdefenseendless
python3 -m http.server 8000
# open http://localhost:8000
```

Desktop-first; Chrome / Firefox / Edge recommended.

## 🎮 How to play

- Enemies pour in from the **top portals** and march to the **bottom gates**.
  Every leak costs **1 of your 20 lives**.
- **Drag** a tower from the bottom bar onto a green tile (or click the card /
  press `1-4`, then click the map). Towers can't be built on the path.
- Click a placed tower to open its panel: **upgrade** (10 levels), see stats &
  range, or **sell** (refund = everything you spent − 3 🪙).
- A max-level **X-Bow** can transform into the **⭐ SUPER CANNON** for 5600 🪙.
- **AUTO mode** starts the next wave automatically and pays a bonus of
  **wave × 5 coins**. Manual starts pay nothing.
- Survive endless waves, chase the high score. A **new map is generated every
  24 h (UTC)** from the date seed — everyone plays the same map each day.

## ⌨ Controls

| Key | Action |
|---|---|
| `1‑4` | Pick X-Bow / Torch / Cannon / Slower |
| Click / drag | Place tower · select tower |
| Right-click / `Esc` | Cancel placement · close panel · pause |
| `Space` | Start next wave / resume |
| `F` | Cycle speed 1× → 2× → 4× → 8× |
| `A` | Toggle AUTO waves |
| `P` | Pause |
| `M` | Mute |

## 🗼 Towers

| Tower | Cost | Role |
|---|---|---|
| X-Bow | 100 | Fast single-target bolts (12 dmg / 0.35 s) |
| Torch Tower | 150 | Fire cone + burning DOT, burns through shields |
| Cannon | 250 | Slow, heavy explosive splash |
| Slower | 500 | Frost orbs, 40 % slow |
| ⭐ Super Cannon | 5600 | X-Bow level-10 evolution — twin-barrel artillery |

## 👾 Enemies

Mini · Fast · Tank · Shield (absorbs damage first) · Split (bursts into minis) ·
Flying (crosses the map in a straight lane) · **Boss every 10th wave**.

## 🧱 Tech

Vanilla HTML/CSS/JS, zero dependencies. Modules: `map.js` (seeded daily
generator), `enemy.js`, `tower.js`, `waves.js`, `economy.js`, `effects.js`
(pooled particles), `audio.js` (WebAudio synth), `ui.js`, `save.js`
(localStorage), `game.js` (fixed-step loop @60 FPS). Scores, settings and daily
bests persist in `localStorage`.
