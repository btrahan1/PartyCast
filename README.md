# PartyCast

**100% local, zero-cloud, Jackbox-style 3D AI Dungeon Master platform.**  
Players scan a QR code on the living-room TV with their phones, pick a 3D hero class, and play through voiced tabletop RPG campaigns narrated live by a local LLM and synthesized offline with Kokoro-82M neural TTS.

---

## Quick Start

```powershell
# First-time setup
npm install

# Build frontend (TypeScript check + Vite bundle -> dist/) and run Express + WebSocket server on :3000
npm start
```

Or use the Windows helper scripts:
- `.\Start-PartyCast.ps1` — builds if needed and starts the server on port `3000`
- `.\Stop-PartyCast.ps1` — stops the running PartyCast server

### URLs (Port `3000`)
- **TV Display (Host Screen):** `http://localhost:3000/tv` (or `http://<LAN-IP>:3000/tv`)
- **Phone Controller (Players):** `http://<LAN-IP>:3000/play` (QR code on TV links here automatically)
- **Dev / Bot Simulator:** `http://localhost:3000/dev`

### Build & Verification Commands
- `npm run build` — runs `tsc --noEmit && vite build` (always run after editing `src/` or HTML files; `server/index.ts` serves built assets from `dist/`)
- `npm run server` — runs `tsx server/index.ts` directly (for server-only changes)

---

## High-Level Architecture

```text
  [Phones: /play]  <── WebSocket (/ws) ──>  [Node/Express + WS Server: :3000]  <── WebSocket (/ws) ──>  [TV: /tv (Three.js 3D)]
                                                   │                │
                                                   │                ├── Local LLM (llama-server :8081)
                                                   │                │   OR In-Browser WebGPU (MLC WebLLM via TV RPC)
                                                   │                │
                                                   │                └── Offline Neural TTS (/api/tts)
                                                   │                    Kokoro-82M (kokoro-js, Apache 2.0)
                                                   │                    + edge-tts fallback during cold warm-up
                                                   ▼
                                         [campaigns/*.json]
```

- **Server-authoritative state:** `server/index.ts` owns the game state (lobby, exploration, combat turns, HP/XP/loot, spectator mode, AI DM requests, and audio narration synchronization) and broadcasts state snapshots to the TV and all connected phones over WebSocket.
- **TV client (`tv.html` + `src/tv/`):** Renders the live 3D Three.js stage, animated `.glb` heroes/enemies/props, dynamic battle camera, 3D tumbling d20 die, top-left live 3D active-turn portrait, subtitles, and voice playback queue. Also acts as the WebGPU LLM worker when an in-browser WebLLM brain is selected.
- **Phone client (`play.html` + `src/play/`):** Mobile-first controller with 3D hero preview, class selection, exploration voting/POI actions, combat targeting, per-hero `🤖 Auto` toggle, and `⚡ PRE-QUEUE` combat action pre-selection.

---

## Repository File Map

### Server (`server/`)
| File | Responsibility |
| :--- | :--- |
| `server/index.ts` | Express HTTP server, static serving (`dist/` + `public/`), WebSocket hub, game state machine (lobby/explore/combat/victory), Spectator/Movie Mode, Holiday & Birthday 3D Skit, `/api/tts`, `/api/llm/*`, and `/api/campaigns/*`. |
| `server/ai-dm.ts` | AI Dungeon Master prompt builder & LLM client. Supports local `llama-server` router (`http://127.0.0.1:8081`), WebGPU TV RPC (`llm.request` / `tv.llm_response`), Qwen `/no_think` + `<think>` stripping, and Gemma system-role merging. |
| `server/kokoro-tts.ts` | 100% offline neural TTS powered by `kokoro-js` (Kokoro-82M, Apache 2.0). Maps 10 ensemble voices (`dm`, `warrior`, `wizard`, `rogue`, `cleric`, `ranger`, `paladin`, `bard`, `boss`, `narrator`) and generates `.wav` audio locally. |
| `server/campaign-loader.ts` | Loads and validates official and generated campaign JSON files from `campaigns/`. |
| `server/skit-loader.ts` | Loads and validates data-driven skit JSON files from `skits/` (see [Creating Skits](#creating-skits-scripted-mini-movies)). |
| `server/skit-player.ts` | Generic skit interpreter — walks a skit's beats, fires director cues, swaps stages, and syncs action to TV narration. Replaces the old hard-coded skit methods. |
| `server/campaign.ts` | Campaign/scene/enemy runtime helpers and combat/encounter utilities. |
| `server/adventure-forge.ts` | AI Campaign Generator — creates custom multi-act campaign JSON files from a user prompt and saves them into `campaigns/`. |
| `server/bot-brain.ts` | AI decision logic for bot players, `🤖 Auto` heroes, and Spectator / Movie Mode (5 auto-playing bots). |
| `server/persistence.ts` | Local save/load persistence for campaigns and hero progression. |

### Shared Types & RPG Rules (`src/shared/`)
| File | Responsibility |
| :--- | :--- |
| `src/shared/types.ts` | Core TypeScript contracts shared across server, TV, and phone (`GameState`, `Hero`, `Enemy`, `Scene`, `StageLayout`, `PointOfInterest`, WebSocket message payloads). |
| `src/shared/skit-types.ts` | Data-driven skit contracts (`SkitCartridge`, `SkitBeat`, `SkitStage`, `SkitCastMember`, `SkitSummary`) consumed by `skit-loader.ts` / `skit-player.ts`. |
| `src/shared/classes.ts` | Hero class definitions, stats, abilities, cooldowns, and `.glb` model mappings. |
| `src/shared/progression.ts` | XP curves, leveling, gold, shop items, and stat scaling. |

### TV 3D Display (`tv.html`, `src/tv/`)
| File | Responsibility |
| :--- | :--- |
| `src/tv/tv-main.ts` | TV WebSocket client, UI overlay controller (Start Screen, Hybrid Brain Selector, Promos & Skits menu, narration/subtitle bar, narration-ID audio sync), and MLC WebLLM WebGPU worker queue. |
| `src/tv/tv-stage.ts` | Three.js 3D scene engine: 5 architectural stage layouts (`cozy_interior`, `chokepoint_deck`, `boss_dais`, `framed_wilds`, `village_square`), vertical grounding (`getFloorHeightAt(x, z)`), `.glb` loader, attacker→target battle camera, screen shake, spotlight beacon & spinning floor rune ring. |
| `src/tv/turn-portrait.ts` | Live front-facing 3D animated Hero/Boss portrait renderer inside the top-left Active Turn Spotlight Card. |
| `src/tv/dice-roller.ts` | Camera-locked 3D tumbling icosahedron d20 with engraved face numbers, exact landing rotation, Nat 20 gold spark burst, and Nat 1 wobble. |
| `src/tv/tv-audio.ts` | TV voice queue, `/api/tts` playback, ambient music/SFX, and `tv.audio_state` sync callbacks. |
| `src/tv/tv.css` | TV HUD layout, auto-hiding top host controls, turn card, subtitle bar, and responsive 1080p/4K styling. |

### Phone Controller (`play.html`, `src/play/`)
| File | Responsibility |
| :--- | :--- |
| `src/play/play-main.ts` | Phone WebSocket client, lobby join/class select, exploration actions, combat ability/target picker, `🤖 Auto` toggle (`player.set_autoplay`), and `⚡ PRE-QUEUE` combat pre-queueing. |
| `src/play/hero-preview.ts` | Lightweight 3D Three.js hero preview canvas on the phone character select screen. |
| `src/play/play.css` | Mobile-first touch UI styling. |

### Dev Simulator (`dev.html`, `src/dev/`)
- `src/dev/dev-main.ts` & `src/dev/dev.css` — multi-player browser test harness for simulating phones locally without physical devices.

### Campaigns, Skits & Static Assets
- `campaigns/` — Official handcrafted JSON campaigns (`01-winterkeep-star.json`, `02-obsidian-keep.json`, `03-goblin-invasion.json`, `04-tavern-crypt.json`, `05-valley-of-the-amber-fang.json`, `06-curse-of-deadmans-pier.json`, `08-great-sugarplum-heist.json`) plus AI-forged campaigns (`gen_*.json`).
- `skits/` — Data-driven scripted mini-movies (`teddy-snowman-quest.json`, `holiday-birthday.json`, `promo-overview.json`, `promo-horde.json`). Drop a new `.json` file here and restart to add it to the TV's "📺 Promos & Skits" menu — no code changes required. See [Creating Skits](#creating-skits-scripted-mini-movies).
- `public/models/` — Self-contained local `.glb` 3D assets (heroes, monsters, dinosaurs, pirate ships, and 99 CC0 Kenney Holiday Kit models in `public/models/holiday/` + `public/models/holiday/Textures/colormap.png`).
- `public/audio/` — Local ambient tracks and SFX.
- `public/js/webllm.js` — Vendored MLC WebLLM (`v0.2.87`) for offline in-browser WebGPU inference.

---

## Important Engineering Gotchas (Read Before Editing)

1. **Always run `npm run build` after editing `src/` or `.html` files:** The Express server serves the compiled Vite bundle from `dist/`, not raw `src/` files.
2. **Audio/Turn Synchronization:** Combat turns and Spectator ticks wait on `narrationId` completion reported by the TV (`tv.audio_state`) so the AI DM voice never falls behind fast turns.
3. **Kenney Holiday Kit Textures:** All `.glb` files in `public/models/holiday/` reference `Textures/colormap.png` relative to their folder — keep `public/models/holiday/Textures/colormap.png` intact or holiday props render pure white.
4. **Kokoro-82M TTS Path Resolution:** `kokoro-js` resolves voice `.bin` files relative to its module directory — always import `server/kokoro-tts.ts` from a real module file (not `node -e` inline eval).
5. **100% Offline Requirement:** PartyCast is designed to run on LAN Wi-Fi with **zero internet access** (e.g., living-room hotspot or cruise ship). Avoid adding runtime CDN dependencies; vendor any new browser libraries into `public/` or bundle via Vite.
6. **PowerShell Scripts:** Keep `Start-PartyCast.ps1` and `Stop-PartyCast.ps1` pure ASCII and Windows PowerShell 5.1 compatible (no `&&`/`||`).

---

## Creating Skits (Scripted Mini-Movies)

A **skit** is a data-driven "mini-movie" — a scripted, non-interactive sequence that plays on the TV stage (a promo commercial, a holiday greeting, a birthday special, or a custom short like *Teddy's Snowman Quest*). Skits are **pure JSON**: no TypeScript, no rebuild of game logic. The server's `SkitPlayer` (`server/skit-player.ts`) interprets them and drives the TV, reusing the exact same director-cue + narration-sync machinery as live gameplay.

### How skits are loaded
- Every `*.json` file in `skits/` is loaded at server start by `server/skit-loader.ts` (invalid files are skipped with a console warning, never fatal).
- Each skit's `menuLabel` appears in the TV's **"📺 Promos & Skits ▾"** dropdown (both the top bar and the lobby). The menu is built dynamically from `state.availableSkits` — **adding a skit requires no `tv.html` or type changes**.
- **To add a skit:** drop a new `.json` file into `skits/` and restart the server (`.\Stop-PartyCast.ps1` then `.\Start-PartyCast.ps1`, or `npm run server`). Skits are also refreshed by the `host.reload_campaigns` message.

### File layout
```
skits/
  teddy-snowman-quest.json   ← a 3-stage custom mini-movie (best template to copy)
  holiday-birthday.json      ← single-stage, multi-character greeting
  promo-overview.json        ← campaign-stage references + combat + staggered actions
  promo-horde.json           ← monster marches via state.enemies + travel cues
```

### Top-level schema
| Field | Type | Required | Notes |
| :--- | :--- | :--- | :--- |
| `id` | string | ✅ | Unique kebab-case ID (also the `host.play_promo` key). |
| `menuLabel` | string | ✅ | Text shown in the TV dropdown (emoji welcome). |
| `title` | string | ✅ | Skit title. |
| `description` | string | — | Short blurb. |
| `cast` | array | ✅ | Characters (see below). |
| `stages` | object | — | Named inline stage definitions a beat can reference by key. |
| `beats` | array | ✅ | Ordered list of beats (the "script"). |

### Cast members
Two kinds — heroes get a full `PlayerState` (animations, party HUD); raw models are stage props/monsters spawned via `temp.spawn`:
```jsonc
{ "id": "teddy_hero", "name": "Sir Teddy the Brave", "classId": "knight",
  "level": 6, "x": 0, "z": 3.2 }                       // hero (classId -> HERO_CLASSES stats)
{ "id": "snowman_king", "name": "The Snowman King",
  "modelUrl": "/models/holiday/snowman.glb", "weaponUrl": "/models/holiday/snowman-hat.glb",
  "height": 4.6, "color": "#e0f2fe" }                  // raw model (no classId)
```
Optional hero fields: `level`, `xp`, `xpToNext`, `gold`, `potions`, `x`, `z`. Optional model fields: `weaponUrl`, `height`, `color`, `facing`.

### Stages
A beat's `stage` is either:
1. **A key** into the skit's `stages` object (inline, self-contained), or
2. **A campaign reference** `{ "campaign": "<campaign-id>", "scene": <index> }` (negative index counts from the end, e.g. `-1` = last scene).

Inline stage shape (a `SceneConfig` without POIs):
```jsonc
"stages": {
  "forest": {
    "id": "teddy_snowy_forest",          // unique — the TV rebuilds the stage when this changes
    "title": "Sir Teddy & the Snowy Woods",
    "subtitle": "Fresh snow blankets the whispering pines...",
    "biome": "forest",                    // tavern|tavern_interior|courtyard|crypt|forest|harbor|mine|autumn|library|candy|treasure
    "weather": "snow",                    // snow|embers|fireflies|none
    "groundColor": "#dbe7f4",
    "fogColor": "#16283e",
    "props": [ { "id": "tf_tree1", "modelUrl": "/models/holiday/tree-snow-a.glb", "x": -8.5, "z": -6.5, "scale": 2.6 } ]
  }
}
```
> **Stage layout is auto-derived from the biome/scene id** by the TV (`src/tv/tv-stage.ts`): a scene whose `id` matches `/boss|throne|ossuary|vault|sanctum|lair/i` (or `stageTier: 4`) gets the elevated `boss_dais` layout; `forest`/`autumn`/`crypt`/`candy` biomes get `framed_wilds`; everything else gets `village_square`. Name the boss stage's `id` with "boss" in it to get the dais automatically.

### Beats — the script
Each beat fires cues, speaks narration, then waits before the next beat:
```jsonc
{
  "stage": "village",                                  // optional: stage key or { campaign, scene }
  "phase": "combat",                                   // optional: explore|combat|victory
  "enemies": [ { "id": "g1", "name": "Goblin", "modelUrl": "/models/creatures/goblin.glb", "hp": 20 } ],  // optional: replaces state.enemies
  "cues": [ { "type": "camera.move", "x": 0, "y": 3, "z": 9, "lookX": 0, "lookY": 2, "lookZ": -4, "speed": 1.2 } ],  // fire at beat start
  "actions": [                                         // optional: staggered bursts during the beat
    { "delayMs": 2400, "cues": [ ... ], "stage": "boss", "enemies": [ ... ] }
  ],
  "narration": { "speaker": "Dungeon Master", "text": "Once upon a time..." },
  "wait": "speech",                                    // "speech" (default) | "timer" | "none"
  "waitMs": 600,                                       // pause after the wait completes
  "end": true                                          // optional: end the skit after this beat (defaults to true on the last beat)
}
```

**⚠️ The sync rule (read this!):** `"wait": "speech"` is the default and is almost always what you want. It fires the beat's cues, lets the narration speak, and **holds the next beat until the TV reports it finished speaking** (`tv.audio_state`). This keeps action locked to dialogue — the same mechanism live gameplay uses. Only use `"wait": "timer"` (with `waitMs`) for action-only beats with no narration, and `"wait": "none"` to chain instantly. **Never** rely on a fixed timer to time an action against a long narration line — that's exactly how the original hard-coded skits desynced (the snowman died ~30s before the final line). If an action must land on a specific word, put it in its own beat *after* the narration beat.

### Director cues
Cues are the `DirectorCue` objects from `src/shared/types.ts`. Common ones:
| Cue | Purpose | Key fields |
| :--- | :--- | :--- |
| `cutscene.start` | Begin the cinematic (title card + letterbox) | `value` (subtitle), `title` |
| `cutscene.title` | Update the on-screen title card | `value`, `title` |
| `cutscene.end` | End the cinematic | — |
| `music.mood` | Change background music | `value`: `tavern`\|`travel`\|`boss`\|`victory` |
| `camera.move` | Move the camera | `x,y,z`, `lookX,lookY,lookZ`, `speed` |
| `camera.orbit` | Orbit around a point | `lookX,lookY,lookZ`, `y`, `radius`, `startAngle`, `endAngle`, `duration` |
| `actor.cheer` | Play a cheer animation | `actorId` (omit = all players) |
| `actor.attack` | Play an attack animation | `actorId`, `targetId`, `anim` |
| `actor.hit` | Play a hit reaction | `actorId` |
| `actor.death` | Topple an actor (death burst) | `actorId` |
| `fx.heal` | Sparkle burst on an actor | `targetId`, `color` |
| `fx.projectile` | Fire a projectile | `actorId`, `targetId` (or `lookX/lookZ`), `fx`: `fire`\|`frost`\|`holy`\|`slash`\|`arrow` |
| `damage.pop` | Floating combat text | `targetId`, `value` (use `DOWNED!`/`CRIT` to trigger screen shake), `color` |
| `temp.spawn` | Spawn a prop/monster actor | `actorId`, `value` (name), `modelUrl`, `weaponUrl`, `x`, `z`, `height`, `color` |
| `temp.despawn` | Remove a spawned actor | `actorId` |
| `sfx.play` | Play a sound effect | `sfx` (see list below) |
| `travel.start` / `travel.end` | Travel montage transition | `travelStyle`, `travelActors` |

**Useful attack animations:** `1H_Melee_Attack_Chop`, `2H_Melee_Attack_Spin`, `Dualwield_Melee_Attack_Chop`, `2H_Ranged_Shoot`, `Spellcast_Shoot`, `Spellcast_Raise`.

### Available SFX (`public/audio/sfx/`)
`buff_apply`, `cast_fire`, `cast_frost`, `combat_block`, `combat_parry`, `foot_stone`, `heal_impact`, `impact_bone`, `impact_fire`, `impact_flesh`, `impact_frost`, `impact_metal`, `melee_swing_blade`, `melee_swing_heavy`, `melee_swing_light`, `mob_undead_aggro`, `mob_undead_attack`, `mob_undead_death`, `player_hurt`, `proj_fire`, `proj_frost`.

### Voices & speaker mapping
Narration `speaker` strings are mapped to TTS voices **server-side** by substring match in the `/api/tts` handler (`server/index.ts`). Keep speaker names consistent with these keywords to get the right voice:
- **villain:** names containing `malakor`, `vaelor`, `lich`, `lord`, `boss`, `snarltooth`, `krag`, `warchief`, `baron`, `phantom`, `demon`, `oracle`, `statue`, `sphinx`
- **hero_knight:** `gareth` · **hero_mage:** `lyra` · **hero_paladin:** `clara` · **hero_barbarian:** `bjorn` · **hero_bard:** `bard`
- **innkeeper:** `barnaby`, `torin`, `barkeep`, `rowan`, `maren`, `innkeeper`, `merchant`, `peddler`, `quartermaster`
- **default:** `sage` (the narrator). Use `"Dungeon Master"` for narration.

> To give a new character a specific voice, either name them with one of the keywords above or extend the mapping in the `/api/tts` handler.

### 3D models
All models live under `public/models/` and are referenced by absolute URL (e.g. `/models/holiday/snowman.glb`). Useful sets:
- **Holiday kit** (`/models/holiday/`): `snowman.glb`, `snowman-hat.glb`, `candy-cane-red.glb`, `candy-cane-green.glb`, `present-a-cube.glb`, `present-b-cube.glb`, `present-a-round.glb`, `present-b-round.glb`, `present-a-rectangle.glb`, `tree.glb`, `tree-snow-a/b/c.glb`, `tree-decorated.glb`, `tree-decorated-snow.glb`, `sled.glb`, `sled-long.glb`, `reindeer.glb`, `gingerbread-man.glb`, `lights-colored.glb`, `festivus-pole.glb`, `cabin-wall-roof.glb`, `sock-red-cane.glb`, `snow-pile.glb`, `snowflake-a.glb`, `lantern.glb`.
- **Creatures** (`/models/creatures/`): `goblin.glb`, `orc.glb`, `orcenemy.glb`, `wolf.glb`, `wild_boar.glb`, `spider.glb`, `demon.glb`, `dragonevolved.glb`, `giant.glb`, `yeti.glb`, `ghost.glb`.
- **Heroes** (`/models/chars/players/`): `knight.glb`, `mage.glb`, `rogue.glb`, `paladin.glb`, `barbarian.glb`, `ranger.glb`, `king.glb`, `adventurer_f.glb`, etc.
- **Enemies** (`/models/chars/enemies/`): `skeleton_warrior.glb`, `skeleton_golem.glb`, `necromancer.glb`, etc.

> **Holiday texture gotcha:** every `.glb` in `public/models/holiday/` references `Textures/colormap.png` relative to its folder. Keep `public/models/holiday/Textures/colormap.png` intact or holiday props render pure white.

### Minimal working example
```json
{
  "id": "my-custom-skit",
  "menuLabel": "🌟 My Custom Skit!",
  "title": "My Custom Skit",
  "cast": [
    { "id": "hero1", "name": "Sir Gareth", "classId": "knight", "x": 0, "z": 3.5 }
  ],
  "beats": [
    {
      "stage": { "campaign": "winterkeep-star", "scene": 0 },
      "cues": [
        { "type": "cutscene.start", "value": "MY SKIT", "title": "A PARTYCAST SHORT" },
        { "type": "music.mood", "value": "tavern" },
        { "type": "camera.move", "x": -9, "y": 9, "z": 12, "lookX": 0, "lookY": 1.8, "lookZ": 1.5, "speed": 0.85 }
      ],
      "narration": { "speaker": "Dungeon Master", "text": "Once upon a time, in a land far away..." },
      "wait": "speech",
      "waitMs": 600
    },
    {
      "cues": [
        { "type": "actor.cheer", "actorId": "hero1" },
        { "type": "sfx.play", "sfx": "buff_apply" },
        { "type": "cutscene.title", "value": "THE END!", "title": "🎉 HOORAY! 🎉" }
      ],
      "narration": { "speaker": "Dungeon Master", "text": "And they all lived happily ever after!" },
      "wait": "speech",
      "waitMs": 1500
    }
  ]
}
```

### Validating & testing a skit
1. **JSON syntax:** the loader skips malformed files with a `[SkitLoader] Skipping invalid skit ...` console warning — check the server console after restart.
2. **Quick structural check** (no server needed):
   ```powershell
   node -e "const s=require('./skits/my-custom-skit.json'); console.log('id:', s.id, '| beats:', s.beats.length)"
   ```
3. **Live test:** restart the server, hard-refresh the TV (`Ctrl+F5`), and pick the skit from **📺 Promos & Skits ▾**. The skip button (🚫) cancels a skit at any time and restores the previous game state.
4. Skits are **non-destructive** — they snapshot the live game (`promoBackup`) before playing and restore it afterward, so they never disrupt an active session.

### Skit gotchas
- **One narration line per beat.** The TV only speaks the *latest* narration entry; two `addLog`s in one beat means the first is skipped. Split multi-line dialogue across beats.
- **`actorId`s must exist.** A cue referencing an `actorId` that was never spawned (via cast `temp.spawn` or a `temp.spawn` cue) is silently ignored.
- **Stage `id` uniqueness.** The TV rebuilds the stage only when `activeCampaignId:scene.id` changes — give each inline stage a unique `id`.
- **Angles are radians.** `camera.orbit` `startAngle`/`endAngle` are radians (e.g. `Math.PI - 0.85 ≈ 2.29`).
- **Restart required.** Skit JSON is read at server start; there's no hot-reload yet. Restart after adding/editing a skit file.

---

## Additional Docs
- [`DESIGN_BLUEPRINT.md`](DESIGN_BLUEPRINT.md) — Original system design
- [`ROADMAP.md`](ROADMAP.md) — Milestone checklist
- [`EXPANSION_IDEAS.md`](EXPANSION_IDEAS.md) — Backlog of planned enhancements
- [`CAMPAIGN_IDEAS.md`](CAMPAIGN_IDEAS.md) — Ideas for new campaigns
