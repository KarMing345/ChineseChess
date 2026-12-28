# Game Design Document — 楚河汉界 · Xiangqi 3D: Uncle Wang's Park Challenge

**Student:** _your name_ · **Course:** Final Project — 3D Traditional / Heritage Game · **Tech:** Three.js r170, Vite 5

---

## 1. The heritage game

**Xiangqi (象棋, Chinese chess)** is one of the most widely played board games in the world. Its modern form — 9 × 10 intersections divided by a river, with a 3 × 3 palace on each side — was settled during the **Song dynasty (960–1279)**. The river is inscribed **楚河 汉界** ("Chu River, Han Border"), recalling the **Chu–Han Contention (206–202 BC)**.

The game travelled with Chinese communities across Southeast Asia. In Malaysia and Singapore it is played in kopitiams, clan associations, schools and void decks. In China the iconic scene is a stone table in the park: retired uncles with tea jars and cattail-leaf fans, slamming pieces and loudly ignoring the proverb **观棋不语真君子** ("a true gentleman watches in silence"). This game recreates that scene.

**Traditional rules (implemented in full):**
- Pieces stand on intersections, and Red moves first.
- The General and Advisors stay inside the palace.
- Elephants move two points diagonally, cannot cross the river, and are blocked when the "elephant eye" is occupied.
- Horses are blocked ("hobbled") when the adjacent point is occupied.
- Chariots move like rooks.
- Cannons capture only by jumping exactly one screen.
- Soldiers may also move sideways once they have crossed the river.
- The two Generals may never face each other on an open file ("flying general").
- Checkmate wins, and **having no legal move also loses** (困毙).

**Adaptations:**
- The rules on perpetual check and chase are simplified: *threefold repetition = draw* and *60 moves each without a capture = draw*.
- The player is always Red, playing against the AI "Uncle Wang".
- Levels 3–5 add a per-move clock.
- The comedy never changes the rules. Stealing a piece or flipping the table only moves the *visual* pieces; the logical board is untouched.

## 2. Gameplay, rules and controls

**Goal:** checkmate Uncle Wang's General. Each win unlocks the next level. Each level has its own time of day, lighting preset and Uncle personality.

| Level | Opponent | Time of day / personality | AI | Clock | Undo |
|---|---|---|---|---|---|
| 1 | 新手老王 Rookie | early morning · overconfident, blunders | depth 1, heavy noise | — | ✓ |
| 2 | 公园老王 Park | morning · sips tea, pigeon audience | depth 2 + quiescence | — | ✓ |
| 3 | 棋社老王 Club | afternoon · adjusts glasses, strokes beard | depth 3 | 90 s | ✓ |
| 4 | 大师老王 Master | dusk · serious, thunderous slams | depth 4 | 60 s | ✓ |
| 5 | 棋圣老王 Grandmaster | night · entrance cut-scene, own music | depth 6, check extension | 45 s | ✗ |

**Controls**
- **Mouse:** click a red piece, then a target. A dot marks a move and a crosshair marks a capture. Drag to orbit, wheel to zoom.
- **Keyboard:** arrows + Enter (cursor play), Q/E/Z/X (camera), V (view preset), C (follow camera), U (undo), H (hint), T (flip the table — asks first), P/Esc (pause or back), M (music), R (restart — asks first), G (graphics).
- **Free hand (F):** your hand follows the mouse. Grab and throw things, drag a piece to make a move by hand, slap (right click / K), and use gestures 1–4.
- Every control works with the keyboard alone. Touch is supported, and a tap is told apart from a camera drag.

**Scoring:** a capture earns a tenth of the piece's value; a lost piece costs half that. A win adds +500 × level plus a time bonus. A hint costs −30 and an undo −20, each counted once. Best score (overall and per level), cleared levels, wins, achievements, settings and the in-progress match are all saved in `localStorage`.

**Comedy systems** (`systems/comedy.js`):
- A dialogue manager with priority, cooldowns and a queue.
- Uncle's **composure meter** (稳如泰山 → 心态爆炸). At zero he slaps you back; after three meltdowns he flips the table.
- A blame system: he blames the sun, the pigeon, the tea, Old Li…
- An **anti-cheat system** for stealing attempts: escalating lines, the hidden achievement 「公园通缉犯」 at five, and a 「禁止偷棋」 sign at ten.
- A tea crisis, poke easter eggs, mental-attack lines, and a referee verdict ("判决：菜就多练") after three losses in a row.
- A skippable 14-beat **table-flip performance**.
- 32 achievements.

## 3. How each required feature is used

| Week | Feature | Implementation (file) |
|---|---|---|
| W7 | Scene, camera, renderer, loop, resize | **`main.js`**<br>· `WebGLRenderer` with ACES tone mapping and sRGB output<br>· `PerspectiveCamera`; on narrow or portrait screens the vertical FOV is derived from a fixed horizontal FOV, so the whole board stays visible<br>· `setAnimationLoop` with a clamped animation delta, while match clocks use real time<br>· resize updates aspect, FOV and pixel ratio<br>· the AI runs in a Web Worker with a watchdog and fallback, so the frame rate stays steady<br>· adaptive resolution<br>· zero per-frame garbage (Phase 7) |
| W8 | Materials, lights, shadows | **Materials:** PBR with generated colour, roughness and normal maps — lacquered wood, engraved board and piece faces, skin pores, knitted cotton.<br>**Uncle's torso:** one continuous mesh with the singlet painted into the same surface.<br>**Lights:** `HemisphereLight`, a shadow-casting `DirectionalLight` (sun or moon, PCF soft shadows, bias tuned against acne), lantern `PointLight`s, a neutral board key `SpotLight`, and image-based lighting from a PMREM environment.<br>**Per-level lighting presets** (`world/lighting.js`): the atmosphere is kept separate from the functional board light, and level changes blend smoothly. |
| W9 | Player control and camera | Mouse, keyboard and touch play (`game.js`); the free-hand mode (`handControl.js`); `OrbitControls` with keyboard orbit and zoom, view presets (player / top-down / cinematic), a follow camera and screen shake — both can be switched off in Settings (`cameraRig.js`). |
| W10 | Box3 collision | `physics.js`: every dynamic body has a `Box3` and collides with static `Box3` colliders (table, board, trays, ground) and with other bodies. Thrown objects are tested against Uncle's head `Box3` (BONK) and the pigeon's `Box3`. The free hand is clamped inside an area `Box3`. |
| W11 | Raycaster picking | `game.js`:<br>· `_pick()` — pieces, legal-move markers, an invisible board plane (snapped to the nearest intersection), Uncle, tea, pigeon, Old Li<br>· `_hoverPick()` — a light board-only pick for hover, run only when needed<br>Both reuse their arrays, so there is no per-frame garbage. |
| W12 | Physics | Projectile launch of captured pieces, `v = (Δx/T, (Δy − ½gT²)/T, Δz/T)`, with spin, restitution, friction and sleeping. Thrown objects keep the hand's velocity. Damped springs drive the head and belly. Slams make neighbouring pieces hop. The table flip turns every piece into a rigid body. Slow-motion time scale. |
| W13 | Texture, sound, HUD | **Textures:** every texture is drawn on a canvas.<br>**Sound:** every sound is synthesised with Web Audio — wood clack, slam, gong, pentatonic music and a tense level-5 theme. Volumes are set in Settings.<br>**HUD:** level, turn, AI state, timers, score, captures, situation bar, composure, move list in Chinese notation, a persistent check banner, and speech bubbles with subtitles. |
| W14 | States, difficulty, saved best | Menu → Continue / Play / Level select / Tutorial / How to play / Achievements / Settings / About → Play ⇄ Pause → Win / Lose / Draw (with a certificate on a win) → Next / Retry / Menu. Five levels with rising AI strength and clocks. Best score and other progress are saved in `localStorage`. |
| Theme | Heritage | **Rules engine:** faithful and perft-verified (44 / 1,920 / 79,666).<br>**Presentation:** traditional glyphs and notation (炮二平五), the river inscription, the park setting, the cattail fan, tea jar and 老头衫.<br>**About screen:** a bilingual "About this game" screen. |

**Characters and animation** (Phase 3)
- **Arms:** each arm is a two-bone IK chain. The elbow position is chosen to stay above the table and outside the body, and the pole is smoothed.
- **No rubber arm for Uncle:** he reaches every one of the 90 intersections by standing up, leaning (up to 75°) and turning, with no stretching — verified for all 90 points.
- **Grip socket:** pieces are bound to the hand's real grip point. A move runs in eleven steps: reach, descend, pinch, lift straight up, arc above the other pieces, check the hand is over the target, place, settle, release with an exact snap, recoil, retract.
- **Fan rig:** Shoulder → Elbow → Wrist → Hand → Grip Socket → Fan. The fanning phase is continuous, speed is smoothed, joints are limited and the behaviour changes with mood. The fan arm moves out of the way while Uncle reaches far.
- **State machine:** a 17-state animation state machine (`systems/animState.js`).

## 4. Interface and HCI

The interface style is minimal modern Chinese heritage: rice paper, cinnabar seals, ink, whitespace, SVG line icons and one language at a time (中文 / English).
- The design follows Nielsen's ten heuristics. The full mapping is in `docs/PHASE5_REPORT.md`.
- Destructive actions ask for confirmation, with focus starting on the safe option.
- Board markers differ by **shape**, not only colour.
- There is a 10-step interactive tutorial with Uncle as the tutor.
- Settings cover volumes, voice (turning it off stops speech at once), camera follow and shake, animation speed, reduced motion, language, graphics and high-contrast markers.
- On small screens the side panels become drawers. Touch targets are at least 44 px. ARIA labels and live regions are used throughout.

## 5. Screenshots

Lighting before and after, per level: `docs/screenshots/before_L1..5.jpg`, `after_L1..5.jpg`, and the side-by-side sheet `lighting_before_after.jpg`. _Add your own captures of the menu, level select, tutorial, check banner, table flip and certificate for the presentation._

## 6. Testing

`npm test` runs eight Node test suites:
- **rules:** perft
- **special:** special rules and notation
- **ai:** mate-in-one at every level, avoiding a mate, repetition, escaping check, time budget, self-play legality
- **logic:** scoring, clock, tweens
- **aiclient:** crash, hang and cancel handling
- **anim:** state machine
- **ui:** tutorial positions, i18n, settings
- **comedy:** dialogue priority, blame, anti-cheat, pokes

Browser end-to-end checks covered:
- Gameplay races: restarting while the AI thinks, pausing during the AI turn, a worker crash.
- The tutorial, played from start to finish.
- Confirmation dialogs, Continue and Settings.
- Responsive layouts at 375 × 812 and 768 × 1024.
- Comedy: the table flip and Skip, the level-5 entrance, the anti-cheat escalation.
- The full 90-intersection reach sweep and fan clearance.

Results are in `docs/FINAL_REPORT.md`. The production build (`npm run build` → `dist/`) must be run on your machine.

## 7. Asset credits

- **3D models** — the 14 kinds of pieces are GLB model files made by the author (`public/models/*.glb`), loaded with `GLTFLoader`. All other models are made by the author in code (Three.js primitives and procedural meshes).
- **Textures** — the wood grain and characters of the pieces are stored inside the GLB files. All others are generated with the Canvas 2D API.
- **Sound and music** — all synthesised at runtime with the Web Audio API.
- **Voice** — the browser's built-in SpeechSynthesis, if available. Subtitles are always shown.
- **Fonts** — system Chinese fonts (KaiTi / Songti / Noto Serif SC).
- **Libraries** — Three.js r170 (MIT), Vite (MIT).
