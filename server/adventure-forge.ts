import fs from 'fs';
import path from 'path';
import type { CampaignCartridge, EnemyTemplate, SceneConfig, SceneProp, TravelStyle } from '../src/shared/types';

const LOCAL_QWEN_CHAT = 'http://127.0.0.1:8081/v1/chat/completions';

interface MonsterAsset {
  modelUrl: string;
  weaponUrl?: string;
  shieldUrl?: string;
  defaultAttack: string;
  fx: 'fire' | 'frost' | 'none';
  height?: number;
}

const MONSTER_CATALOG: Record<string, MonsterAsset> = {
  dragon: { modelUrl: '/models/creatures/dragonevolved.glb', defaultAttack: 'Dragonfire Breath', fx: 'fire', height: 3.3 },
  demon: { modelUrl: '/models/creatures/demon.glb', defaultAttack: 'Hellfire Cleave', fx: 'fire', height: 3.2 },
  demonalt: { modelUrl: '/models/creatures/demonalt.glb', defaultAttack: 'Abyssal Blast', fx: 'fire', height: 3.1 },
  yeti: { modelUrl: '/models/creatures/yeti.glb', defaultAttack: 'Avalanche Smash', fx: 'frost', height: 3.2 },
  giant: { modelUrl: '/models/creatures/giant.glb', defaultAttack: 'Titan Stomp', fx: 'none', height: 3.4 },
  orc: { modelUrl: '/models/creatures/orcenemy.glb', defaultAttack: 'Warlord Cleave', fx: 'none', height: 2.9 },
  necromancer: { modelUrl: '/models/chars/enemies/necromancer.glb', weaponUrl: '/models/weapons/skeleton_staff.glb', defaultAttack: 'Shadow Bolt', fx: 'frost', height: 3.1 },
  golem: { modelUrl: '/models/chars/enemies/skeleton_golem.glb', defaultAttack: 'Crushing Slam', fx: 'none', height: 3.0 },
  goleling: { modelUrl: '/models/creatures/golelingevolved.glb', defaultAttack: 'Boulder Smash', fx: 'none', height: 2.8 },
  crab: { modelUrl: '/models/creatures/crabenemy.glb', defaultAttack: 'Colossal Pincer', fx: 'none', height: 2.7 },
  raptor: { modelUrl: '/models/creatures/velociraptor.glb', defaultAttack: 'Razor Pounce', fx: 'none', height: 2.6 },
  goblin: { modelUrl: '/models/creatures/goblin.glb', defaultAttack: 'Sneaky Shank', fx: 'none', height: 2.3 },
  wolf: { modelUrl: '/models/creatures/wolf.glb', defaultAttack: 'Savage Bite', fx: 'none', height: 2.3 },
  boar: { modelUrl: '/models/creatures/wild_boar.glb', defaultAttack: 'Tusk Charge', fx: 'none', height: 2.3 },
  spider: { modelUrl: '/models/creatures/spider.glb', defaultAttack: 'Venom Fang', fx: 'none', height: 2.4 },
  ghost: { modelUrl: '/models/creatures/ghost.glb', defaultAttack: 'Spectral Chill', fx: 'frost', height: 2.7 },
  skeleton: { modelUrl: '/models/chars/enemies/skeleton_warrior.glb', weaponUrl: '/models/weapons/skeleton_blade.glb', shieldUrl: '/models/weapons/skeleton_shield_large_a.glb', defaultAttack: 'Bone Slash', fx: 'none', height: 2.4 },
  skeleton_mage: { modelUrl: '/models/chars/enemies/skeleton_mage.glb', weaponUrl: '/models/weapons/skeleton_staff.glb', defaultAttack: 'Cursed Orb', fx: 'fire', height: 2.4 },
  bull: { modelUrl: '/models/creatures/bull.glb', defaultAttack: 'Horn Gore', fx: 'none', height: 2.5 },
  frog: { modelUrl: '/models/creatures/frog.glb', defaultAttack: 'Toxic Tongue', fx: 'none', height: 2.2 },
  alpaca: { modelUrl: '/models/creatures/alpaca.glb', defaultAttack: 'Furious Spit', fx: 'none', height: 2.4 },
  trex: { modelUrl: '/models/creatures/trex.glb', defaultAttack: 'Tyrant Chomp', fx: 'none', height: 3.6 },
  triceratops: { modelUrl: '/models/creatures/triceratops.glb', defaultAttack: 'Tri-Horn Charge', fx: 'none', height: 3.1 },
  snake: { modelUrl: '/models/creatures/snake.glb', defaultAttack: 'Venom Strike', fx: 'none', height: 2.3 },
  rat: { modelUrl: '/models/creatures/rat.glb', defaultAttack: 'Cellar Gnaw', fx: 'none', height: 2.0 },
  wasp: { modelUrl: '/models/creatures/wasp.glb', defaultAttack: 'Stinger Dive', fx: 'none', height: 2.4 },
  shark: { modelUrl: '/models/creatures/shark.glb', defaultAttack: 'Jaws Snap', fx: 'frost', height: 2.9 },
  mech: { modelUrl: '/models/creatures/mech_golem.glb', defaultAttack: 'Iron Rocket Slam', fx: 'fire', height: 3.4 },
  cyberbot: { modelUrl: '/models/creatures/cyber_boss.glb', defaultAttack: 'Plasma Barrage', fx: 'fire', height: 3.0 }
};

const NPC_CATALOG: Record<string, { modelUrl: string; weaponUrl?: string }> = {
  druid: { modelUrl: '/models/chars/players/druid.glb', weaponUrl: '/models/tools/torch.glb' },
  ranger: { modelUrl: '/models/chars/players/ranger.glb', weaponUrl: '/models/weapons/crossbow_1handed.glb' },
  barbarian: { modelUrl: '/models/chars/players/barbarian.glb', weaponUrl: '/models/weapons/axe_1handed.glb' },
  mage: { modelUrl: '/models/chars/players/mage_classic.glb', weaponUrl: '/models/weapons/spellbook_open.glb' },
  knight: { modelUrl: '/models/chars/players/knight.glb', weaponUrl: '/models/weapons/sword_1handed.glb' },
  rogue: { modelUrl: '/models/chars/players/rogue_hooded.glb', weaponUrl: '/models/tools/torch.glb' },
  witch: { modelUrl: '/models/chars/players/mage_classic.glb', weaponUrl: '/models/weapons/wand.glb' },
  king: { modelUrl: '/models/chars/players/paladin.glb', weaponUrl: '/models/weapons/sword_1handed.glb' },
  valkyrie: { modelUrl: '/models/chars/players/valkyrie_anim.glb' },
  farmer: { modelUrl: '/models/chars/players/druid.glb', weaponUrl: '/models/tools/torch.glb' }
};

interface StoryBlueprint {
  title: string;
  badge: string;
  tagline: string;
  description: string;
  recommendedVoice: 'sage' | 'baritone' | 'british';
  hubTheme:
    | 'tavern_interior'
    | 'winter_village'
    | 'emerald_forest'
    | 'ember_outpost'
    | 'harbor_docks'
    | 'autumn_farm'
    | 'wizard_library'
    | 'mercenary_camp'
    | 'candy_kingdom';
  midTheme:
    | 'forest'
    | 'graveyard'
    | 'crypt'
    | 'ember_courtyard'
    | 'gold_mine'
    | 'hedge_labyrinth'
    | 'harbor_cove'
    | 'pumpkin_hollow';
  bossTheme:
    | 'crypt'
    | 'ember_sanctum'
    | 'forest_warcamp'
    | 'frost_vault'
    | 'dragon_vault'
    | 'crystal_cavern'
    | 'candy_citadel';
  bossCreature: string;
  minionCreatures: string[];
  villainName: string;
  villainSpeech: string;
  bossAttackName: string;
  bossFx: 'fire' | 'frost' | 'none';
  cutsceneOpening: string;
  cutsceneCallToArms: string;
  victoryText: string;
  npcName: string;
  npcRole: string;
  npcLine: string;
  secretWhisper: string;
  shopKeeperName: string;
  shopTitle: string;
  shopGreeting: string;
  act1Title: string;
  act1Subtitle: string;
  act2Title: string;
  act2Subtitle: string;
  act3Title: string;
  act3Subtitle: string;
  travelToAct2Narration: string;
  travelToAct3Narration: string;
  act2CombatLabel: string;
  act2CombatDesc: string;
  skillCheckLabel: string;
  skillCheckStat: 'STR' | 'DEX' | 'INT' | 'WIS';
  skillCheckPrompt: string;
  skillCheckSuccess: string;
  skillCheckFail: string;
  dilemmaTitle: string;
  dilemmaPrompt: string;
  dilemmaOptALabel: string;
  dilemmaOptADesc: string;
  dilemmaOptAOutcome: string;
  dilemmaOptBLabel: string;
  dilemmaOptBDesc: string;
  dilemmaOptBOutcome: string;
  riddleSpeaker: string;
  riddleQuestion: string;
  riddleHint: string;
  riddleAnswers: string[];
  finalObjectiveLabel: string;
  finalObjectiveDesc: string;
}

function getHubSet(theme: StoryBlueprint['hubTheme']): {
  biome: SceneConfig['biome'];
  weather: SceneConfig['weather'];
  groundColor: string;
  fogColor: string;
  props: SceneProp[];
  npcPos: { x: number; z: number };
  shopPos: { x: number; z: number };
  chestPos: { x: number; z: number };
  portalPos: { x: number; z: number };
} {
  if (theme === 'harbor_docks') {
    return {
      biome: 'harbor',
      weather: 'none',
      groundColor: '#155e75',
      fogColor: '#0c273b',
      npcPos: { x: -5.4, z: -2.8 },
      shopPos: { x: -7.0, z: 1.5 },
      chestPos: { x: 6.4, z: -2.2 },
      portalPos: { x: 8.2, z: 3.8 },
      props: [
        { id: 'hd_d1', modelUrl: '/models/props/dock_platform.glb', x: 0, z: 1.0, scale: 3.4 },
        { id: 'hd_d2', modelUrl: '/models/props/dock_platform.glb', x: -6.5, z: -2.5, scale: 2.8 },
        { id: 'hd_d3', modelUrl: '/models/props/dock_platform.glb', x: 6.5, z: -2.5, scale: 2.8 },
        { id: 'hd_d4', modelUrl: '/models/props/dock_platform.glb', x: 0, z: -7.5, scale: 3.2 },
        { id: 'hd_b1', modelUrl: '/models/props/sail_ship.glb', x: -11.5, z: -7.5, rotation: 0.7, scale: 1.9 },
        { id: 'hd_b2', modelUrl: '/models/props/viking_boat.glb', x: 11.2, z: -6.5, rotation: -0.8, scale: 1.9 },
        { id: 'hd_b3', modelUrl: '/models/props/rowboat.glb', x: -10.2, z: 3.0, rotation: 0.6, scale: 2.0 },
        { id: 'hd_fire', modelUrl: '/models/props/bonfire.glb', x: 0, z: -1.2, scale: 4.0, hasFireLight: true },
        { id: 'hd_fish', modelUrl: '/models/resources/food_barrel_fish.glb', x: -4.2, z: -6.5, scale: 2.0 },
        { id: 'hd_cr1', modelUrl: '/models/dungeon/crates_stacked.glb', x: 6.6, z: -2.4, scale: 1.6 },
        { id: 'hd_gem', modelUrl: '/models/resources/gems_sack.glb', x: 4.2, z: -6.8, scale: 2.2 },
        { id: 'hd_l1', modelUrl: '/models/dungeon/lantern_standing.glb', x: -3.2, z: -7.2, scale: 1.8 },
        { id: 'hd_l2', modelUrl: '/models/dungeon/lantern_standing.glb', x: 3.2, z: -7.2, scale: 1.8 },
        { id: 'hd_r1', modelUrl: '/models/props/rock_tall_a.glb', x: -12.5, z: -9.5, scale: 2.2 },
        { id: 'hd_r2', modelUrl: '/models/props/rock_large_d.glb', x: 12.2, z: -9.0, scale: 2.4 },
        { id: 'hd_ban', modelUrl: '/models/dungeon/banner_blue.glb', x: 8.6, z: 3.5, scale: 1.5 }
      ]
    };
  }
  if (theme === 'autumn_farm') {
    return {
      biome: 'autumn',
      weather: 'fireflies',
      groundColor: '#7c5828',
      fogColor: '#291a10',
      npcPos: { x: -5.5, z: -3.2 },
      shopPos: { x: -7.2, z: 1.4 },
      chestPos: { x: 6.4, z: -2.2 },
      portalPos: { x: 8.5, z: 4.0 },
      props: [
        { id: 'af_h1', modelUrl: '/models/props/house_3.glb', x: 0, z: -10.5, scale: 1.6 },
        { id: 'af_fire', modelUrl: '/models/props/bonfire.glb', x: 0, z: -1.0, scale: 4.4, hasFireLight: true },
        { id: 'af_wg', modelUrl: '/models/dungeon/wagon_hay.glb', x: -7.8, z: -5.5, rotation: 0.55, scale: 1.6 },
        { id: 'af_hb', modelUrl: '/models/dungeon/haybale.glb', x: 6.6, z: -2.4, scale: 1.8 },
        { id: 'af_sc', modelUrl: '/models/dungeon/scarecrow.glb', x: 5.5, z: -6.8, rotation: -0.4, scale: 1.8 },
        { id: 'af_pk1', modelUrl: '/models/dungeon/pumpkin_orange_jackolantern.glb', x: -3.2, z: -3.8, scale: 2.4 },
        { id: 'af_pk2', modelUrl: '/models/dungeon/pumpkin_yellow_jackolantern.glb', x: 3.4, z: -3.5, scale: 2.4 },
        { id: 'af_pk3', modelUrl: '/models/dungeon/pumpkin_orange_jackolantern.glb', x: -6.8, z: 3.2, scale: 2.2 },
        { id: 'af_gt', modelUrl: '/models/dungeon/wooden_gate_halloween.glb', x: 9.2, z: 3.6, rotation: -1.5, scale: 1.6 },
        { id: 'af_t1', modelUrl: '/models/dungeon/tree_pine_orange_large.glb', x: -11.8, z: -7.5, scale: 2.2 },
        { id: 'af_t2', modelUrl: '/models/dungeon/tree_pine_yellow_large.glb', x: 11.8, z: -7.5, scale: 2.2 },
        { id: 'af_t3', modelUrl: '/models/dungeon/tree_pine_orange_large.glb', x: -12.0, z: 3.5, scale: 2.0 },
        { id: 'af_t4', modelUrl: '/models/dungeon/tree_pine_yellow_large.glb', x: 12.0, z: 5.5, scale: 2.0 }
      ]
    };
  }
  if (theme === 'wizard_library') {
    return {
      biome: 'library',
      weather: 'fireflies',
      groundColor: '#4c1d2e',
      fogColor: '#1a0c1c',
      npcPos: { x: -5.2, z: -4.2 },
      shopPos: { x: -6.8, z: 1.0 },
      chestPos: { x: 6.6, z: -2.0 },
      portalPos: { x: 0, z: -8.0 },
      props: [
        { id: 'wl_w1', modelUrl: '/models/dungeon/wall_archedwindow_open.glb', x: -5.5, z: -9.2, scale: 1.6 },
        { id: 'wl_w2', modelUrl: '/models/dungeon/arch_gate.glb', x: 0, z: -9.2, scale: 1.7 },
        { id: 'wl_w3', modelUrl: '/models/dungeon/wall_archedwindow_open.glb', x: 5.5, z: -9.2, scale: 1.6 },
        { id: 'wl_l1', modelUrl: '/models/dungeon/wall_inset_candles.glb', x: -10.5, z: -4.0, rotation: 1.57, scale: 1.6 },
        { id: 'wl_r1', modelUrl: '/models/dungeon/wall_inset_candles.glb', x: 10.5, z: -4.0, rotation: -1.57, scale: 1.6 },
        { id: 'wl_bk1', modelUrl: '/models/dungeon/bookcase_double_decorateda.glb', x: -8.6, z: -7.0, rotation: 0.4, scale: 1.6 },
        { id: 'wl_bk2', modelUrl: '/models/dungeon/bookcase_double_decoratedb.glb', x: 8.6, z: -7.0, rotation: -0.4, scale: 1.6 },
        { id: 'wl_bk3', modelUrl: '/models/dungeon/bookcase_double_decorateda.glb', x: -9.2, z: 1.5, rotation: 1.57, scale: 1.6 },
        { id: 'wl_bk4', modelUrl: '/models/dungeon/bookcase_double_decoratedb.glb', x: 9.2, z: 1.5, rotation: -1.57, scale: 1.6 },
        { id: 'wl_tbl', modelUrl: '/models/dungeon/table_long_decorated_a.glb', x: 0, z: -2.4, scale: 1.6 },
        { id: 'wl_gr', modelUrl: '/models/quest/morthen_grimoire.glb', x: 0, y: 1.35, z: -2.4, scale: 2.2 },
        { id: 'wl_wd1', modelUrl: '/models/quest/bastion_ward_stone.glb', x: -3.8, z: -6.5, scale: 1.8 },
        { id: 'wl_wd2', modelUrl: '/models/quest/bastion_ward_stone.glb', x: 3.8, z: -6.5, scale: 1.8 },
        { id: 'wl_ch', modelUrl: '/models/dungeon/chest_large_gold.glb', x: 6.6, z: -2.0, rotation: -1.0, scale: 1.5 },
        { id: 'wl_fire', modelUrl: '/models/props/bonfire.glb', x: 0, z: -6.2, scale: 3.2, hasFireLight: true }
      ]
    };
  }
  if (theme === 'mercenary_camp') {
    return {
      biome: 'forest',
      weather: 'embers',
      groundColor: '#3f5233',
      fogColor: '#1a241b',
      npcPos: { x: -5.4, z: -3.0 },
      shopPos: { x: -7.2, z: 1.4 },
      chestPos: { x: 6.4, z: -2.2 },
      portalPos: { x: 8.5, z: 4.0 },
      props: [
        { id: 'mc_fire', modelUrl: '/models/props/bonfire.glb', x: 0, z: -1.0, scale: 4.8, hasFireLight: true },
        { id: 'mc_t1', modelUrl: '/models/props/tent_open.glb', x: -7.5, z: -7.2, rotation: 0.55, scale: 1.9 },
        { id: 'mc_t2', modelUrl: '/models/props/tent_open.glb', x: 7.5, z: -7.2, rotation: -0.55, scale: 1.9 },
        { id: 'mc_t3', modelUrl: '/models/props/tent_small.glb', x: 0, z: -10.0, scale: 1.9 },
        { id: 'mc_wp', modelUrl: '/models/props/weapon_stand.glb', x: -4.2, z: -5.0, scale: 2.0 },
        { id: 'mc_mk', modelUrl: '/models/props/market_stand_2.glb', x: -7.5, z: 1.4, rotation: 0.9, scale: 1.5 },
        { id: 'mc_wg', modelUrl: '/models/dungeon/wagon.glb', x: 7.2, z: -1.5, rotation: -0.8, scale: 1.6 },
        { id: 'mc_b1', modelUrl: '/models/dungeon/banner_triple_yellow.glb', x: -3.5, z: -8.5, scale: 1.6 },
        { id: 'mc_b2', modelUrl: '/models/dungeon/banner_triple_red.glb', x: 3.5, z: -8.5, scale: 1.6 },
        { id: 'mc_o1', modelUrl: '/models/foliage/oak_2.glb', x: -12.5, z: -3.0, scale: 2.2 },
        { id: 'mc_p1', modelUrl: '/models/foliage/pine_2.glb', x: 12.5, z: -3.0, scale: 2.2 }
      ]
    };
  }
  if (theme === 'candy_kingdom') {
    return {
      biome: 'candy',
      weather: 'snow',
      groundColor: '#f9a8d4',
      fogColor: '#3b1c47',
      npcPos: { x: -5.4, z: -3.2 },
      shopPos: { x: -7.0, z: 1.4 },
      chestPos: { x: 6.4, z: -2.2 },
      portalPos: { x: 8.4, z: 3.8 },
      props: [
        { id: 'ck_fire', modelUrl: '/models/props/bonfire.glb', x: 0, z: -1.0, scale: 4.2, hasFireLight: true },
        { id: 'ck_l1', modelUrl: '/models/dungeon/lollipop_pink.glb', x: -7.5, z: -6.5, scale: 2.6 },
        { id: 'ck_l2', modelUrl: '/models/dungeon/lollipop_blue.glb', x: 7.5, z: -6.5, scale: 2.6 },
        { id: 'ck_l3', modelUrl: '/models/dungeon/lollipop_green.glb', x: -10.5, z: 1.0, scale: 2.5 },
        { id: 'ck_l4', modelUrl: '/models/dungeon/lollipop_orange.glb', x: 10.5, z: 1.0, scale: 2.5 },
        { id: 'ck_l5', modelUrl: '/models/dungeon/lollipop_purple.glb', x: 0, z: -10.2, scale: 3.0 },
        { id: 'ck_cb1', modelUrl: '/models/dungeon/candy_bucket_a_decorated.glb', x: -4.0, z: -5.5, scale: 2.4 },
        { id: 'ck_cb2', modelUrl: '/models/dungeon/candy_bucket_b_decorated.glb', x: 4.0, z: -5.5, scale: 2.4 },
        { id: 'ck_cc1', modelUrl: '/models/dungeon/candycorn.glb', x: -5.8, z: 3.4, scale: 2.8 },
        { id: 'ck_cc2', modelUrl: '/models/dungeon/candycorn.glb', x: 6.4, z: -2.2, scale: 2.6 },
        { id: 'ck_gt', modelUrl: '/models/dungeon/arch_gate.glb', x: 9.2, z: 3.6, rotation: -1.5, scale: 1.5 },
        { id: 'ck_b1', modelUrl: '/models/dungeon/banner_patternb_yellow.glb', x: -3.2, z: -8.8, scale: 1.6 },
        { id: 'ck_b2', modelUrl: '/models/dungeon/banner_patternb_yellow.glb', x: 3.2, z: -8.8, scale: 1.6 }
      ]
    };
  }
  if (theme === 'tavern_interior') {
    return {
      biome: 'tavern_interior',
      weather: 'embers',
      groundColor: '#5c3a21',
      fogColor: '#1c120d',
      npcPos: { x: -5.2, z: -5.6 },
      shopPos: { x: -3.2, z: -2.2 },
      chestPos: { x: 8.2, z: 1.8 },
      portalPos: { x: 7.2, z: -5.4 },
      props: [
        { id: 'tw_b1', modelUrl: '/models/dungeon/wall_inset_shelves_decorateda.glb', x: -8.0, z: -9.0, scale: 1.6 },
        { id: 'tw_b2', modelUrl: '/models/dungeon/wall_inset_candles.glb', x: -2.6, z: -9.0, scale: 1.6 },
        { id: 'tw_b3', modelUrl: '/models/dungeon/wall_window_closed.glb', x: 2.6, z: -9.0, scale: 1.6 },
        { id: 'tw_b4', modelUrl: '/models/dungeon/wall_doorway.glb', x: 7.6, z: -8.5, rotation: -0.25, scale: 1.6 },
        { id: 'tw_l1', modelUrl: '/models/dungeon/wall.glb', x: -11.0, z: -5.0, rotation: 1.57, scale: 1.6 },
        { id: 'tw_l2', modelUrl: '/models/dungeon/wall_inset_candles.glb', x: -11.0, z: 0.4, rotation: 1.57, scale: 1.6 },
        { id: 'tw_r1', modelUrl: '/models/dungeon/wall.glb', x: 11.0, z: -4.5, rotation: -1.57, scale: 1.6 },
        { id: 'tw_r2', modelUrl: '/models/dungeon/wall_inset_candles.glb', x: 11.0, z: 0.9, rotation: -1.57, scale: 1.6 },
        { id: 'tw_bar1', modelUrl: '/models/dungeon/bar_straight_a.glb', x: -7.8, z: -4.2, scale: 1.5 },
        { id: 'tw_bar2', modelUrl: '/models/dungeon/bar_straight_b.glb', x: -5.0, z: -4.2, scale: 1.5 },
        { id: 'tw_bar3', modelUrl: '/models/dungeon/bar_outercorner.glb', x: -2.4, z: -4.2, scale: 1.5 },
        { id: 'tw_st1', modelUrl: '/models/dungeon/stool_round.glb', x: -7.0, z: -2.3, scale: 1.5 },
        { id: 'tw_st2', modelUrl: '/models/dungeon/stool_round.glb', x: -5.0, z: -2.3, scale: 1.5 },
        { id: 'tw_keg', modelUrl: '/models/dungeon/keg_decorated.glb', x: -9.0, z: -6.8, scale: 1.6 },
        { id: 'tw_fire', modelUrl: '/models/props/bonfire.glb', x: 0.2, z: -6.2, scale: 3.8, hasFireLight: true },
        { id: 'tw_tbl', modelUrl: '/models/dungeon/table_long_tablecloth_decorated_a.glb', x: 4.2, z: 1.2, rotation: 0.15, scale: 1.5 },
        { id: 'tw_ch', modelUrl: '/models/dungeon/chest_large.glb', x: 8.4, z: 1.8, rotation: -1.2, scale: 1.5 },
        { id: 'tw_str', modelUrl: '/models/dungeon/stairs_wood_decorated.glb', x: 7.6, z: -6.2, rotation: 3.14, scale: 1.4 }
      ]
    };
  }
  if (theme === 'emerald_forest') {
    return {
      biome: 'forest',
      weather: 'fireflies',
      groundColor: '#355e3b',
      fogColor: '#162e24',
      npcPos: { x: -5.5, z: -3.2 },
      shopPos: { x: -7.2, z: 1.2 },
      chestPos: { x: 6.2, z: -2.4 },
      portalPos: { x: 8.5, z: 4.0 },
      props: [
        { id: 'ef_fire', modelUrl: '/models/props/bonfire.glb', x: 0, z: -1.0, scale: 4.6, hasFireLight: true },
        { id: 'ef_cart', modelUrl: '/models/props/cart.glb', x: -7.8, z: -5.0, rotation: 0.65, scale: 1.6 },
        { id: 'ef_chest', modelUrl: '/models/resources/gems_chest.glb', x: 6.2, z: -2.4, scale: 2.0 },
        { id: 'ef_o1', modelUrl: '/models/foliage/oak_1.glb', x: -11.5, z: -8.5, scale: 2.3 },
        { id: 'ef_o2', modelUrl: '/models/foliage/oak_2.glb', x: 0, z: -12.5, scale: 2.6 },
        { id: 'ef_o3', modelUrl: '/models/foliage/oak_3.glb', x: 11.5, z: -8.0, scale: 2.3 },
        { id: 'ef_p1', modelUrl: '/models/foliage/pine_2.glb', x: -12.5, z: 2.0, scale: 2.1 },
        { id: 'ef_p2', modelUrl: '/models/foliage/pine_4.glb', x: 12.5, z: 2.0, scale: 2.2 },
        { id: 'ef_f1', modelUrl: '/models/foliage/fern.glb', x: 3.8, z: 2.0, scale: 2.0 },
        { id: 'ef_m1', modelUrl: '/models/foliage/mushroom.glb', x: 7.5, z: 2.5, scale: 2.1 },
        { id: 'ef_ban', modelUrl: '/models/dungeon/banner_green.glb', x: 8.8, z: 3.8, scale: 1.4 }
      ]
    };
  }
  if (theme === 'ember_outpost') {
    return {
      biome: 'tavern',
      weather: 'embers',
      groundColor: '#44403c',
      fogColor: '#271718',
      npcPos: { x: -5.8, z: -3.2 },
      shopPos: { x: -7.2, z: 1.2 },
      chestPos: { x: 6.5, z: -2.5 },
      portalPos: { x: 8.5, z: 4.0 },
      props: [
        { id: 'eo_bell', modelUrl: '/models/props/bell_tower.glb', x: 0, z: -10.5, scale: 1.6 },
        { id: 'eo_smith', modelUrl: '/models/props/blacksmith.glb', x: -10.5, z: -7.5, rotation: 0.4, scale: 1.5 },
        { id: 'eo_house', modelUrl: '/models/props/house_2.glb', x: 10.5, z: -7.5, rotation: -0.4, scale: 1.5 },
        { id: 'eo_fire', modelUrl: '/models/props/bonfire.glb', x: 0, z: -1.0, scale: 4.8, hasFireLight: true },
        { id: 'eo_anvil', modelUrl: '/models/props/anvil.glb', x: -6.5, z: -3.2, scale: 2.1 },
        { id: 'eo_crate', modelUrl: '/models/props/crate_wooden.glb', x: 6.6, z: -2.5, scale: 1.5 },
        { id: 'eo_gate', modelUrl: '/models/dungeon/arch_gate.glb', x: 9.6, z: 3.5, rotation: -1.57, scale: 1.6 },
        { id: 'eo_b1', modelUrl: '/models/dungeon/banner_patterna_yellow.glb', x: -3.8, z: -6.5, scale: 1.5 },
        { id: 'eo_b2', modelUrl: '/models/dungeon/banner_patterna_yellow.glb', x: 3.8, z: -6.5, scale: 1.5 }
      ]
    };
  }
  // winter_village default
  return {
    biome: 'tavern',
    weather: 'snow',
    groundColor: '#475569',
    fogColor: '#1e2b45',
    npcPos: { x: -5.5, z: -3.5 },
    shopPos: { x: -7.2, z: -1.2 },
    chestPos: { x: 6.5, z: -2.0 },
    portalPos: { x: 8.5, z: 4.0 },
    props: [
      { id: 'wv_inn', modelUrl: '/models/props/inn.glb', x: 0, z: -10.5, scale: 1.6 },
      { id: 'wv_h1', modelUrl: '/models/props/house_1.glb', x: -11.5, z: -8, rotation: 0.45, scale: 1.45 },
      { id: 'wv_sm', modelUrl: '/models/props/blacksmith.glb', x: 11.5, z: -8, rotation: -0.45, scale: 1.45 },
      { id: 'wv_fire', modelUrl: '/models/props/bonfire.glb', x: 0, z: -1.0, scale: 4.6, hasFireLight: true },
      { id: 'wv_mk', modelUrl: '/models/props/market_stand_1.glb', x: -7.5, z: -3.2, rotation: 0.6, scale: 1.4 },
      { id: 'wv_cr', modelUrl: '/models/props/crate_wooden.glb', x: 6.8, z: -2.0, scale: 1.4 },
      { id: 'wv_gate', modelUrl: '/models/dungeon/arch_gate.glb', x: 9.8, z: 3.5, rotation: -1.57, scale: 1.5 },
      { id: 'wv_p1', modelUrl: '/models/foliage/pine_1.glb', x: -12.5, z: 1, scale: 1.9 },
      { id: 'wv_p2', modelUrl: '/models/foliage/pine_3.glb', x: 12.5, z: 1, scale: 1.9 },
      { id: 'wv_br', modelUrl: '/models/dungeon/banner_red.glb', x: -3.5, z: -6.2, scale: 1.5 },
      { id: 'wv_bg', modelUrl: '/models/dungeon/banner_green.glb', x: 3.5, z: -6.2, scale: 1.5 }
    ]
  };
}

function getMidSet(theme: StoryBlueprint['midTheme']): {
  biome: SceneConfig['biome'];
  weather: SceneConfig['weather'];
  travelStyle: TravelStyle;
  groundColor: string;
  fogColor: string;
  props: SceneProp[];
} {
  if (theme === 'gold_mine') {
    return {
      biome: 'mine',
      weather: 'embers',
      travelStyle: 'stairs',
      groundColor: '#3a363c',
      fogColor: '#16131a',
      props: [
        { id: 'gm_gate', modelUrl: '/models/dungeon/arch_gate.glb', x: 0, z: -9.5, scale: 1.7 },
        { id: 'gm_sc1', modelUrl: '/models/dungeon/scaffold_pillars_connected_torch.glb', x: -6.5, z: -6.5, scale: 1.7 },
        { id: 'gm_sc2', modelUrl: '/models/dungeon/scaffold_pillars_connected_torch.glb', x: 6.5, z: -6.5, scale: 1.7 },
        { id: 'gm_sc3', modelUrl: '/models/dungeon/scaffold_beams_connected.glb', x: -7.5, z: 1.5, rotation: 1.57, scale: 1.6 },
        { id: 'gm_sc4', modelUrl: '/models/dungeon/scaffold_beams_connected.glb', x: 7.5, z: 1.5, rotation: -1.57, scale: 1.6 },
        { id: 'gm_or1', modelUrl: '/models/dungeon/rocks_gold.glb', x: -4.8, z: -4.2, scale: 2.0 },
        { id: 'gm_or2', modelUrl: '/models/props/ore_rocks.glb', x: 4.8, z: -4.5, scale: 2.0 },
        { id: 'gm_pk', modelUrl: '/models/dungeon/bucket_pickaxes.glb', x: -3.2, z: 2.2, scale: 2.2 },
        { id: 'gm_gn', modelUrl: '/models/resources/gold_nugget_large.glb', x: 3.6, z: -6.8, scale: 2.4 },
        { id: 'gm_fire', modelUrl: '/models/props/bonfire.glb', x: 0, z: -1.2, scale: 3.6, hasFireLight: true },
        { id: 'gm_ch', modelUrl: '/models/dungeon/chest_large_gold.glb', x: 6.2, z: -2.2, rotation: -0.9, scale: 1.5 },
        { id: 'gm_st', modelUrl: '/models/props/statue_head.glb', x: -5.6, z: 1.6, rotation: 0.75, scale: 1.75 },
        { id: 'gm_sh', modelUrl: '/models/dungeon/shrine_candles.glb', x: 5.4, z: 2.2, rotation: -0.8, scale: 1.5 }
      ]
    };
  }
  if (theme === 'hedge_labyrinth') {
    return {
      biome: 'forest',
      weather: 'fireflies',
      travelStyle: 'forest',
      groundColor: '#26472c',
      fogColor: '#102418',
      props: [
        { id: 'hl_gate', modelUrl: '/models/dungeon/arch_gate.glb', x: 0, z: -9.5, scale: 1.7 },
        { id: 'hl_m1', modelUrl: '/models/dungeon/maze_tall.glb', x: -7.5, z: -6.5, scale: 1.8 },
        { id: 'hl_m2', modelUrl: '/models/dungeon/maze_tall.glb', x: 7.5, z: -6.5, scale: 1.8 },
        { id: 'hl_m3', modelUrl: '/models/dungeon/maze_short.glb', x: -8.5, z: 1.5, rotation: 1.57, scale: 1.8 },
        { id: 'hl_m4', modelUrl: '/models/dungeon/maze_short.glb', x: 8.5, z: 1.5, rotation: 1.57, scale: 1.8 },
        { id: 'hl_sp', modelUrl: '/models/dungeon/floor_tile_big_spikes.glb', x: 0, z: -4.8, scale: 1.5 },
        { id: 'hl_fire', modelUrl: '/models/props/bonfire.glb', x: 0, z: -1.2, scale: 3.8, hasFireLight: true },
        { id: 'hl_ch', modelUrl: '/models/dungeon/chest_large_gold.glb', x: 6.2, z: -2.2, rotation: -0.8, scale: 1.5 },
        { id: 'hl_st', modelUrl: '/models/props/statue_head.glb', x: -5.6, z: 1.6, rotation: 0.75, scale: 1.8 },
        { id: 'hl_sh', modelUrl: '/models/dungeon/shrine_candles.glb', x: 5.4, z: 2.2, rotation: -0.8, scale: 1.6 }
      ]
    };
  }
  if (theme === 'harbor_cove') {
    return {
      biome: 'harbor',
      weather: 'none',
      travelStyle: 'ember_road',
      groundColor: '#155e75',
      fogColor: '#0b2538',
      props: [
        { id: 'hc_d1', modelUrl: '/models/props/dock_platform.glb', x: 0, z: -0.5, scale: 3.5 },
        { id: 'hc_d2', modelUrl: '/models/props/dock_platform.glb', x: 0, z: -7.2, scale: 3.2 },
        { id: 'hc_b1', modelUrl: '/models/props/rowboat.glb', x: -9.5, z: -3.5, rotation: 0.5, scale: 2.1 },
        { id: 'hc_b2', modelUrl: '/models/props/rowboat.glb', x: 9.5, z: -3.5, rotation: -0.5, scale: 2.1 },
        { id: 'hc_r1', modelUrl: '/models/props/rock_tall_a.glb', x: -10.5, z: -8.5, scale: 2.4 },
        { id: 'hc_r2', modelUrl: '/models/props/rock_large_f.glb', x: 10.5, z: -8.5, scale: 2.4 },
        { id: 'hc_gate', modelUrl: '/models/dungeon/arch_gate.glb', x: 0, z: -9.5, scale: 1.7 },
        { id: 'hc_fire', modelUrl: '/models/props/bonfire.glb', x: 0, z: -1.2, scale: 3.8, hasFireLight: true },
        { id: 'hc_ch', modelUrl: '/models/dungeon/chest_large_gold.glb', x: 6.2, z: -2.2, rotation: -0.8, scale: 1.5 },
        { id: 'hc_st', modelUrl: '/models/props/statue_head.glb', x: -5.6, z: 1.6, rotation: 0.75, scale: 1.75 },
        { id: 'hc_sh', modelUrl: '/models/dungeon/shrine_candles.glb', x: 5.4, z: 2.2, rotation: -0.8, scale: 1.5 }
      ]
    };
  }
  if (theme === 'pumpkin_hollow') {
    return {
      biome: 'autumn',
      weather: 'fireflies',
      travelStyle: 'forest',
      groundColor: '#69471f',
      fogColor: '#21130b',
      props: [
        { id: 'ph_gate', modelUrl: '/models/dungeon/wooden_gate_halloween.glb', x: 0, z: -9.5, scale: 1.8 },
        { id: 'ph_pk1', modelUrl: '/models/dungeon/pumpkin_orange_jackolantern.glb', x: -4.2, z: -4.5, scale: 2.6 },
        { id: 'ph_pk2', modelUrl: '/models/dungeon/pumpkin_yellow_jackolantern.glb', x: 4.2, z: -4.5, scale: 2.6 },
        { id: 'ph_sc', modelUrl: '/models/dungeon/scarecrow.glb', x: -7.2, z: -5.5, rotation: 0.4, scale: 1.9 },
        { id: 'ph_t1', modelUrl: '/models/dungeon/tree_pine_orange_large.glb', x: -11.0, z: -6.5, scale: 2.4 },
        { id: 'ph_t2', modelUrl: '/models/dungeon/tree_pine_yellow_large.glb', x: 11.0, z: -6.5, scale: 2.4 },
        { id: 'ph_fire', modelUrl: '/models/props/bonfire.glb', x: 0, z: -1.2, scale: 4.0, hasFireLight: true },
        { id: 'ph_ch', modelUrl: '/models/dungeon/chest_large_gold.glb', x: 6.2, z: -2.2, rotation: -0.8, scale: 1.5 },
        { id: 'ph_st', modelUrl: '/models/props/statue_head.glb', x: -5.6, z: 1.6, rotation: 0.75, scale: 1.75 },
        { id: 'ph_sh', modelUrl: '/models/dungeon/shrine_candles.glb', x: 5.4, z: 2.2, rotation: -0.8, scale: 1.5 }
      ]
    };
  }
  if (theme === 'forest') {
    return {
      biome: 'forest',
      weather: 'fireflies',
      travelStyle: 'forest',
      groundColor: '#2d4f32',
      fogColor: '#12241c',
      props: [
        { id: 'mf_fire', modelUrl: '/models/props/bonfire.glb', x: 0, z: -1.2, scale: 4.2, hasFireLight: true },
        { id: 'mf_ch', modelUrl: '/models/dungeon/chest_large_gold.glb', x: 6.2, z: -2.2, rotation: -0.8, scale: 1.5 },
        { id: 'mf_st', modelUrl: '/models/props/statue_head.glb', x: -5.6, z: 1.6, rotation: 0.75, scale: 1.75 },
        { id: 'mf_sh', modelUrl: '/models/dungeon/shrine_candles.glb', x: 5.4, z: 2.2, rotation: -0.9, scale: 1.5 },
        { id: 'mf_o1', modelUrl: '/models/foliage/oak_2.glb', x: -10.0, z: -7.5, scale: 2.5 },
        { id: 'mf_o2', modelUrl: '/models/foliage/oak_4.glb', x: 10.0, z: -7.5, scale: 2.5 },
        { id: 'mf_p1', modelUrl: '/models/foliage/pine_1.glb', x: -12.0, z: 1.5, scale: 2.3 },
        { id: 'mf_p2', modelUrl: '/models/foliage/pine_5.glb', x: 12.0, z: 1.5, scale: 2.3 },
        { id: 'mf_tot', modelUrl: '/models/quest/ogre_war_totem.glb', x: 0, z: -9.0, scale: 2.4 }
      ]
    };
  }
  if (theme === 'crypt') {
    return {
      biome: 'crypt',
      weather: 'embers',
      travelStyle: 'stairs',
      groundColor: '#283044',
      fogColor: '#0d1221',
      props: [
        { id: 'mc_gate', modelUrl: '/models/dungeon/arch_gate.glb', x: 0, z: -9.5, scale: 1.7 },
        { id: 'mc_w1', modelUrl: '/models/dungeon/wall_archedwindow_gated.glb', x: -6.0, z: -9.5, scale: 1.6 },
        { id: 'mc_w2', modelUrl: '/models/dungeon/wall_archedwindow_gated.glb', x: 6.0, z: -9.5, scale: 1.6 },
        { id: 'mc_cf1', modelUrl: '/models/dungeon/coffin_decorated.glb', x: -6.4, z: -4.5, rotation: 0.4, scale: 1.6 },
        { id: 'mc_cf2', modelUrl: '/models/dungeon/coffin_decorated.glb', x: 6.4, z: -4.5, rotation: -0.4, scale: 1.6 },
        { id: 'mc_fire', modelUrl: '/models/props/bonfire.glb', x: 0, z: -1.2, scale: 3.6, hasFireLight: true },
        { id: 'mc_ch', modelUrl: '/models/dungeon/chest_large_gold.glb', x: 6.2, z: -2.2, rotation: -0.9, scale: 1.5 },
        { id: 'mc_st', modelUrl: '/models/props/statue_head.glb', x: -5.6, z: 1.6, rotation: 0.8, scale: 1.75 },
        { id: 'mc_sh', modelUrl: '/models/dungeon/shrine_candles.glb', x: 5.4, z: 2.2, rotation: -0.8, scale: 1.6 }
      ]
    };
  }
  if (theme === 'ember_courtyard') {
    return {
      biome: 'courtyard',
      weather: 'embers',
      travelStyle: 'ember_road',
      groundColor: '#3f3835',
      fogColor: '#1f1215',
      props: [
        { id: 'me_gate', modelUrl: '/models/dungeon/arch_gate.glb', x: 0, z: -9.5, scale: 1.75 },
        { id: 'me_c1', modelUrl: '/models/props/column_broken.glb', x: -7, z: -6, scale: 1.6 },
        { id: 'me_c2', modelUrl: '/models/props/column.glb', x: 7, z: -6, scale: 1.6 },
        { id: 'me_f1', modelUrl: '/models/props/bonfire.glb', x: -4.2, z: -2.0, scale: 3.6, hasFireLight: true },
        { id: 'me_f2', modelUrl: '/models/props/bonfire.glb', x: 4.2, z: -2.0, scale: 3.6, hasFireLight: true },
        { id: 'me_ch', modelUrl: '/models/dungeon/chest_large_gold.glb', x: 6.2, z: -2.2, rotation: -0.8, scale: 1.5 },
        { id: 'me_st', modelUrl: '/models/props/statue_head.glb', x: -5.6, z: 1.6, rotation: 0.75, scale: 1.75 },
        { id: 'me_sh', modelUrl: '/models/dungeon/shrine_candles.glb', x: 5.4, z: 2.2, rotation: -0.8, scale: 1.6 },
        { id: 'me_b1', modelUrl: '/models/dungeon/banner_red.glb', x: -3.2, z: -9, scale: 1.6 },
        { id: 'me_b2', modelUrl: '/models/dungeon/banner_red.glb', x: 3.2, z: -9, scale: 1.6 }
      ]
    };
  }
  // graveyard default
  return {
    biome: 'courtyard',
    weather: 'snow',
    travelStyle: 'graveyard',
    groundColor: '#3b4c66',
    fogColor: '#17253e',
    props: [
      { id: 'mg_gate', modelUrl: '/models/dungeon/arch_gate.glb', x: 0, z: -9.5, scale: 1.7 },
      { id: 'mg_g1', modelUrl: '/models/props/gravestone_cross.glb', x: -4.8, z: -4.0, rotation: 0.3, scale: 1.6 },
      { id: 'mg_g2', modelUrl: '/models/props/gravestone_decorative.glb', x: 4.8, z: -4.0, rotation: -0.4, scale: 1.6 },
      { id: 'mg_fire', modelUrl: '/models/props/bonfire.glb', x: 0, z: -1.2, scale: 4.0, hasFireLight: true },
      { id: 'mg_ch', modelUrl: '/models/dungeon/chest_large_gold.glb', x: 6.2, z: -2.2, rotation: -0.8, scale: 1.5 },
      { id: 'mg_st', modelUrl: '/models/props/statue_head.glb', x: -5.6, z: 1.6, rotation: 0.75, scale: 1.75 },
      { id: 'mg_sh', modelUrl: '/models/props/well.glb', x: 5.4, z: 2.2, scale: 1.5 },
      { id: 'mg_p1', modelUrl: '/models/foliage/pine_1.glb', x: -11.0, z: -6, scale: 2.0 },
      { id: 'mg_p2', modelUrl: '/models/foliage/pine_3.glb', x: 11.0, z: -6, scale: 2.0 }
    ]
  };
}

function getBossSet(theme: StoryBlueprint['bossTheme']): {
  biome: SceneConfig['biome'];
  weather: SceneConfig['weather'];
  travelStyle: TravelStyle;
  groundColor: string;
  fogColor: string;
  props: SceneProp[];
} {
  if (theme === 'dragon_vault') {
    return {
      biome: 'treasure',
      weather: 'embers',
      travelStyle: 'stairs',
      groundColor: '#2a2230',
      fogColor: '#1a1118',
      props: [
        { id: 'dv_arch', modelUrl: '/models/dungeon/arch.glb', x: 0, z: -9.8, scale: 1.9 },
        { id: 'dv_m1', modelUrl: '/models/resources/money_pile_large.glb', x: -4.8, z: -7.2, scale: 2.6 },
        { id: 'dv_m2', modelUrl: '/models/resources/money_pile_large.glb', x: 4.8, z: -7.2, scale: 2.6 },
        { id: 'dv_gb1', modelUrl: '/models/resources/gold_bars_stack_large.glb', x: -6.8, z: -2.5, scale: 2.5 },
        { id: 'dv_gb2', modelUrl: '/models/resources/gold_bars_stack_large.glb', x: 6.8, z: -2.5, scale: 2.5 },
        { id: 'dv_gp', modelUrl: '/models/resources/gems_pile_large.glb', x: 0, z: -7.6, scale: 2.6 },
        { id: 'dv_sw1', modelUrl: '/models/dungeon/sword_shield_gold.glb', x: -3.2, z: -9.0, scale: 2.2 },
        { id: 'dv_sw2', modelUrl: '/models/dungeon/sword_shield_gold.glb', x: 3.2, z: -9.0, scale: 2.2 },
        { id: 'dv_p1', modelUrl: '/models/dungeon/pillar_decorated.glb', x: -6.5, z: -6.5, scale: 1.7 },
        { id: 'dv_p2', modelUrl: '/models/dungeon/pillar_decorated.glb', x: 6.5, z: -6.5, scale: 1.7 },
        { id: 'dv_f1', modelUrl: '/models/props/bonfire.glb', x: -4.2, z: -4.6, scale: 3.8, hasFireLight: true },
        { id: 'dv_f2', modelUrl: '/models/props/bonfire.glb', x: 4.2, z: -4.6, scale: 3.8, hasFireLight: true }
      ]
    };
  }
  if (theme === 'crystal_cavern') {
    return {
      biome: 'mine',
      weather: 'fireflies',
      travelStyle: 'stairs',
      groundColor: '#2f2d38',
      fogColor: '#121024',
      props: [
        { id: 'cc_arch', modelUrl: '/models/dungeon/arch.glb', x: 0, z: -9.6, scale: 1.8 },
        { id: 'cc_sc1', modelUrl: '/models/dungeon/scaffold_pillars_connected_torch.glb', x: -6.4, z: -6.5, scale: 1.8 },
        { id: 'cc_sc2', modelUrl: '/models/dungeon/scaffold_pillars_connected_torch.glb', x: 6.4, z: -6.5, scale: 1.8 },
        { id: 'cc_rg1', modelUrl: '/models/dungeon/rocks_gold.glb', x: -5.8, z: -2.2, scale: 2.4 },
        { id: 'cc_rg2', modelUrl: '/models/dungeon/rocks_gold.glb', x: 5.8, z: -2.2, scale: 2.4 },
        { id: 'cc_gp', modelUrl: '/models/resources/gems_pile_large.glb', x: 0, z: -7.5, scale: 2.6 },
        { id: 'cc_rk1', modelUrl: '/models/props/rock_tall_h.glb', x: -9.2, z: -8.0, scale: 2.2 },
        { id: 'cc_rk2', modelUrl: '/models/props/rock_tall_h.glb', x: 9.2, z: -8.0, scale: 2.2 },
        { id: 'cc_f1', modelUrl: '/models/props/bonfire.glb', x: -4.2, z: -5.2, scale: 3.6, hasFireLight: true },
        { id: 'cc_f2', modelUrl: '/models/props/bonfire.glb', x: 4.2, z: -5.2, scale: 3.6, hasFireLight: true }
      ]
    };
  }
  if (theme === 'candy_citadel') {
    return {
      biome: 'candy',
      weather: 'snow',
      travelStyle: 'forest',
      groundColor: '#f9a8d4',
      fogColor: '#361642',
      props: [
        { id: 'cd_arch', modelUrl: '/models/dungeon/arch.glb', x: 0, z: -9.5, scale: 1.8 },
        { id: 'cd_l1', modelUrl: '/models/dungeon/lollipop_pink.glb', x: -6.5, z: -6.8, scale: 3.0 },
        { id: 'cd_l2', modelUrl: '/models/dungeon/lollipop_blue.glb', x: 6.5, z: -6.8, scale: 3.0 },
        { id: 'cd_l3', modelUrl: '/models/dungeon/lollipop_purple.glb', x: -6.5, z: 1.5, scale: 2.8 },
        { id: 'cd_l4', modelUrl: '/models/dungeon/lollipop_green.glb', x: 6.5, z: 1.5, scale: 2.8 },
        { id: 'cd_cb1', modelUrl: '/models/dungeon/candy_bucket_a_decorated.glb', x: -3.5, z: -8.2, scale: 2.6 },
        { id: 'cd_cb2', modelUrl: '/models/dungeon/candy_bucket_b_decorated.glb', x: 3.5, z: -8.2, scale: 2.6 },
        { id: 'cd_ch', modelUrl: '/models/dungeon/chest_large_gold.glb', x: 0, z: -7.6, scale: 1.6 },
        { id: 'cd_f1', modelUrl: '/models/props/bonfire.glb', x: -4.2, z: -5.0, scale: 3.6, hasFireLight: true },
        { id: 'cd_f2', modelUrl: '/models/props/bonfire.glb', x: 4.2, z: -5.0, scale: 3.6, hasFireLight: true }
      ]
    };
  }
  if (theme === 'forest_warcamp') {
    return {
      biome: 'forest',
      weather: 'embers',
      travelStyle: 'forest',
      groundColor: '#33472d',
      fogColor: '#1c1f16',
      props: [
        { id: 'bf_tot', modelUrl: '/models/quest/ogre_war_totem.glb', x: 0, z: -9.0, scale: 3.0 },
        { id: 'bf_f1', modelUrl: '/models/props/bonfire.glb', x: -4.5, z: -5.2, scale: 4.0, hasFireLight: true },
        { id: 'bf_f2', modelUrl: '/models/props/bonfire.glb', x: 4.5, z: -5.2, scale: 4.0, hasFireLight: true },
        { id: 'bf_gold', modelUrl: '/models/resources/gems_pile_large.glb', x: 0, z: -7.4, scale: 2.4 },
        { id: 'bf_o1', modelUrl: '/models/foliage/oak_3.glb', x: -11.5, z: -7.5, scale: 2.5 },
        { id: 'bf_o2', modelUrl: '/models/foliage/oak_5.glb', x: 11.5, z: -7.5, scale: 2.5 },
        { id: 'bf_b1', modelUrl: '/models/dungeon/banner_patternc_green.glb', x: -3.4, z: -9.0, scale: 1.6 },
        { id: 'bf_b2', modelUrl: '/models/dungeon/banner_patternc_green.glb', x: 3.4, z: -9.0, scale: 1.6 }
      ]
    };
  }
  if (theme === 'frost_vault') {
    return {
      biome: 'crypt',
      weather: 'snow',
      travelStyle: 'stairs',
      groundColor: '#263147',
      fogColor: '#12182b',
      props: [
        { id: 'bv_arch', modelUrl: '/models/dungeon/arch.glb', x: 0, z: -9.5, scale: 1.7 },
        { id: 'bv_c1', modelUrl: '/models/props/column.glb', x: -6.2, z: -7, scale: 1.6 },
        { id: 'bv_c2', modelUrl: '/models/props/column.glb', x: 6.2, z: -7, scale: 1.6 },
        { id: 'bv_c3', modelUrl: '/models/props/column.glb', x: -6.2, z: 2, scale: 1.6 },
        { id: 'bv_c4', modelUrl: '/models/props/column.glb', x: 6.2, z: 2, scale: 1.6 },
        { id: 'bv_f1', modelUrl: '/models/props/bonfire.glb', x: -4.2, z: -5.5, scale: 3.6, hasFireLight: true },
        { id: 'bv_f2', modelUrl: '/models/props/bonfire.glb', x: 4.2, z: -5.5, scale: 3.6, hasFireLight: true },
        { id: 'bv_ch', modelUrl: '/models/dungeon/chest_large_gold.glb', x: 0, z: -7.8, scale: 1.5 }
      ]
    };
  }
  // crypt / ember_sanctum
  const isEmber = theme === 'ember_sanctum';
  return {
    biome: 'crypt',
    weather: 'embers',
    travelStyle: 'stairs',
    groundColor: isEmber ? '#2a1b24' : '#24293b',
    fogColor: isEmber ? '#140910' : '#0f1424',
    props: [
      { id: 'bc_crypt', modelUrl: '/models/dungeon/crypt.glb', x: 0, z: -9.8, scale: 1.9 },
      { id: 'bc_p1', modelUrl: '/models/dungeon/pillar_decorated.glb', x: -6.2, z: -6.8, scale: 1.7 },
      { id: 'bc_p2', modelUrl: '/models/dungeon/pillar_decorated.glb', x: 6.2, z: -6.8, scale: 1.7 },
      { id: 'bc_p3', modelUrl: '/models/dungeon/pillar_decorated.glb', x: -6.2, z: 2.0, scale: 1.7 },
      { id: 'bc_p4', modelUrl: '/models/dungeon/pillar_decorated.glb', x: 6.2, z: 2.0, scale: 1.7 },
      { id: 'bc_f1', modelUrl: '/models/props/bonfire.glb', x: -4.2, z: -5.4, scale: 3.8, hasFireLight: true },
      { id: 'bc_f2', modelUrl: '/models/props/bonfire.glb', x: 4.2, z: -5.4, scale: 3.8, hasFireLight: true },
      { id: 'bc_b1', modelUrl: '/models/dungeon/banner_triple_red.glb', x: -3.2, z: -8.8, scale: 1.6 },
      { id: 'bc_b2', modelUrl: '/models/dungeon/banner_triple_red.glb', x: 3.2, z: -8.8, scale: 1.6 },
      { id: 'bc_ch', modelUrl: '/models/dungeon/chest_large_gold.glb', x: 0, z: -7.6, scale: 1.5 }
    ]
  };
}

function pickMonster(key: string | undefined, fallback: string): MonsterAsset {
  const clean = (key || '').toLowerCase().trim();
  if (MONSTER_CATALOG[clean]) return MONSTER_CATALOG[clean];
  for (const [k, v] of Object.entries(MONSTER_CATALOG)) {
    if (clean.includes(k)) return v;
  }
  return MONSTER_CATALOG[fallback] || MONSTER_CATALOG.orc;
}

export class AdventureForge {
  public static async generateAndSave(
    campaignsDir: string,
    ideaPrompt: string,
    vibe: 'heroic' | 'funny' | 'spooky' | 'holiday' = 'heroic'
  ): Promise<{ cartridge: CampaignCartridge; filename: string; usedQwen: boolean }> {
    const cleanIdea = ideaPrompt.trim().slice(0, 260) || 'A legendary dragon and giant crabs stole the royal feast!';
    const { blueprint, usedQwen } = await this.generateBlueprint(cleanIdea, vibe);
    const cartridge = this.assembleCartridge(blueprint);

    const slug = cartridge.id.replace(/[^a-z0-9_-]/gi, '_').slice(0, 36);
    const filename = `gen_${slug}.json`;
    fs.writeFileSync(path.join(campaignsDir, filename), JSON.stringify(cartridge, null, 2), 'utf-8');
    return { cartridge, filename, usedQwen };
  }

  private static async generateBlueprint(
    idea: string,
    vibe: string
  ): Promise<{ blueprint: StoryBlueprint; usedQwen: boolean }> {
    const system = `You design fun D&D 3D campaigns. Return ONLY valid compact JSON (no markdown, keep every string short and punchy!):
{
  "title": "Catchy 2-5 word title",
  "badge": "EMOJI + 2 WORD TAG",
  "tagline": "Short 1-sentence hook",
  "description": "2 short sentences",
  "recommendedVoice": "sage"|"baritone"|"british",
  "hubTheme": "tavern_interior"|"winter_village"|"emerald_forest"|"ember_outpost"|"harbor_docks"|"autumn_farm"|"wizard_library"|"mercenary_camp"|"candy_kingdom",
  "midTheme": "forest"|"graveyard"|"crypt"|"ember_courtyard"|"gold_mine"|"hedge_labyrinth"|"harbor_cove"|"pumpkin_hollow",
  "bossTheme": "crypt"|"ember_sanctum"|"forest_warcamp"|"frost_vault"|"dragon_vault"|"crystal_cavern"|"candy_citadel",
  "bossCreature": "dragon"|"demon"|"yeti"|"giant"|"orc"|"necromancer"|"golem"|"crab"|"raptor"|"trex"|"triceratops"|"shark"|"mech"|"cyberbot"|"ghost"|"spider",
  "minionCreatures": ["goblin"|"wolf"|"boar"|"crab"|"raptor"|"snake"|"rat"|"wasp"|"shark"|"spider"|"skeleton"|"ghost"|"bull"|"frog"|"alpaca", "..."],
  "villainName": "Boss name",
  "villainSpeech": "1 short taunt",
  "bossAttackName": "2-3 word attack",
  "bossFx": "fire"|"frost"|"none",
  "cutsceneOpening": "1 short opening sentence",
  "cutsceneCallToArms": "1 sentence with {partyList}",
  "victoryText": "1 celebratory victory sentence",
  "npcName": "NPC name",
  "npcRole": "druid"|"ranger"|"barbarian"|"mage"|"knight"|"rogue",
  "npcLine": "1 urgent quest sentence",
  "act1Title": "Act I: Place",
  "act2Title": "Act II: Place",
  "act3Title": "Act III: Boss Lair",
  "dilemmaTitle": "Short dilemma",
  "dilemmaPrompt": "1-sentence choice",
  "dilemmaOptALabel": "Kind choice",
  "dilemmaOptBLabel": "Greedy choice",
  "riddleSpeaker": "Statue name",
  "riddleQuestion": "Short clever riddle",
  "riddleHint": "Short hint",
  "riddleAnswers": ["answer", "synonym"]
}`;

    const userPrompt = `Vibe: ${vibe}. Idea: "${idea}". Pick matching themes & monsters!`;

    try {
      const res = await fetch(LOCAL_QWEN_CHAT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(65000),
        body: JSON.stringify({
          model: 'qwen4-35b-a3b',
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: userPrompt }
          ],
          chat_template_kwargs: { enable_thinking: false },
          temperature: 0.8,
          max_tokens: 680
        })
      });

      if (res.ok) {
        const data: any = await res.json();
        let text: string = data?.choices?.[0]?.message?.content || '';
        if (text.includes('</think>')) text = text.split('</think>')[1].trim();
        const match = text.match(/\{[\s\S]*\}/);
        if (match) {
          const parsed = JSON.parse(match[0]) as Partial<StoryBlueprint>;
          console.log(`[AdventureForge] Qwen 27B forged: "${parsed.title}" (${parsed.hubTheme} -> ${parsed.midTheme} -> ${parsed.bossTheme}, boss=${parsed.bossCreature})`);
          return { blueprint: this.fillDefaults(parsed, idea, vibe), usedQwen: true };
        }
      }
    } catch (err: any) {
      console.warn('[AdventureForge] Falling back to smart template:', err?.message || err);
    }

    return { blueprint: this.fillDefaults({}, idea, vibe), usedQwen: false };
  }

  private static fillDefaults(p: Partial<StoryBlueprint>, idea: string, vibe: string): StoryBlueprint {
    const low = idea.toLowerCase();
    const inferredBoss =
      low.includes('dragon') ? 'dragon' :
      low.includes('crab') || low.includes('pirate') ? 'crab' :
      low.includes('yeti') || low.includes('snow') || low.includes('ice') ? 'yeti' :
      low.includes('raptor') || low.includes('dino') ? 'raptor' :
      low.includes('giant') ? 'giant' :
      low.includes('ghost') || low.includes('haunt') ? 'ghost' :
      low.includes('spider') ? 'spider' :
      low.includes('orc') || low.includes('goblin') ? 'orc' : 'demon';

    const inferredHub: StoryBlueprint['hubTheme'] =
      low.includes('pirate') || low.includes('harbor') || low.includes('dock') || low.includes('sea') || low.includes('crab') || low.includes('boat') ? 'harbor_docks' :
      low.includes('candy') || low.includes('gingerbread') || low.includes('lollipop') || low.includes('sweet') ? 'candy_kingdom' :
      low.includes('pumpkin') || low.includes('halloween') || low.includes('autumn') || low.includes('farm') || low.includes('harvest') ? 'autumn_farm' :
      low.includes('wizard') || low.includes('library') || low.includes('arcane') || low.includes('magic') || low.includes('book') ? 'wizard_library' :
      low.includes('camp') || low.includes('mercenary') || low.includes('army') || low.includes('tent') ? 'mercenary_camp' :
      low.includes('tavern') || low.includes('inn') || low.includes('pub') ? 'tavern_interior' :
      low.includes('forest') || low.includes('swamp') || low.includes('jungle') ? 'emerald_forest' :
      low.includes('snow') || low.includes('winter') || low.includes('christmas') ? 'winter_village' : 'ember_outpost';

    const inferredMid: StoryBlueprint['midTheme'] =
      low.includes('mine') || low.includes('cave') || low.includes('dwarf') || low.includes('crystal') ? 'gold_mine' :
      low.includes('maze') || low.includes('labyrinth') || low.includes('garden') ? 'hedge_labyrinth' :
      low.includes('pirate') || low.includes('crab') || low.includes('harbor') || low.includes('sea') ? 'harbor_cove' :
      low.includes('pumpkin') || low.includes('halloween') || low.includes('autumn') ? 'pumpkin_hollow' :
      low.includes('crypt') || low.includes('cellar') || low.includes('ghost') ? 'crypt' : 'forest';

    const inferredBossTheme: StoryBlueprint['bossTheme'] =
      low.includes('dragon') || low.includes('gold') || low.includes('vault') || low.includes('pirate') ? 'dragon_vault' :
      low.includes('mine') || low.includes('crystal') || low.includes('cave') ? 'crystal_cavern' :
      low.includes('candy') || low.includes('gingerbread') || low.includes('sweet') ? 'candy_citadel' :
      low.includes('snow') || low.includes('ice') || low.includes('yeti') ? 'frost_vault' : 'ember_sanctum';

    const validHubs = ['tavern_interior', 'winter_village', 'emerald_forest', 'ember_outpost', 'harbor_docks', 'autumn_farm', 'wizard_library', 'mercenary_camp', 'candy_kingdom'];
    const validMids = ['forest', 'graveyard', 'crypt', 'ember_courtyard', 'gold_mine', 'hedge_labyrinth', 'harbor_cove', 'pumpkin_hollow'];
    const validBosses = ['crypt', 'ember_sanctum', 'forest_warcamp', 'frost_vault', 'dragon_vault', 'crystal_cavern', 'candy_citadel'];

    const title = (p.title || `Quest: ${idea.slice(0, 28)}`).trim();
    const villain = p.villainName || 'Dread Lord Vexis';
    const minions = Array.isArray(p.minionCreatures) && p.minionCreatures.length >= 2
      ? p.minionCreatures
      : [inferredBoss === 'crab' || low.includes('crab') ? 'crab' : 'goblin', 'wolf', 'skeleton'];

    const callToArms = p.cutsceneCallToArms?.includes('{partyList}')
      ? p.cutsceneCallToArms
      : `Only {partyList} can stop ${villain} and turn the tide! Raise your blades and begin!`;

    return {
      title,
      badge: p.badge || (vibe === 'funny' ? '😂 COMEDY QUEST' : vibe === 'spooky' ? '👻 SPOOKY DELVE' : vibe === 'holiday' ? '🎄 HOLIDAY QUEST' : '✨ AI FORGED QUEST'),
      tagline: p.tagline || `Stop ${villain} in a brand-new adventure forged just for tonight!`,
      description: p.description || `${idea} Gather your heroes, uncover secrets, and defeat ${villain} in an unforgettable 3D quest!`,
      recommendedVoice: p.recommendedVoice === 'british' || p.recommendedVoice === 'baritone' ? p.recommendedVoice : 'sage',
      hubTheme: p.hubTheme && validHubs.includes(p.hubTheme) ? p.hubTheme : inferredHub,
      midTheme: p.midTheme && validMids.includes(p.midTheme) ? p.midTheme : inferredMid,
      bossTheme: p.bossTheme && validBosses.includes(p.bossTheme) ? p.bossTheme : inferredBossTheme,
      bossCreature: p.bossCreature || inferredBoss,
      minionCreatures: minions,
      villainName: villain,
      villainSpeech: p.villainSpeech || `Fools! Everything here belongs to ${villain} now!`,
      bossAttackName: p.bossAttackName || 'Cataclysm Strike',
      bossFx: p.bossFx === 'fire' || p.bossFx === 'frost' ? p.bossFx : 'fire',
      cutsceneOpening: p.cutsceneOpening || `Peace never lasts long when ${villain} has a scheme brewing nearby.`,
      cutsceneCallToArms: callToArms,
      victoryText: p.victoryText || `VICTORY! ${villain} is vanquished, and legends of your heroic triumph will be told for ages!`,
      npcName: p.npcName || 'Scout Aldric',
      npcRole: p.npcRole || 'ranger',
      npcLine: p.npcLine || `Thank goodness you arrived! ${villain}'s minions just stormed through here — hurry after them!`,
      secretWhisper: p.secretWhisper || `Psst! Watch out for the gleaming chest ahead — I swear I saw it blink!`,
      shopKeeperName: p.shopKeeperName || 'Peddler Pip',
      shopTitle: p.shopTitle || 'Traveler’s Gear & Elixirs',
      shopGreeting: p.shopGreeting || 'Stock up on Runed Oil, Mithril Charms, and Potions before facing the boss!',
      act1Title: p.act1Title || 'Act I: Gathering Point',
      act1Subtitle: p.act1Subtitle || 'Heroes assemble as trouble brews on the horizon.',
      act2Title: p.act2Title || 'Act II: The Perilous Crossing',
      act2Subtitle: p.act2Subtitle || 'Ambushes, riddles, and crossroads block the road ahead.',
      act3Title: p.act3Title || `Act III: Lair of ${villain}`,
      act3Subtitle: p.act3Subtitle || `${villain} awaits for the final showdown!`,
      travelToAct2Narration: p.travelToAct2Narration || `With supplies packed and weapons drawn, the heroes march boldly toward ${p.act2Title || 'the next frontier'}.`,
      travelToAct3Narration: p.travelToAct3Narration || `Torchlight flickers ahead as the party advances straight into ${villain}'s inner lair!`,
      act2CombatLabel: p.act2CombatLabel || `Ambush by ${villain}’s Raiders!`,
      act2CombatDesc: p.act2CombatDesc || 'Fierce minions leap out to block your advance!',
      skillCheckLabel: p.skillCheckLabel || 'Inspect the Twitching Treasure Chest',
      skillCheckStat: p.skillCheckStat && ['STR', 'DEX', 'INT', 'WIS'].includes(p.skillCheckStat) ? p.skillCheckStat : 'DEX',
      skillCheckPrompt: p.skillCheckPrompt || 'Carefully disarm the suspicious latch before whatever is inside snaps!',
      skillCheckSuccess: p.skillCheckSuccess || 'Clean work! You pop the latch safely and claim the gleaming hoard!',
      skillCheckFail: p.skillCheckFail || 'CHOMP! The chest bursts open with razor teeth — IT’S A MIMIC!',
      dilemmaTitle: p.dilemmaTitle || 'The Ancient Crossroads Altar',
      dilemmaPrompt: p.dilemmaPrompt || 'Do you honor the ancient spirits for a blessing, or pocket the glittering offerings?',
      dilemmaOptALabel: p.dilemmaOptALabel || 'Offer Respect & Claim Blessing',
      dilemmaOptADesc: p.dilemmaOptADesc || 'Restore +12 HP, Full Mana, and gain +2 Permanent DMG!',
      dilemmaOptAOutcome: p.dilemmaOptAOutcome || 'Golden light surges through the party (+12 HP, Full Mana, +2 Permanent DMG)!',
      dilemmaOptBLabel: p.dilemmaOptBLabel || 'Grab the Glittering Treasure',
      dilemmaOptBDesc: p.dilemmaOptBDesc || 'Pocket +70 Gold each, risking a sharp arcane zap (-5 HP)!',
      dilemmaOptBOutcome: p.dilemmaOptBOutcome || 'Every hero snags +70 Gold, though a cheeky ward zaps you (-5 HP)!',
      riddleSpeaker: p.riddleSpeaker || 'Ancient Stone Oracle',
      riddleQuestion: p.riddleQuestion || 'The more you take, the more you leave behind. What am I?',
      riddleHint: p.riddleHint || 'Look down at the trail behind your boots!',
      riddleAnswers: Array.isArray(p.riddleAnswers) && p.riddleAnswers.length ? p.riddleAnswers : ['footsteps', 'steps', 'tracks'],
      finalObjectiveLabel: p.finalObjectiveLabel || `Claim Victory Over ${villain}!`,
      finalObjectiveDesc: p.finalObjectiveDesc || 'Secure the treasure and celebrate your heroic win!'
    };
  }

  private static assembleCartridge(bp: StoryBlueprint): CampaignCartridge {
    const id = `custom_${bp.title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 26)}_${Date.now().toString(36).slice(-3)}`;
    const hub = getHubSet(bp.hubTheme);
    const mid = getMidSet(bp.midTheme);
    const boss = getBossSet(bp.bossTheme);

    const bossAsset = pickMonster(bp.bossCreature, 'dragon');
    const m0 = pickMonster(bp.minionCreatures[0], 'goblin');
    const m1 = pickMonster(bp.minionCreatures[1] || bp.minionCreatures[0], 'wolf');
    const m2 = pickMonster(bp.minionCreatures[2] || bp.minionCreatures[0], 'skeleton');
    const npcAsset = NPC_CATALOG[(bp.npcRole || 'ranger').toLowerCase()] || NPC_CATALOG.ranger;

    const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ');
    const m0Name = capitalize(bp.minionCreatures[0] || 'Raider');
    const m1Name = capitalize(bp.minionCreatures[1] || 'Stalker');
    const m2Name = capitalize(bp.minionCreatures[2] || 'Bruiser');

    const midEncounter: EnemyTemplate[] = [
      {
        id: 'gen_mid_1',
        name: `${m0Name} Raider`,
        modelUrl: m0.modelUrl,
        weaponUrl: m0.weaponUrl,
        shieldUrl: m0.shieldUrl,
        baseHp: 24,
        ac: 12,
        attackBonus: 4,
        damageDice: '1d8+2',
        isBoss: false,
        x: -3.4,
        z: -4.4,
        attackName: m0.defaultAttack,
        projectileFx: m0.fx
      },
      {
        id: 'gen_mid_2',
        name: `Alpha ${m1Name}`,
        modelUrl: m1.modelUrl,
        weaponUrl: m1.weaponUrl,
        shieldUrl: m1.shieldUrl,
        baseHp: 28,
        ac: 13,
        attackBonus: 5,
        damageDice: '1d8+3',
        isBoss: false,
        x: 0,
        z: -5.2,
        attackName: m1.defaultAttack,
        projectileFx: m1.fx
      },
      {
        id: 'gen_mid_3',
        name: `${m2Name} Scout`,
        modelUrl: m2.modelUrl,
        weaponUrl: m2.weaponUrl,
        shieldUrl: m2.shieldUrl,
        baseHp: 22,
        ac: 12,
        attackBonus: 4,
        damageDice: '1d6+3',
        isBoss: false,
        x: 3.4,
        z: -4.4,
        attackName: m2.defaultAttack,
        projectileFx: m2.fx
      }
    ];

    const bossEncounter: EnemyTemplate[] = [
      {
        id: 'gen_boss_main',
        name: bp.villainName,
        modelUrl: bossAsset.modelUrl,
        weaponUrl: bossAsset.weaponUrl,
        baseHp: 58,
        ac: 14,
        attackBonus: 6,
        damageDice: '2d6+4',
        isBoss: true,
        x: 0,
        z: -5.5,
        attackName: bp.bossAttackName || bossAsset.defaultAttack,
        projectileFx: bp.bossFx || bossAsset.fx
      },
      {
        id: 'gen_boss_guard_l',
        name: `Royal ${m0Name}`,
        modelUrl: m0.modelUrl,
        weaponUrl: m0.weaponUrl,
        baseHp: 30,
        ac: 13,
        attackBonus: 5,
        damageDice: '1d10+2',
        isBoss: false,
        x: -3.8,
        z: -4.2,
        attackName: m0.defaultAttack,
        projectileFx: m0.fx
      },
      {
        id: 'gen_boss_guard_r',
        name: `Elite ${m1Name}`,
        modelUrl: m1.modelUrl,
        weaponUrl: m1.weaponUrl,
        baseHp: 26,
        ac: 13,
        attackBonus: 5,
        damageDice: '1d8+3',
        isBoss: false,
        x: 3.8,
        z: -4.2,
        attackName: m1.defaultAttack,
        projectileFx: m1.fx
      }
    ];

    const mimicEncounter: EnemyTemplate[] = [
      {
        id: 'gen_mimic',
        name: 'Ravenous Treasure Mimic',
        modelUrl: '/models/dungeon/chest_mimic.glb',
        baseHp: 40,
        ac: 13,
        attackBonus: 6,
        damageDice: '2d6+2',
        isBoss: true,
        x: 0,
        z: -4.6,
        attackName: 'Snapping Maw',
        projectileFx: bp.bossFx || 'fire'
      }
    ];

    return {
      id,
      title: bp.title,
      badge: bp.badge,
      tagline: bp.tagline,
      description: bp.description,
      recommendedVoice: bp.recommendedVoice,
      lobbyIntro: `${bp.tagline} Scan the QR code on your phone to join this custom AI-forged adventure!`,
      victoryText: bp.victoryText,
      cutscene: {
        titleCard: bp.title.toUpperCase(),
        beat1Narration: bp.cutsceneOpening,
        cameo: {
          name: bp.villainName,
          speakerVoice: 'villain',
          modelUrl: bossAsset.modelUrl,
          weaponUrl: bossAsset.weaponUrl,
          x: 6.6,
          z: 2.2,
          facing: -2.2,
          height: bossAsset.height || 3.1,
          color: bp.bossFx === 'frost' ? '#38bdf8' : '#f97316',
          projectileFx: bp.bossFx || bossAsset.fx,
          targetX: 0,
          targetZ: -1.0,
          speech: bp.villainSpeech
        },
        beat3NarrationTemplate: bp.cutsceneCallToArms
      },
      scenes: [
        {
          id: 'act1_hub',
          title: bp.act1Title,
          subtitle: bp.act1Subtitle,
          biome: hub.biome,
          weather: hub.weather,
          groundColor: hub.groundColor,
          fogColor: hub.fogColor,
          ambientAudio: '/audio/sfx/amb_dungeon.mp3',
          props: hub.props,
          pois: [
            {
              id: 'poi_gen_npc',
              label: `Talk to ${bp.npcName}`,
              icon: '🗣️',
              description: `${bp.npcName} urgently waves the party over!`,
              x: hub.npcPos.x,
              z: hub.npcPos.z,
              kind: 'npc',
              npcSpeaker: bp.npcName,
              npcModelUrl: npcAsset.modelUrl,
              npcWeaponUrl: npcAsset.weaponUrl,
              npcLine: bp.npcLine,
              secretWhisper: bp.secretWhisper,
              resolved: false,
              votes: []
            },
            {
              id: 'poi_gen_shop',
              label: bp.shopTitle,
              icon: '🛒',
              description: 'Spend Gold on Potions, Runed Oil (+3 DMG), and Mithril Charms!',
              x: hub.shopPos.x,
              z: hub.shopPos.z,
              kind: 'shop',
              npcSpeaker: bp.shopKeeperName,
              npcModelUrl: '/models/chars/players/rogue_hooded.glb',
              npcWeaponUrl: '/models/tools/torch.glb',
              shopTitle: bp.shopTitle,
              shopGreeting: bp.shopGreeting,
              resolved: false,
              votes: []
            },
            {
              id: 'poi_gen_chest',
              label: 'Grab Starter Supplies',
              icon: '🎁',
              description: 'Gold coins and healing elixirs stashed for bold adventurers.',
              x: hub.chestPos.x,
              z: hub.chestPos.z,
              kind: 'chest',
              lootGold: 45,
              lootPotions: 1,
              resolved: false,
              votes: []
            },
            {
              id: 'poi_gen_exit1',
              label: `Head to ${bp.act2Title.replace(/^Act\s+[IVX0-9]+:\s*/i, '')}`,
              icon: '🚪',
              description: 'Set out from safety into the heart of the adventure!',
              x: hub.portalPos.x,
              z: hub.portalPos.z,
              kind: 'portal',
              resolved: false,
              votes: []
            }
          ]
        },
        {
          id: 'act2_mid',
          title: bp.act2Title,
          subtitle: bp.act2Subtitle,
          biome: mid.biome,
          weather: mid.weather,
          groundColor: mid.groundColor,
          fogColor: mid.fogColor,
          ambientAudio: '/audio/sfx/amb_dungeon.mp3',
          travelIn: {
            style: mid.travelStyle,
            titleCard: bp.act2Title.toUpperCase(),
            narration: bp.travelToAct2Narration
          },
          props: mid.props,
          pois: [
            {
              id: 'poi_gen_mid_combat',
              label: bp.act2CombatLabel,
              icon: '⚔️',
              description: bp.act2CombatDesc,
              x: -1.0,
              z: -3.2,
              kind: 'combat',
              encounterId: 'mid_encounter',
              resolved: false,
              votes: []
            },
            {
              id: 'poi_gen_mimic_check',
              label: bp.skillCheckLabel,
              icon: '🎲',
              description: `Suspicious treasure chest — roll ${bp.skillCheckStat} to disarm!`,
              x: 6.2,
              z: -2.2,
              kind: 'skill_check',
              skillStat: bp.skillCheckStat,
              skillDc: 13,
              skillPrompt: bp.skillCheckPrompt,
              skillSuccessText: bp.skillCheckSuccess,
              skillFailText: bp.skillCheckFail,
              skillFailEncounterId: 'mimic_ambush',
              lootGold: 65,
              lootPotions: 1,
              skillBonusDamage: 1,
              resolved: false,
              votes: []
            },
            {
              id: 'poi_gen_riddle',
              label: `Consult ${bp.riddleSpeaker}`,
              icon: '🗿',
              description: 'An ancient carved head offers a riddle for a powerful blessing!',
              x: -5.6,
              z: 1.6,
              kind: 'riddle',
              riddleSpeaker: bp.riddleSpeaker,
              riddleQuestion: bp.riddleQuestion,
              riddleHint: bp.riddleHint,
              riddleAnswers: bp.riddleAnswers,
              riddleRewardGold: 65,
              riddleRewardPotions: 1,
              riddleBonusDamage: 2,
              resolved: false,
              votes: []
            },
            {
              id: 'poi_gen_dilemma',
              label: bp.dilemmaTitle,
              icon: '⚖️',
              description: bp.dilemmaPrompt,
              x: 5.4,
              z: 2.2,
              kind: 'dilemma',
              dilemmaTitle: bp.dilemmaTitle,
              dilemmaPrompt: bp.dilemmaPrompt,
              dilemmaOptions: [
                {
                  id: 'gen_opt_a',
                  label: bp.dilemmaOptALabel,
                  icon: '✨',
                  description: bp.dilemmaOptADesc,
                  outcomeText: bp.dilemmaOptAOutcome,
                  hpDelta: 12,
                  manaRestore: true,
                  bonusDamageDelta: 2
                },
                {
                  id: 'gen_opt_b',
                  label: bp.dilemmaOptBLabel,
                  icon: '💰',
                  description: bp.dilemmaOptBDesc,
                  outcomeText: bp.dilemmaOptBOutcome,
                  goldDelta: 70,
                  hpDelta: -5
                }
              ],
              resolved: false,
              votes: []
            },
            {
              id: 'poi_gen_exit2',
              label: `Advance to ${bp.act3Title.replace(/^Act\s+[IVX0-9]+:\s*/i, '')}`,
              icon: '🗝️',
              description: 'Unlocks once the raiders are defeated!',
              x: 0,
              z: -8.2,
              kind: 'portal',
              requiresPoiId: 'poi_gen_mid_combat',
              resolved: false,
              votes: []
            }
          ]
        },
        {
          id: 'act3_boss',
          title: bp.act3Title,
          subtitle: bp.act3Subtitle,
          biome: boss.biome,
          weather: boss.weather,
          groundColor: boss.groundColor,
          fogColor: boss.fogColor,
          ambientAudio: '/audio/sfx/amb_dungeon.mp3',
          travelIn: {
            style: boss.travelStyle,
            titleCard: bp.act3Title.toUpperCase(),
            narration: bp.travelToAct3Narration
          },
          props: boss.props,
          pois: [
            {
              id: 'poi_gen_boss',
              label: `Confront ${bp.villainName}!`,
              icon: '👑',
              description: `${bp.villainName} rises to face the party in the final battle!`,
              x: 0,
              z: -5.2,
              kind: 'combat',
              encounterId: 'boss_encounter',
              resolved: false,
              votes: []
            },
            {
              id: 'poi_gen_victory',
              label: bp.finalObjectiveLabel,
              icon: '🏆',
              description: bp.finalObjectiveDesc,
              x: 0,
              z: -7.8,
              kind: 'victory',
              requiresPoiId: 'poi_gen_boss',
              lockedWarningSpeaker: bp.villainName,
              lockedWarningLine: bp.villainSpeech,
              encounterId: 'boss_encounter',
              resolved: false,
              votes: []
            }
          ]
        }
      ],
      encounters: {
        mid_encounter: midEncounter,
        boss_encounter: bossEncounter,
        mimic_ambush: mimicEncounter
      }
    };
  }
}
