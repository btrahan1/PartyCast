import fs from 'fs';
import path from 'path';
import type {
  AdventureLength,
  CampaignCartridge,
  CampaignSummary,
  EnemyState,
  EnemyTemplate,
  SceneConfig,
  TravelStyle
} from '../src/shared/types';

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

function renumberActTitle(title: string, actIdx: number): string {
  const num = ROMAN[actIdx] || String(actIdx + 1);
  if (/^Act\s+[IVX0-9]+:/i.test(title)) {
    return title.replace(/^Act\s+[IVX0-9]+:/i, `Act ${num}:`);
  }
  return `Act ${num}: ${title}`;
}

function getThemeProfile(cartridge: CampaignCartridge): {
  stage2Title: string;
  stage2Subtitle: string;
  stage2Biome: SceneConfig['biome'];
  stage2Weather: SceneConfig['weather'];
  stage2Travel: TravelStyle;
  stage2TravelNarration: string;
  stage2Ground: string;
  stage2Fog: string;
  stage2ChampionName: string;
  stage2ChampionModel: string;
  stage2ChampionWeapon?: string;
  stage2MinionName: string;
  stage2MinionModel: string;
  stage2MinionWeapon?: string;
  stage2Fx: 'fire' | 'frost' | 'none';
  stage3Title: string;
  stage3Subtitle: string;
  stage3Biome: SceneConfig['biome'];
  stage3Weather: SceneConfig['weather'];
  stage3Travel: TravelStyle;
  stage3TravelNarration: string;
  stage3Ground: string;
  stage3Fog: string;
  stage3ChampionName: string;
  stage3ChampionModel: string;
  stage3ChampionWeapon?: string;
  stage3Fx: 'fire' | 'frost' | 'none';
  shopKeeperName: string;
} {
  const id = cartridge.id.toLowerCase();

  if (id.includes('goblin') || cartridge.scenes.some((s) => s.biome === 'forest')) {
    return {
      stage2Title: 'Briarwood Ravine',
      stage2Subtitle: 'Thorny oaks overhang a goblin checkpoint guarding the deeper forest trail.',
      stage2Biome: 'forest',
      stage2Weather: 'fireflies',
      stage2Travel: 'forest',
      stage2TravelNarration: 'The woodland path narrows beneath twisted oaks as distant goblin horns echo through Briarwood Ravine.',
      stage2Ground: '#29482e',
      stage2Fog: '#102119',
      stage2ChampionName: 'Goblin Beastmaster',
      stage2ChampionModel: '/models/creatures/orcenemy.glb',
      stage2MinionName: 'Timber Fang Wolf',
      stage2MinionModel: '/models/creatures/wolf.glb',
      stage2Fx: 'none',
      stage3Title: 'The Bone-Totem Ridge',
      stage3Subtitle: 'Burning war-braziers ring the outer palisade of Warlord Krag’s stronghold.',
      stage3Biome: 'forest',
      stage3Weather: 'embers',
      stage3Travel: 'ember_road',
      stage3TravelNarration: 'Sparks drift above the treetops as the party climbs toward the blazing palisade of Bone-Totem Ridge.',
      stage3Ground: '#2f3d28',
      stage3Fog: '#1a1b14',
      stage3ChampionName: 'Ironhide Boar Champion',
      stage3ChampionModel: '/models/creatures/wild_boar.glb',
      stage3Fx: 'fire',
      shopKeeperName: 'Ranger Quartermaster'
    };
  }

  if (id.includes('tavern') || id.includes('crypt')) {
    return {
      stage2Title: 'The Drowned Wine Vault',
      stage2Subtitle: 'Shattered kegs and ancient sarcophagi line a deeper cellar gallery.',
      stage2Biome: 'crypt',
      stage2Weather: 'embers',
      stage2Travel: 'stairs',
      stage2TravelNarration: 'Damp stone steps spiral further beneath The Golden Tankard into the forgotten Drowned Wine Vault.',
      stage2Ground: '#242a3d',
      stage2Fog: '#0b101e',
      stage2ChampionName: 'Cellar Wraith Captain',
      stage2ChampionModel: '/models/creatures/ghost.glb',
      stage2MinionName: 'Crypt Bone-Guard',
      stage2MinionModel: '/models/chars/enemies/skeleton_warrior.glb',
      stage2MinionWeapon: '/models/weapons/skeleton_blade.glb',
      stage2Fx: 'frost',
      stage3Title: 'The Sanguine Antechamber',
      stage3Subtitle: 'Crimson banners guard the final sealed gate before the Baron’s ossuary.',
      stage3Biome: 'crypt',
      stage3Weather: 'embers',
      stage3Travel: 'stairs',
      stage3TravelNarration: 'The air grows hot with infernal embers as the heroes descend into the Sanguine Antechamber.',
      stage3Ground: '#2d1c26',
      stage3Fog: '#160a12',
      stage3ChampionName: 'Crimson Hellhound Warden',
      stage3ChampionModel: '/models/creatures/demon.glb',
      stage3Fx: 'fire',
      shopKeeperName: 'Wandering Crypt Peddler'
    };
  }

  if (id.includes('obsidian')) {
    return {
      stage2Title: 'The Ashen Battlements',
      stage2Subtitle: 'Cracked fortress walls overlook a sea of glowing embers and elite undead.',
      stage2Biome: 'courtyard',
      stage2Weather: 'embers',
      stage2Travel: 'ember_road',
      stage2TravelNarration: 'Ash swirls across the shattered causeway as the heroes press higher onto the Ashen Battlements.',
      stage2Ground: '#393230',
      stage2Fog: '#1c1012',
      stage2ChampionName: 'Cinder Executioner',
      stage2ChampionModel: '/models/chars/enemies/skeleton_golem.glb',
      stage2MinionName: 'Obsidian Archer',
      stage2MinionModel: '/models/chars/enemies/skeleton_rogue.glb',
      stage2MinionWeapon: '/models/weapons/dagger.glb',
      stage2Fx: 'fire',
      stage3Title: 'The Inner Obsidian Gatehouse',
      stage3Subtitle: 'Archlich Vaelor’s royal guard forms an unbreakable shield wall before the sanctum.',
      stage3Biome: 'crypt',
      stage3Weather: 'embers',
      stage3Travel: 'stairs',
      stage3TravelNarration: 'Obsidian arches tower overhead as the party marches into the Inner Gatehouse of the Keep.',
      stage3Ground: '#2a2225',
      stage3Fog: '#150b0e',
      stage3ChampionName: 'Lord of Cinders Vanguard',
      stage3ChampionModel: '/models/chars/enemies/necromancer.glb',
      stage3ChampionWeapon: '/models/weapons/skeleton_staff.glb',
      stage3Fx: 'fire',
      shopKeeperName: 'Siege Quartermaster'
    };
  }

  // Default / Winterkeep Frost theme
  return {
    stage2Title: 'The Glaciated Bridgehead',
    stage2Subtitle: 'Howling snow sweeps across frozen ruins where Malakor’s elite patrol awaits.',
    stage2Biome: 'courtyard',
    stage2Weather: 'snow',
    stage2Travel: 'graveyard',
    stage2TravelNarration: 'A bitter gale whips past snow-draped monoliths as the party presses onward to the Glaciated Bridgehead.',
    stage2Ground: '#354863',
    stage2Fog: '#132138',
    stage2ChampionName: 'Frostbound Golem Warden',
    stage2ChampionModel: '/models/chars/enemies/skeleton_golem.glb',
    stage2MinionName: 'Rimefrost Reaver',
    stage2MinionModel: '/models/chars/enemies/skeleton_warrior.glb',
    stage2MinionWeapon: '/models/weapons/skeleton_axe.glb',
    stage2Fx: 'frost',
    stage3Title: 'The Frozen Antechamber',
    stage3Subtitle: 'Crystalline pillars glow blue before the final seal of the Sunken Frost Vault.',
    stage3Biome: 'crypt',
    stage3Weather: 'snow',
    stage3Travel: 'stairs',
    stage3TravelNarration: 'Breath hangs white in the torchlight as the heroes descend deeper into the Frozen Antechamber.',
    stage3Ground: '#24324a',
    stage3Fog: '#0f172a',
    stage3ChampionName: 'Winterkeep Death Knight',
    stage3ChampionModel: '/models/chars/enemies/skeleton_warrior.glb',
    stage3ChampionWeapon: '/models/weapons/sword_2handed.glb',
    stage3Fx: 'frost',
    shopKeeperName: 'Frosttrail Camp Peddler'
  };
}

function buildStageProps(biome: SceneConfig['biome'], prefix: string): SceneConfig['props'] {
  if (biome === 'forest') {
    return [
      { id: `${prefix}_fire`, modelUrl: '/models/props/bonfire.glb', x: 0, z: -1.4, scale: 4.2, hasFireLight: true },
      { id: `${prefix}_o1`, modelUrl: '/models/foliage/oak_1.glb', x: -10.5, z: -7.5, scale: 2.5 },
      { id: `${prefix}_o2`, modelUrl: '/models/foliage/oak_3.glb', x: 10.5, z: -7.5, scale: 2.5 },
      { id: `${prefix}_p1`, modelUrl: '/models/foliage/pine_2.glb', x: -12.0, z: 1.5, scale: 2.3 },
      { id: `${prefix}_p2`, modelUrl: '/models/foliage/pine_4.glb', x: 12.0, z: 1.5, scale: 2.3 },
      { id: `${prefix}_r1`, modelUrl: '/models/foliage/rock_2.glb', x: -6.5, z: -3.2, scale: 1.9 },
      { id: `${prefix}_r2`, modelUrl: '/models/foliage/rock_3.glb', x: 6.5, z: -3.2, scale: 1.9 },
      { id: `${prefix}_tot`, modelUrl: '/models/quest/ogre_war_totem.glb', x: 0, z: -9.2, scale: 2.3 },
      { id: `${prefix}_ch`, modelUrl: '/models/dungeon/chest_large_gold.glb', x: 6.2, z: 1.2, rotation: -0.9, scale: 1.5 }
    ];
  }
  if (biome === 'crypt') {
    return [
      { id: `${prefix}_gate`, modelUrl: '/models/dungeon/arch_gate.glb', x: 0, z: -9.5, scale: 1.75 },
      { id: `${prefix}_p1`, modelUrl: '/models/dungeon/pillar_decorated.glb', x: -6.2, z: -6.5, scale: 1.6 },
      { id: `${prefix}_p2`, modelUrl: '/models/dungeon/pillar_decorated.glb', x: 6.2, z: -6.5, scale: 1.6 },
      { id: `${prefix}_p3`, modelUrl: '/models/dungeon/pillar_decorated.glb', x: -6.2, z: 2.2, scale: 1.6 },
      { id: `${prefix}_p4`, modelUrl: '/models/dungeon/pillar_decorated.glb', x: 6.2, z: 2.2, scale: 1.6 },
      { id: `${prefix}_f1`, modelUrl: '/models/props/bonfire.glb', x: -4.0, z: -4.2, scale: 3.5, hasFireLight: true },
      { id: `${prefix}_f2`, modelUrl: '/models/props/bonfire.glb', x: 4.0, z: -4.2, scale: 3.5, hasFireLight: true },
      { id: `${prefix}_c1`, modelUrl: '/models/dungeon/coffin_decorated.glb', x: -6.8, z: -2.0, rotation: 0.4, scale: 1.5 },
      { id: `${prefix}_ch`, modelUrl: '/models/dungeon/chest_gold.glb', x: 6.4, z: 1.2, rotation: -1.1, scale: 1.5 }
    ];
  }
  return [
    { id: `${prefix}_gate`, modelUrl: '/models/dungeon/arch_gate.glb', x: 0, z: -9.5, scale: 1.75 },
    { id: `${prefix}_c1`, modelUrl: '/models/props/column.glb', x: -7.2, z: -6.0, scale: 1.6 },
    { id: `${prefix}_c2`, modelUrl: '/models/props/column_broken.glb', x: 7.2, z: -6.0, scale: 1.6 },
    { id: `${prefix}_c3`, modelUrl: '/models/props/column_broken.glb', x: -7.2, z: 4.0, scale: 1.5 },
    { id: `${prefix}_c4`, modelUrl: '/models/props/column.glb', x: 7.2, z: 4.0, scale: 1.5 },
    { id: `${prefix}_f1`, modelUrl: '/models/props/bonfire.glb', x: 0, z: -1.2, scale: 4.0, hasFireLight: true },
    { id: `${prefix}_b1`, modelUrl: '/models/dungeon/banner_red.glb', x: -3.2, z: -9.0, scale: 1.6 },
    { id: `${prefix}_b2`, modelUrl: '/models/dungeon/banner_red.glb', x: 3.2, z: -9.0, scale: 1.6 },
    { id: `${prefix}_ch`, modelUrl: '/models/dungeon/chest_large_gold.glb', x: 6.2, z: -1.5, rotation: -0.9, scale: 1.4 }
  ];
}

export class CampaignLoader {
  private dir: string;
  private cartridges = new Map<string, { cartridge: CampaignCartridge; filename: string }>();

  constructor(campaignsDir: string) {
    this.dir = campaignsDir;
    fs.mkdirSync(this.dir, { recursive: true });
    this.reload();
  }

  public reload(): CampaignSummary[] {
    this.cartridges.clear();
    const files = fs
      .readdirSync(this.dir)
      .filter((f) => f.toLowerCase().endsWith('.json'))
      .sort();

    for (const filename of files) {
      const fullPath = path.join(this.dir, filename);
      try {
        const raw = fs.readFileSync(fullPath, 'utf-8');
        const parsed = JSON.parse(raw) as CampaignCartridge;
        if (!parsed.id || !parsed.title || !Array.isArray(parsed.scenes) || parsed.scenes.length === 0) {
          console.warn(`[CampaignLoader] Skipping invalid cartridge: ${filename}`);
          continue;
        }
        this.cartridges.set(parsed.id, { cartridge: parsed, filename });
      } catch (err: any) {
        console.warn(`[CampaignLoader] Failed reading ${filename}:`, err?.message || err);
      }
    }

    console.log(`[CampaignLoader] Loaded ${this.cartridges.size} campaign cartridge(s) from ${this.dir}`);
    return this.listSummaries();
  }

  public listSummaries(): CampaignSummary[] {
    return Array.from(this.cartridges.values()).map(({ cartridge, filename }) => ({
      id: cartridge.id,
      title: cartridge.title,
      badge: cartridge.badge || '🎲 ADVENTURE',
      tagline: cartridge.tagline || '',
      description: cartridge.description || '',
      recommendedVoice: cartridge.recommendedVoice || 'sage',
      actCount: cartridge.scenes.length,
      filename
    }));
  }

  public getCartridgeClone(campaignId?: string, adventureLength: AdventureLength = 'medium'): CampaignCartridge {
    let entry = campaignId ? this.cartridges.get(campaignId) : undefined;
    if (!entry) {
      entry = this.cartridges.values().next().value;
    }
    if (!entry) {
      throw new Error(`No campaign cartridges found in ${this.dir}`);
    }
    const cart = JSON.parse(JSON.stringify(entry.cartridge)) as CampaignCartridge;
    return this.expandCartridgeForLength(cart, adventureLength);
  }

  private expandCartridgeForLength(cart: CampaignCartridge, length: AdventureLength): CampaignCartridge {
    // Only auto-expand classic 3-act cartridges (Hub -> Stage 1 -> Boss) into Medium (4 Acts) / Long (5 Acts)
    if (cart.scenes.length === 3 && (length === 'medium' || length === 'long')) {
      const theme = getThemeProfile(cart);
      const hub = cart.scenes[0];
      const stage1 = cart.scenes[1];
      const boss = cart.scenes[2];

      hub.stageTier = 0;
      stage1.stageTier = 1;
      boss.stageTier = 4;

      const stage2EncId = 'stage2_gauntlet';
      cart.encounters[stage2EncId] = [
        {
          id: 's2_champion',
          name: theme.stage2ChampionName,
          modelUrl: theme.stage2ChampionModel,
          weaponUrl: theme.stage2ChampionWeapon,
          baseHp: 38,
          ac: 14,
          attackBonus: 6,
          damageDice: '1d10+3',
          isBoss: true,
          x: 0,
          z: -5.2,
          attackName: 'Champion Cleave',
          projectileFx: theme.stage2Fx
        },
        {
          id: 's2_guard_l',
          name: theme.stage2MinionName,
          modelUrl: theme.stage2MinionModel,
          weaponUrl: theme.stage2MinionWeapon,
          baseHp: 26,
          ac: 13,
          attackBonus: 5,
          damageDice: '1d8+3',
          isBoss: false,
          x: -3.6,
          z: -4.2,
          attackName: 'Flanking Strike',
          projectileFx: 'none'
        },
        {
          id: 's2_guard_r',
          name: `${theme.stage2MinionName} Veteran`,
          modelUrl: theme.stage2MinionModel,
          weaponUrl: theme.stage2MinionWeapon,
          baseHp: 26,
          ac: 13,
          attackBonus: 5,
          damageDice: '1d8+3',
          isBoss: false,
          x: 3.6,
          z: -4.2,
          attackName: 'Vicious Thrust',
          projectileFx: 'none'
        }
      ];

      const stage2Scene: SceneConfig = {
        id: `${cart.id}_stage2`,
        title: `Act III: ${theme.stage2Title}`,
        subtitle: theme.stage2Subtitle,
        biome: theme.stage2Biome,
        weather: theme.stage2Weather,
        stageTier: 2,
        groundColor: theme.stage2Ground,
        fogColor: theme.stage2Fog,
        ambientAudio: '/audio/sfx/amb_dungeon.mp3',
        travelIn: {
          style: theme.stage2Travel,
          titleCard: theme.stage2Title.toUpperCase(),
          narration: theme.stage2TravelNarration
        },
        props: buildStageProps(theme.stage2Biome, 's2'),
        pois: [
          {
            id: 'poi_stage2_combat',
            label: `Battle ${theme.stage2ChampionName}!`,
            icon: '⚔️',
            description: `Tier II Elite Squad — defeat ${theme.stage2ChampionName} to unlock the path forward!`,
            x: 0,
            z: -3.5,
            kind: 'combat',
            encounterId: stage2EncId,
            resolved: false,
            votes: []
          },
          {
            id: 'poi_stage2_shop',
            label: 'Mid-Quest Supply Peddler',
            icon: '🛒',
            description: 'Spend your hard-earned Gold on upgrades & potions before the next stage!',
            x: -6.0,
            z: 1.4,
            kind: 'shop',
            npcSpeaker: theme.shopKeeperName,
            npcModelUrl: '/models/chars/players/rogue_hooded.glb',
            npcWeaponUrl: '/models/tools/torch.glb',
            shopTitle: `${theme.shopKeeperName}'s Field Pack`,
            shopGreeting: 'Made it past the outer guard? Spend your Gold here—tougher foes lie ahead!',
            resolved: false,
            votes: []
          },
          {
            id: 'poi_stage2_chest',
            label: 'Claim the Champion’s Stash',
            icon: '💰',
            description: 'A heavy ironbound chest stashed behind the vanguard’s line.',
            x: 6.2,
            z: 1.2,
            kind: 'chest',
            lootGold: 65,
            lootPotions: 1,
            resolved: false,
            votes: []
          },
          {
            id: 'poi_stage2_portal',
            label: length === 'long' ? `Advance to ${theme.stage3Title}` : 'Advance to Final Sanctum',
            icon: '🚪',
            description: 'Unlocks once the Stage II Champion falls!',
            x: 0,
            z: -8.2,
            kind: 'portal',
            requiresPoiId: 'poi_stage2_combat',
            lockedWarningSpeaker: theme.stage2ChampionName,
            lockedWarningLine: 'None pass this crossing while I stand! Draw your steel!',
            resolved: false,
            votes: []
          }
        ]
      };

      const builtScenes: SceneConfig[] = [hub, stage1, stage2Scene];

      if (length === 'long') {
        const stage3EncId = 'stage3_vanguard';
        cart.encounters[stage3EncId] = [
          {
            id: 's3_champ',
            name: theme.stage3ChampionName,
            modelUrl: theme.stage3ChampionModel,
            weaponUrl: theme.stage3ChampionWeapon,
            baseHp: 48,
            ac: 14,
            attackBonus: 6,
            damageDice: '2d6+3',
            isBoss: true,
            x: 0,
            z: -5.4,
            attackName: 'Shattering Blow',
            projectileFx: theme.stage3Fx
          },
          {
            id: 's3_caster',
            name: 'Sanctum Arcanist',
            modelUrl: '/models/chars/enemies/skeleton_mage.glb',
            weaponUrl: '/models/weapons/skeleton_staff.glb',
            baseHp: 28,
            ac: 13,
            attackBonus: 6,
            damageDice: '1d10+3',
            isBoss: false,
            x: -3.8,
            z: -4.4,
            attackName: 'Arcane Surge',
            projectileFx: theme.stage3Fx === 'none' ? 'fire' : theme.stage3Fx
          },
          {
            id: 's3_brute',
            name: 'Elite Bone Warden',
            modelUrl: '/models/chars/enemies/skeleton_warrior.glb',
            weaponUrl: '/models/weapons/axe_2handed.glb',
            baseHp: 34,
            ac: 14,
            attackBonus: 5,
            damageDice: '1d10+3',
            isBoss: false,
            x: 3.8,
            z: -4.4,
            attackName: 'Warden Cleave',
            projectileFx: 'none'
          }
        ];

        const stage3Scene: SceneConfig = {
          id: `${cart.id}_stage3`,
          title: `Act IV: ${theme.stage3Title}`,
          subtitle: theme.stage3Subtitle,
          biome: theme.stage3Biome,
          weather: theme.stage3Weather,
          stageTier: 3,
          groundColor: theme.stage3Ground,
          fogColor: theme.stage3Fog,
          ambientAudio: '/audio/sfx/amb_dungeon.mp3',
          travelIn: {
            style: theme.stage3Travel,
            titleCard: theme.stage3Title.toUpperCase(),
            narration: theme.stage3TravelNarration
          },
          props: [
            ...buildStageProps(theme.stage3Biome, 's3'),
            { id: 's3_shrine', modelUrl: '/models/dungeon/shrine_candles.glb', x: -6.0, z: 1.6, rotation: 1.1, scale: 1.6 }
          ],
          pois: [
            {
              id: 'poi_stage3_combat',
              label: `Breach ${theme.stage3ChampionName}’s Guard!`,
              icon: '🔥',
              description: `Tier III Vanguard — smash the final defenders blocking the Boss Sanctum!`,
              x: 0,
              z: -3.5,
              kind: 'combat',
              encounterId: stage3EncId,
              resolved: false,
              votes: []
            },
            {
              id: 'poi_stage3_shrine',
              label: 'Altar of the Final Stand',
              icon: '⚖️',
              description: 'An ancient sanctuary offers one last blessing before the boss battle.',
              x: -6.0,
              z: 1.6,
              kind: 'dilemma',
              dilemmaTitle: 'Altar of the Final Stand',
              dilemmaPrompt: 'Prepare for the climax: fortify your bodies or sharpen your blades?',
              dilemmaOptions: [
                {
                  id: 'final_fortify',
                  label: 'Vow of the Unbreakable',
                  icon: '🛡️',
                  description: 'Full Mana, +15 HP, +1 Potion, and +1 Permanent AC for every hero!',
                  outcomeText: 'Radiant resolve settles over the party (+15 HP, Full Mana, +1 Potion, +1 AC)!',
                  hpDelta: 15,
                  manaRestore: true,
                  potionDelta: 1,
                  bonusAcDelta: 1
                },
                {
                  id: 'final_fury',
                  label: 'Vow of the Dragonslayer',
                  icon: '⚔️',
                  description: 'Full Mana and +3 Permanent Bonus Damage to every hero for the Boss fight!',
                  outcomeText: 'Your weapons ignite with heroic fury (+3 Permanent Damage & Full Mana)!',
                  manaRestore: true,
                  bonusDamageDelta: 3
                }
              ],
              resolved: false,
              votes: []
            },
            {
              id: 'poi_stage3_portal',
              label: 'Enter the Final Boss Chamber',
              icon: '👑',
              description: 'Unlocks once the Stage III Vanguard is defeated!',
              x: 0,
              z: -8.2,
              kind: 'portal',
              requiresPoiId: 'poi_stage3_combat',
              lockedWarningSpeaker: theme.stage3ChampionName,
              lockedWarningLine: 'You will not set foot inside the sanctum alive! Defend the gate!',
              resolved: false,
              votes: []
            }
          ]
        };
        builtScenes.push(stage3Scene);
      }

      builtScenes.push(boss);
      cart.scenes = builtScenes;
    }

    // Renumber Act titles cleanly (Act I .. Act V) & ensure every Encounter Stage gates its exit portal until cleared!
    cart.scenes.forEach((scene, idx) => {
      scene.title = renumberActTitle(scene.title, idx);
      if (scene.stageTier === undefined) {
        scene.stageTier = idx === 0 ? 0 : idx === cart.scenes.length - 1 ? 4 : idx;
      }
      if (idx > 0 && idx < cart.scenes.length - 1) {
        const combatPoi = scene.pois.find((p) => p.kind === 'combat');
        const portalPoi = scene.pois.find((p) => p.kind === 'portal');
        if (combatPoi && portalPoi && !portalPoi.requiresPoiId) {
          portalPoi.requiresPoiId = combatPoi.id;
          portalPoi.lockedWarningSpeaker = portalPoi.lockedWarningSpeaker || 'Dungeon Master';
          portalPoi.lockedWarningLine =
            portalPoi.lockedWarningLine ||
            `The path forward is blocked! Defeat ${combatPoi.label} first to unlock the next stage!`;
        }
      }
    });

    return cart;
  }

  public getSummary(campaignId: string): CampaignSummary {
    const found = this.listSummaries().find((s) => s.id === campaignId);
    return found || this.listSummaries()[0];
  }

  public saveUploadedCartridge(filename: string, rawJson: string): CampaignSummary {
    const parsed = JSON.parse(rawJson) as CampaignCartridge;
    if (!parsed.id || !parsed.title || !Array.isArray(parsed.scenes) || parsed.scenes.length === 0) {
      throw new Error('Invalid campaign cartridge JSON: missing id, title, or scenes[]');
    }
    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    const outName = safeName.toLowerCase().endsWith('.json') ? safeName : `${safeName}.json`;
    fs.writeFileSync(path.join(this.dir, outName), JSON.stringify(parsed, null, 2), 'utf-8');
    this.reload();
    return this.getSummary(parsed.id);
  }

  public deleteCartridge(campaignId: string): boolean {
    const entry = this.cartridges.get(campaignId);
    if (!entry) return false;
    // Only allow deleting generated or uploaded custom cartridges (protect built-in 01..04!)
    if (/^0[1-4]-/.test(entry.filename)) return false;
    const fullPath = path.join(this.dir, entry.filename);
    if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
    this.reload();
    return true;
  }

  public static instantiateEnemies(
    templates: EnemyTemplate[],
    playerCount: number,
    avgHeroLevel = 1,
    stageTier = 1
  ): EnemyState[] {
    const partyScale = Math.max(1, playerCount / 3);
    const levelScale = 1 + Math.max(0, avgHeroLevel - 1) * 0.22;
    const tierScale = stageTier <= 1 ? 0.92 : stageTier === 2 ? 1.05 : stageTier === 3 ? 1.15 : 1.08;
    const totalHpMult = partyScale * levelScale * tierScale;
    const acBump = Math.floor(Math.max(0, avgHeroLevel - 1) / 2);
    const atkBump = Math.floor(Math.max(0, avgHeroLevel - 1) * 0.7);

    return templates.map((t) => ({
      id: t.id,
      name: t.name,
      modelUrl: t.modelUrl,
      weaponUrl: t.weaponUrl,
      shieldUrl: t.shieldUrl,
      hp: Math.max(12, Math.round(t.baseHp * totalHpMult)),
      maxHp: Math.max(12, Math.round(t.baseHp * totalHpMult)),
      ac: t.ac + acBump,
      attackBonus: t.attackBonus + atkBump,
      damageDice: t.damageDice,
      isBoss: t.isBoss,
      x: t.x,
      z: t.z,
      alive: true
    }));
  }
}
