# 🗺️ PartyCast Feature Roadmap & Backlog

## 🌟 Signature Upcoming Feature: Collaborative "Create an Adventure" (Party-Built Campaigns On The Fly!)
> **Concept:** Instead of picking a pre-made cartridge, the whole couch collaborates to invent a brand-new 3D adventure in 60 seconds!

### How It Works:
1. **Lobby Trigger:** Host clicks **`✨ Create an Adventure`** on the TV Lobby screen.
2. **Phone "Story Spark" Brainstorm:** Every connected phone switches to an idea pitch screen (supporting **both typing AND 🎙️ phone voice-to-text**):
   - *"Pitch a Villain, Setting, Twist, or Treasure!"*
   - Example: Dad pitches *"A grumpy Yeti who stole all the apple pies"*, Mom pitches *"A firefly forest with giant red mushrooms"*, Jake pitches *"A dragon boss at the end!"*
3. **Live TV Idea Board:** Each family member's idea floats onto the living room TV as a glowing Story Spark card while everyone laughs and adds more sparks.
4. **AI Cartridge Forge (Local Qwen 27B / WebGPU):**
   - Host taps **`🪄 Forge Our Adventure!`**.
   - The LLM receives all player sparks + our verified 3D Asset Manifest (`goblin.glb`, `yeti.glb`, `dragonevolved.glb`, `wolf.glb`, `wild_boar.glb`, `spider.glb`, `giant.glb`, `ghost.glb`, `demon.glb`, `orcenemy.glb`, `necromancer.glb`, `inn.glb`, `bell_tower.glb`, `oak_*`, `pine_*`, `gems_chest.glb`, etc.).
   - Qwen generates a complete, schema-validated **`CampaignCartridge` JSON** (3 Acts, custom Opening Cutscene & villain speech, custom NPC dialogue + secret phone whispers referencing the family's prompts, balanced encounters, and victory epilogue!).
5. **Instant Play & Permanent Save:** Saves directly into `C:\Projects\PartyCast\campaigns\` so it stays on your Cartridge Shelf forever, and launches straight into its custom **Opening Cutscene**!

---

## 🎯 Other Queued Upgrades
- [ ] **🎙️ Voice Commands for Players & DM:** Let players speak directly from their phones or living room mic (*"Zoom in on that chest!"*, *"Let's talk to Innkeeper Maren!"*, *"Cast Fireball at the Necromancer!"*) to drive the camera, POIs, and combat hands-free!
- [ ] **🏆 End-of-Campaign Awards Ceremony:** Track live stats all game (*Biggest Crit, Most Damage, Most Nat 1 Fumbles, Team Healer, Richest Looter*) and celebrate on the Victory screen!
- [ ] **🎲 Interactive Phone Skill Checks & Equippable Loot:** DM pushes giant `🎲 Roll Stealth (+5)` cards to a specific phone for traps/locks/persuasion, plus mid-quest weapon upgrades!
- [ ] **🎵 Dynamic Background Music & Volume Mixer:** Subtle cozy tavern lute / woodland ambiance / epic boss music that automatically ducks under the Deep Sage narrator voice.
- [ ] **🚀 1-Click `Start-PartyCast` Desktop Launcher:** Launches `llama-server` (Qwen 27B) + `PartyCast` server + Chrome TV view with one double-click for Dec 21st!
- [ ] **🌍 Remote Party Mode & Public Tavern (Post-Holiday V2):** Phone dual-view (Command Deck ⇄ 3D Action Cam) + 4-letter Room Codes + In-browser `kokoro-js` commercial neural TTS.
