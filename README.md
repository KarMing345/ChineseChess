# 楚河汉界 · Xiangqi 3D — Uncle Wang's Park Challenge

A complete 3D Chinese chess (象棋) game built with **Three.js r170 + Vite**.
You play Red against **老王 Uncle Wang**, a park-chess legend with a flat cap, a white singlet (老头衫), a cattail-leaf fan and a jar of green tea.

- Both players' hands really pick up, carry and slam the pieces. The arms use inverse kinematics, and each piece is bound to the real grip point of the hand.
- Uncle reaches by standing up, leaning and turning. Only the player's cartoon hand is made of rubber.

## Run

```bash
npm install
npm run dev        # development server → http://localhost:5173
npm test           # 8 Node test suites (rules, AI, logic, AI client, animation, UI data, comedy)
npm run build      # production build → dist/
npx vite preview   # serve dist/ — the AI runs in a module Web Worker, so use a server, not file://
```

## Local multiplayer

1. On the host computer, double-click **Play ChineseChess LAN.cmd** on Windows,
   or run `npm ci` once and then `npm run lan`. Keep the server window open.
2. Open **Local multiplayer** and create a room to play Red. Share the room
   code and the host's **Network** address (for example, `http://192.168.1.10:4173/`).
3. On the other device, connect to the same Wi-Fi, open that address, and join
   with the room code to play Black. Red moves first.

The host validates moves and serves the move history and result to both clients
through the room API. Local multiplayer uses untimed matches and room progress
is held in memory while the host is running. The single-player AI mode and its
saved progress are available from the main menu. A static-only copy of `dist/`
can play single-player, while LAN rooms require the running server.

Development only: `?debugLevel=N` opens level N directly and does not change your unlock progress; `window.__game` is available in the console. Neither exists in the production build.

## Features

- **Rules:** full xiangqi rules (perft-verified) and traditional notation (炮二平五).
- **AI:** 5 levels in a Web Worker, using alpha-beta search, quiescence and a check extension. It knows about repetition. A watchdog falls back to a quick search if the worker crashes or hangs.
- **Lighting:** a separate preset for each level (early morning → night). A neutral board light keeps the pieces readable at every time of day.
- **Uncle Wang:** his torso and singlet are one continuous mesh. He reaches the whole board with his body (no rubber arm). He fans continuously with a jointed fan rig, and a 17-state animation state machine drives him. He also drinks tea.
- **Interface:**
  - Main menu with Continue, level cards, an interactive tutorial, achievements, settings and About.
  - A persistent check banner, and board markers that differ by shape.
  - Confirmation dialogs before destructive actions.
  - Chinese or English (one at a time), SVG icons, responsive drawers on small screens, accessibility support.
- **Comedy:**
  - Lines managed by priority and cooldown; a composure meter; a blame system.
  - An anti-cheat escalation for stealing pieces, ending in a 「禁止偷棋」 sign.
  - A tea crisis, poke easter eggs, a referee, a level-5 entrance cut-scene with its own music.
  - A skippable 14-beat table flip, and 32 achievements.
- **Assets:** the 14 kinds of pieces are 3D model files made for this project (`public/models/*.glb`), loaded with `GLTFLoader`. Everything else — the other models, textures, sounds, music — is generated in code.

## Project structure

```
index.html                 HUD + all screens (menu, levels, achievements, settings, about, help, pause, result)
src/main.js                renderer, camera, loop, resize, adaptive resolution        (W7)
src/game.js                states, turns, input, choreography, scoring, saving         (W9, W11, W14)
src/core/rules.js          xiangqi rules (pure JS, unit-tested)                        (Theme)
src/core/ai.js             alpha-beta AI, 5 levels · aiWorker.js / aiClient.js (watchdog, fallback)
src/core/scoring.js        ScoreBook (penalties counted once) · clock.js (real-time move clock)
src/core/notation.js       traditional notation
src/systems/physics.js     velocity, gravity, spin, Box3 collisions                    (W10, W12)
src/systems/animState.js   Uncle Wang's animation state machine
src/systems/comedy.js      dialogue manager, blame, anti-cheat, pokes, comedy lines
src/systems/audio.js       Web Audio SFX + music + TTS voice                           (W13)
src/systems/cameraRig.js   orbit / follow camera, presets, shake                       (W9)
src/systems/post.js        bloom, SMAA, IBL, adaptive resolution
src/world/lighting.js      per-level lighting presets (atmosphere + board key)         (W8)
src/world/environment.js   park, table, lights, shadows
src/world/torso.js         Uncle's one-piece torso with the painted singlet
src/world/character.js     Uncle Wang (fan rig, legs, moods) + the player's arm
src/world/arm.js           whole-body IK arm, elbow solver, grip socket
src/world/board.js         board, trays, shape-coded markers, Raycaster plane
src/world/pieces.js        loads the GLB pieces, slam hops, selected-piece float
public/models/             the 14 pieces as GLB 3D model files (red and black)
src/ui/                    hud, i18n, settings, dialog, tutorial, icons, achievements, lines
tests/                     Node test suites (npm test)
docs/                      Phase 1 audit, phase reports 2–7, final report, screenshots
```

See `GDD.md` for the design document and credits, and `docs/FINAL_REPORT.md` for test results and the acceptance checklist.
