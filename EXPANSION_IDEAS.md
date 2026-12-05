# PartyCast — Master Expansion & Ideas List

> A living wishlist of 3D worlds, heroes, monsters, visual upgrades, and party-night extras for **PartyCast** (`C:\Projects\PartyCast`).  
> All listed 3D packs are **100% CC0 (Public Domain)** — free for family nights, social clips, and future commercial release (`partycast.gg`).

---

## 🎄 Priority Polish (Before Dec 19th Family Arrival)

- [ ] **🎙️ Living-Room Voice Commands (Push-to-Talk DM):** Tap a mic button on any phone to speak directly to the AI Dungeon Master (e.g. *"I search behind the throne!"* or *"I try to bribe the goblin with 10 gold"*).
- [x] **🎂 Secret 60th Birthday / Family Welcome 3D Skit:** A surprise custom 3D voiced cutscene in the `Promos & Skits` menu welcoming Bart (turning 60!), Mihwa, Teddy, Anna, Dylan, Chris, and Jacob.
- [x] **🎄 Kenney Holiday Kit Props:** Downloaded all 99 CC0 Kenney Holiday models (`public/models/holiday/`) — Christmas trees, snowmen, candy canes, gingerbread folk, nutcrackers, reindeer, sleighs, toy train & wrapped gifts — decking out Winterkeep, the 60th Birthday Skit, and *The Great Sugarplum Heist*!
- [ ] **🧪 4–5 Phone Couch-Coop Dress Rehearsal:** Full end-to-end test on real phones over LAN Wi-Fi + Chromecast to the living room TV (audio ducking, QR join, combat pace, save/resume).

---

## 🌍 Brand-New 3D Genres & Worlds (CC0 Quaternius & Kenney)

- [ ] **🌆 Modern & Neon Cyberpunk City** (`buildings_pack_3`, `street_pack`, `cyberpunk_pack`)  
  Skyscrapers, glowing neon signs, rain-slick alleys, streetlamps, cars, and rooftop boss arenas for heist or sci-fi noir campaigns.
- [ ] **🚀 Sci-Fi Space Station & Alien Planet** (`ultimate_space_pack`, `modular_sci_fi`)  
  Starships, docking bays, glowing alien crystals, laser turrets, and asteroid vistas.
- [ ] **🏰 Medieval Castle Town & Windmills** (`medieval_village_pack`)  
  Stone castle walls, spinning windmills, market stalls, cobblestone bridges, and town squares.
- [ ] **🏴‍☠️ Pirate Archipelago & Ship Deck** (expand `harbor` with `sail_ship.glb` & `viking_boat.glb`)  
  Fight on the rolling deck of a pirate galleon surrounded by ocean waves and sea monsters.

---

## ⚔️ More Heroes, Monsters & Companions

- [ ] **🔓 Shared-Skeleton Animation Unlock (14+ Animated Heroes):**  
  Retarget/share the 22-clip Quaternius rig onto the static-rig models already in `public/models/` (`witch.glb`, `king.glb`, `valkyrie.glb`, `adventurer_f.glb`, `farmer.glb`, `swat.glb`, `scifi_hero.glb`).
- [ ] **🚀 Animal Astronauts & 4 Giant Mechs** (`mech_pack`, `ultimate_space_pack`):  
  Playable sci-fi heroes and towering animated mech bosses (`mech_golem.glb` & `cyber_boss.glb` are already downloaded!).
- [ ] **🦖 Full Dinosaur Pack** (`dinosaurs_pack`):  
  Add `Stegosaurus`, `Apatosaurus`, and `Parasaurolophus` alongside the already-downloaded `trex.glb` and `triceratops.glb` for a *"Lost Valley"* campaign.
- [ ] **🦈 Deep Sea & Swamp Monsters** (`cute_fish_pack`, `easy_enemies_pack`):  
  `GoblinShark`, `Anglerfish`, `Piranha`, giant wasps, snakes, and sewer rats (some already in `public/models/`!).
- [ ] **🐕 Party Companion Pets** (`animals_pack`):  
  Adoptable sidekicks (`husky.glb`, `ShibaInu`, `Fox`, `Cat`) that follow the party in 3D, bark/celebrate on crits, and grant small passive buffs (e.g. `+10% Gold` or `+1 Initiative`).

---

## ✨ 3D Graphics & Visual "Juice"

- [ ] **🌌 Starry Sky Domes, Glowing Full Moon & Aurora Borealis:**  
  Animated northern lights shimmering over Winterkeep and starfields over outdoor night maps.
- [ ] **🌟 Post-Processing Bloom (`UnrealBloomPass`):**  
  Makes torches, lava, fireballs, healing auras, portal runes, and neon cyberpunk signs softly glow on the big TV.
- [ ] **⚡ Dramatic Spell VFX & Camera Juice:**  
  Sky-to-ground lightning bolts, glowing rotating ground runes under casters, floating damage/crit arcs, and subtle camera screen-shake on Nat 20s and boss slams.
- [x] **🎲 Live 3D Tumbling d20 Die:**  
  A chunky physical 3D d20 that bounces, tumbles, and lands face-up with the exact rolled number (`1–20`) across the TV stage!

---

## 🎮 Gameplay, Loot & Party Extras

- [ ] **🗡️ Visible 3D Weapon & Loot Upgrades:**  
  When a hero buys Runed Weapon Oil or finds a legendary sword/staff, swap or glow-enchant the actual 3D weapon in their hand.
- [ ] **🧪 Tactical Shop Throwables & Consumables:**  
  Smoke Bombs (party dodge), Fire Flasks (AoE splash), and Revival Scrolls (pick up a fallen teammate mid-boss).
- [ ] **🎬 30-Second 3D Comedy Webtoons / Skits (`skits/*.json`):**  
  Reusable JSON skit player right inside the TV `Promos / Skits` menu:
  - *Monster Monday Standup* (Goblin & Skeleton roasting the heroes)
  - *The Alpaca Boss Fight* (dead-serious epic boss intro for a tiny fluffy alpaca)
  - *Campfire Dad Jokes* (AI-generated 3D hero banter between acts)
- [ ] **🏆 Party Achievements & Post-Game Superlatives:**  
  Fun Jackbox-style awards at the end of a run (*"Most Dramatic Nat 1"*, *"Loot Goblin"*, *"Clutch Healer"*) saved to the Chronicle.

---

## 🚀 Future Commercial Readiness (`partycast.gg`)

- [ ] **🧠 Hybrid In-Browser WebGPU LLM (`webllm.js` from `MyNewsLens`):**  
  Add a live **DM Brain Selector** in the TV HUD to A/B test Local Qwen (`27B` / `9B` / `0.8B`) vs. **In-Browser WebGPU models** (`Gemma 3 1B` 711MB, `Llama 3.2 1B` 879MB, `Qwen3.5-2B` 2.2GB, `Llama 3.2 3B` 2.2GB, `Qwen3-4B` 3.4GB) — paving the way for a **zero-PC, single-phone AI DM**!
- [x] **🗣️ 100% Local Offline Neural TTS (Kokoro-82M):**  
  Apache 2.0 offline `kokoro-js` engine (`server/kokoro-tts.ts`) with 10 ensemble voices and automatic `edge-tts` warm-up fallback — PartyCast now runs 100% air-gapped offline!
- [ ] **📦 Community Campaign & Skit Importer:**  
  Drag-and-drop `.json` adventure cartridges and shareable custom worlds.
- [ ] **📱 Streamlined 1-Tap Phone Onboarding:**  
  Zero-friction QR join, custom hero portraits, and optional haptic buzz on a player's turn.
