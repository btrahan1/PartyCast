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
| `server/campaign.ts` | Campaign/scene/enemy runtime helpers and combat/encounter utilities. |
| `server/adventure-forge.ts` | AI Campaign Generator — creates custom multi-act campaign JSON files from a user prompt and saves them into `campaigns/`. |
| `server/bot-brain.ts` | AI decision logic for bot players, `🤖 Auto` heroes, and Spectator / Movie Mode (5 auto-playing bots). |
| `server/persistence.ts` | Local save/load persistence for campaigns and hero progression. |

### Shared Types & RPG Rules (`src/shared/`)
| File | Responsibility |
| :--- | :--- |
| `src/shared/types.ts` | Core TypeScript contracts shared across server, TV, and phone (`GameState`, `Hero`, `Enemy`, `Scene`, `StageLayout`, `PointOfInterest`, WebSocket message payloads). |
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

### Campaigns & Static Assets
- `campaigns/` — Official handcrafted JSON campaigns (`01-winterkeep-star.json`, `02-obsidian-keep.json`, `03-goblin-invasion.json`, `04-tavern-crypt.json`, `05-valley-of-the-amber-fang.json`, `06-curse-of-deadmans-pier.json`, `08-great-sugarplum-heist.json`) plus AI-forged campaigns (`gen_*.json`).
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

## Additional Docs
- [`DESIGN_BLUEPRINT.md`](DESIGN_BLUEPRINT.md) — Original system design
- [`ROADMAP.md`](ROADMAP.md) — Milestone checklist
- [`EXPANSION_IDEAS.md`](EXPANSION_IDEAS.md) — Backlog of planned enhancements
- [`CAMPAIGN_IDEAS.md`](CAMPAIGN_IDEAS.md) — Ideas for new campaigns
