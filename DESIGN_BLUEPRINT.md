# 🎄 Holiday Campaign: Family AI Dungeon Master

> [!IMPORTANT]
> **Core Concept ("Jackbox meets D&D"):** A zero-friction, living-room tabletop RPG hosted on your GMKTec Strix Halo over local Wi-Fi. **Eyes stay up on the big-screen TV** where the entire 3D party, Points of Interest, and battles unfold—while **phones act as personal character sheets and tactical command decks** (no fiddly touch joysticks!).

---

## 🎲 Dual-Screen Architecture

```mermaid
flowchart TD
    subgraph Host["Host Station (GMKTec / Laptop -> Living Room TV)"]
        DM["🤖 AI Dungeon Master Brain (Local Qwen 27B, Port 8081)"]
        TV["📺 Big Screen TV: Shared 3D Stage & Battle Arena"]
        Engine["🎬 RPGDungeonCrawler Director Engine (Actors, CameraRig, FX, Audio)"]
        WS["⚡ Local WebSocket & Web Server (Wi-Fi LAN)"]
    end

    subgraph Phones["Family Phones (PWA Party Client — Zero App Store Install)"]
        P1["📱 Knight Sheet & Combat Deck"]
        P2["📱 Mage Sheet & Spellbook"]
        P3["📱 Rogue Sheet & Skills"]
        P4["📱 Cleric / Ranger Sheet"]
    end

    Phones <== "Real-Time State Sync (Actions, Votes, Rolls)" ==> WS
    WS <--> DM
    DM -- "Narration + Director Cues (JSON)" --> Engine
    Engine --> TV
```

---

## 📱 Screen 1: The Party Clients (Mobile PWA)

Built as a **Progressive Web App (PWA)** so it feels like a native mobile app with zero App Store downloads—designed to be played one-handed while holding a drink, grabbing snacks, and chatting.

- **Instant QR Join & PWA Polish:**
  - Scan a QR code on the TV to open immediately in Safari (iOS) or Chrome (Android), with optional **"Add to Home Screen"** standalone launch (`manifest.webmanifest`, `display: "standalone"`, `apple-mobile-web-app-capable`).
  - **Couch-Proof Mobile UX:** Disabled accidental pull-to-refresh (`overscroll-behavior: none`), safe-area notch padding, automatic WebSocket session resume if a phone screen locks and wakes back up, and haptic vibration when it's your turn.
  - **LAN Graceful Fallback:** Works seamlessly over plain local Wi-Fi HTTP (zero scary SSL cert warnings for family phones) while supporting full Service Worker caching when served over HTTPS/localhost.
- **Character Sheet View (Always Available):**
  - Hero Name, Class, Portrait, HP / Mana bars, AC, Stats (`STR, DEX, INT, WIS, CHA`), Inventory, and Active Buffs.
- **Exploration Controls (Out of Combat):**
  - **Point-of-Interest (POI) Voting:** Tap which glowing POI on the TV screen you want the party to investigate next.
  - **Custom Roleplay / Action Input:** Type (or use phone voice-to-text) classic D&D ideas (*"I check the chest for traps before Uncle Bob opens it"*).
  - **Skill Check Prompts:** When the DM calls for a check, a giant **`🎲 Roll Stealth (+5)`** button pops up on that player's phone.
- **Tactical Combat Controls (On Your Turn):**
  - Your phone vibrates/highlights when it's your turn in the initiative order.
  - **Action Deck:** Big thumb-friendly cards for **Basic Attack**, **Class Skills**, **Spells** (with mana/slot badges), **Items/Potions**, or **✨ Improvise Action**.
  - **Target Picker:** Tap which enemy (or ally for heals) you're targeting.
  - **Roll Button:** Tap **`🎲 ROLL d20`**—the result blasts dramatically onto the TV screen!
- **Secret DM Whispers:** Private alerts sent only to one phone (*"With your high Perception, you spot a skeleton hiding behind the pillar—tell the party or ambush it!"*).

---

## 📺 Screen 2: The Dungeon Master (Full-Screen TV Web App)

Runs as a **1080p/4K Full-Screen Web App** (`F11` / 1-click Fullscreen button) on the GMKTec or laptop hooked up to your living room TV, powered directly by your existing **`RPGDungeonCrawler` Director Engine** (`DirectorActor`, `CameraRig`, `ActiveFxProjectile`, `DirectorAudioManager`, and Kenney 3D assets).

- **Entire Party Visible Together:** All players' 3D heroes (equipped with their weapons and shields) stand, travel, emote, and fight together on screen.
- **Points of Interest (POIs):** Glowing, labeled markers float over interactive objects in the 3D scene (*"A. Cracked Sarcophagus"*, *"B. Iron Portcullis"*, *"C. Shady Goblin Merchant"*).
- **Automated Party Movement:** When the party picks a POI, the 3D characters walk there automatically in formation while the camera pans cinematically—zero manual steering required.
- **Cinematic Encounter Playback:**
  - When a player taps `🔥 Fireball` or `⚔️ Heavy Cleave` on their phone, the TV immediately runs the Director cues: camera cuts to the hero, animation plays, projectiles arc across the room, sword/spell SFX triggers, floating damage numbers pop, and enemies react or fall.
- **Tabletop HUD Overlay:**
  - Top bar: **Initiative Turn Tracker** & Party HP portraits.
  - Center callout: **Giant Dice Roll Banner** (`NAT 20! CRITICAL HIT!` or `NAT 1! FUMBLE!`).
  - Bottom ticker: **AI Dungeon Master Narration** (punchy, witty 1–2 sentence descriptions + optional local TTS voice).

---

## 🔄 The Gameplay Loop

### Phase 1: Exploration & Choice
1. TV renders the current 3D room/zone with 3–4 Points of Interest and DM intro narration.
2. Family debates out loud on the couch and votes on a POI (or submits a custom action) from their phones.
3. Party walks to the chosen POI on TV; AI DM resolves skill checks, dialogue, traps, loot, or triggers an ambush.

### Phase 2: Turn-Based Encounter
1. Initiative is rolled automatically; TV shifts into Battle Arena camera and spawns 3D enemies.
2. **Player Turns:** Active player's phone lights up ➔ selects Attack / Skill / Spell + Target ➔ rolls d20 ➔ TV plays out the 3D animation, FX, sound, and DM play-by-play.
3. **Enemy Turns:** AI DM decides enemy tactics and plays their 3D attacks on the TV while damaged players' phones flash red.
4. **Victory & Loot:** Chest spawns, XP/loot cards are pushed to players' phones, and the TV returns to Exploration Mode.

---

## 🛠️ Technical Foundation (100% Local on GMKTec Strix Halo)

- **AI Dungeon Master Brain:** Local **Qwen 27B Reasoning** (`llama-server.exe` on port `8081`, 128 GB unified memory) outputting structured JSON (`narration`, `directorCues`, `stateUpdates`, `requestedRolls`, `nextPOIs`).
- **3D Renderer & Director:** Reuses `src/director/` and `public/models/` + `public/audio/` from **RPGDungeonCrawler**.
- **Multiplayer Sync Server:** Lightweight Node.js / Fastify WebSocket server hosting the `/tv` route (Big Screen), `/play` route (Mobile Controller), and `/dev` route (5-Phone Test Simulator) on local Wi-Fi with automatic QR code generation.
- **Optional Voice:** Local TTS (Windows SAPI / Kokoro / Piper) so the DM speaks aloud through the TV speakers.

---

## 🧪 Built-In Testing: The 5-Phone Simulator Workbench (`/dev`)

To make sure Christmas night runs flawlessly with zero awkward bugs, we will build a dedicated **Dev Simulator** route right into the app:

- **Split-Screen Workbench:** Displays the live **Big Screen TV (`/tv`)** alongside **up to 5 interactive phone-sized frames** (`/play?sim=1` … `/play?sim=5`) on one monitor.
- **Isolated Sessions:** Uses per-tab `sessionStorage` / query IDs instead of shared `localStorage`, so all 5 simulated phones maintain completely independent WebSocket connections, character sheets, secret whispers, and turn states.
- **1-Click "Fill Party" & Reconnect Tests:** Instantly spawn a full 5-player party (Knight, Mage, Rogue, Cleric, Ranger), simulate a phone locking/reconnecting mid-combat, and verify every edge case before the family arrives.
- **Optional Bot Toggle:** Let simulated phones auto-vote or auto-roll during stress tests so you can playtest a 5-person encounter solo in minutes.

---

## 📋 Implementation Milestones

- [ ] **Milestone 1: Lobby, WebSocket Sync Hub & 5-Phone Simulator (`/dev`)**
  - Host server with QR code on TV (`/tv`), mobile join screen (`/play`), and the `/dev` 5-phone split-screen test harness where up to 5 players pick their name & class and immediately spawn their 3D heroes on the TV.
- [ ] **Milestone 2: Phone Command Deck & Dice Roller**
  - Mobile character sheet UI with HP/Mana, Skill/Spell cards, Target picker, POI voting, Custom Action box, and animated d20 roll button.
- [ ] **Milestone 3: Live Director Engine Bridge (TV Stage)**
  - Wire WebSocket events directly into `DirectorActor`, `CameraRig`, `ActiveFxProjectile`, and `DirectorAudioManager` so phone actions immediately trigger 3D animations, spells, and combat FX on the TV.
- [ ] **Milestone 4: Qwen 27B AI Dungeon Master Brain**
  - Structured JSON prompt loop that tracks party state, resolves creative player actions, narrates combat with holiday wit, and generates dynamic POIs and encounters.
- [ ] **Milestone 5: The Christmas One-Shot Campaign & Plug-and-Play Cartridges**
  - Build and playtest festive & fantasy JSON cartridges (`campaigns/*.json`) ready for couch co-op fun.
- [ ] **Milestone 6 (Future Showstopper): Collaborative "Create an Adventure" On The Fly**
  - Party gathers in the Lobby and taps **Create an Adventure**; every player types or speaks wild adventure ideas (villains, settings, twists, loot) from their phones onto a live TV Idea Board; local Qwen 27B weaves every player's ideas into a complete playable `.json` Campaign Cartridge (with verified 3D models & custom Opening Cutscene) and launches it immediately!
