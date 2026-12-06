export type HeroClassId =
  | 'knight'
  | 'mage'
  | 'rogue'
  | 'paladin'
  | 'barbarian'
  | 'ranger'
  | 'druid'
  | 'witch'
  | 'bard'
  | 'valkyrie';

export type GamePhase = 'lobby' | 'explore' | 'combat' | 'victory';

export type BotBrainMode = 'tactical' | 'qwen';

export type AdventureLength = 'short' | 'medium' | 'long';

export type PromoId = 'overview' | 'horde' | 'holiday_birthday' | 'teddy_quest';

export interface HeroCareerStats {
  kills: number;
  damageDealt: number;
  healingDone: number;
  crits: number;
  fumbles: number;
  riddlesSolved: number;
  adventuresCompleted: number;
}

export interface Ability {
  id: string;
  name: string;
  icon: string;
  description: string;
  kind: 'melee' | 'ranged' | 'spell' | 'heal' | 'buff';
  targetType: 'enemy' | 'all_enemies' | 'ally' | 'self';
  manaCost: number;
  damageDice: string; // e.g. "1d8+4" or "2d6+3"
  hitBonus: number;
  anim: string;
  fx: 'fire' | 'frost' | 'holy' | 'slash' | 'arrow' | 'none';
  sfx: string;
}

export interface HeroClassSpec {
  id: HeroClassId;
  name: string;
  tagline: string;
  icon: string;
  accentColor: string;
  modelUrl: string;
  weaponUrl: string;
  shieldUrl?: string;
  baseHp: number;
  baseMana: number;
  ac: number;
  stats: {
    STR: number;
    DEX: number;
    INT: number;
    WIS: number;
    CHA: number;
  };
  abilities: Ability[];
}

export interface PlayerState {
  id: string;
  heroId?: string; // Persistent Hero Roster ID
  name: string;
  classId: HeroClassId;
  hp: number;
  maxHp: number;
  mana: number;
  maxMana: number;
  ac: number;
  bonusDamage: number;
  attackBonus: number;
  purchasedUpgrades: string[];
  level: number;
  xp: number;
  xpToNext: number;
  gold: number;
  potions: number;
  shielded: boolean;
  connected: boolean;
  isBot: boolean;
  autoPlay?: boolean;
  x: number;
  z: number;
  secretWhisper?: string;
  titles: string[];
  careerStats: HeroCareerStats;
}

export interface SavedHeroProfile {
  heroId: string;
  name: string;
  classId: HeroClassId;
  level: number;
  xp: number;
  xpToNext: number;
  maxHp: number;
  maxMana: number;
  ac: number;
  bonusDamage: number;
  attackBonus: number;
  gold: number;
  potions: number;
  purchasedUpgrades: string[];
  titles: string[];
  careerStats: HeroCareerStats;
  lastPlayedAt: number;
}

export interface SavedSessionSummary {
  id: string;
  name: string;
  campaignId: string;
  campaignTitle: string;
  adventureLength: AdventureLength;
  sceneIndex: number;
  totalScenes: number;
  sceneTitle: string;
  heroNames: string[];
  updatedAt: number;
  isAutosave?: boolean;
}

export interface CampaignAward {
  icon: string;
  title: string;
  winnerName: string;
  detail: string;
}

export interface ChronicleEntry {
  id: string;
  completedAt: number;
  campaignId: string;
  campaignTitle: string;
  adventureLength: AdventureLength;
  heroNames: string[];
  epilogue: string;
  awards: CampaignAward[];
}

export interface EnemyState {
  id: string;
  name: string;
  modelUrl: string;
  weaponUrl?: string;
  shieldUrl?: string;
  hp: number;
  maxHp: number;
  ac: number;
  attackBonus: number;
  damageDice: string;
  isBoss: boolean;
  x: number;
  z: number;
  alive: boolean;
}

export interface SceneProp {
  id: string;
  modelUrl: string;
  x: number;
  y?: number;
  z: number;
  rotation?: number;
  scale?: number;
  hasFireLight?: boolean;
}

export interface ShopItem {
  id: string;
  name: string;
  icon: string;
  description: string;
  cost: number;
  effect: 'potion' | 'weapon_oil' | 'mithril_charm' | 'arcane_elixir';
  repeatable?: boolean;
}

export interface DilemmaOption {
  id: string;
  label: string;
  icon: string;
  description: string;
  outcomeText: string;
  goldDelta?: number; // per player (can be negative!)
  hpDelta?: number;   // per player (positive = heal, negative = damage)
  manaRestore?: boolean;
  potionDelta?: number;
  bonusDamageDelta?: number;
  bonusAcDelta?: number;
  ambushEncounterId?: string;
  votes?: string[];
}

export interface PointOfInterest {
  id: string;
  label: string;
  icon: string;
  description: string;
  x: number;
  z: number;
  kind: 'explore' | 'chest' | 'npc' | 'combat' | 'portal' | 'victory' | 'skill_check' | 'shop' | 'dilemma' | 'riddle';
  resolved: boolean;
  votes: string[]; // playerIds
  // Optional cartridge-driven payload
  npcSpeaker?: string;
  npcModelUrl?: string;
  npcWeaponUrl?: string;
  npcLine?: string;
  secretWhisper?: string;
  lootGold?: number;
  lootPotions?: number;
  encounterId?: string;
  requiresPoiId?: string;
  lockedWarningSpeaker?: string;
  lockedWarningLine?: string;
  // Skill-Check & Mimic Trap payload
  skillStat?: 'STR' | 'DEX' | 'INT' | 'WIS' | 'CHA';
  skillDc?: number;
  skillPrompt?: string;
  skillSuccessText?: string;
  skillFailText?: string;
  skillBonusDamage?: number;
  skillFailDamage?: number;
  skillFailEncounterId?: string;
  // Shop payload
  shopTitle?: string;
  shopGreeting?: string;
  shopItems?: ShopItem[];
  // Dilemma payload
  dilemmaTitle?: string;
  dilemmaPrompt?: string;
  dilemmaOptions?: DilemmaOption[];
  // Riddle Statue payload
  riddleSpeaker?: string;
  riddleQuestion?: string;
  riddleHint?: string;
  riddleAnswers?: string[]; // fallback accepted keywords
  riddleRewardGold?: number;
  riddleRewardPotions?: number;
  riddleBonusDamage?: number;
}

export type TravelStyle = 'forest' | 'graveyard' | 'stairs' | 'ember_road';

export interface TravelConfig {
  style: TravelStyle;
  titleCard?: string;
  narration: string;
}

export type StageLayout =
  | 'cozy_interior'
  | 'chokepoint_deck'
  | 'boss_dais'
  | 'framed_wilds'
  | 'village_square';

export interface SceneConfig {
  id: string;
  title: string;
  subtitle: string;
  layout?: StageLayout;
  biome:
    | 'tavern'
    | 'tavern_interior'
    | 'courtyard'
    | 'crypt'
    | 'forest'
    | 'harbor'
    | 'mine'
    | 'autumn'
    | 'library'
    | 'candy'
    | 'treasure';
  weather?: 'snow' | 'embers' | 'fireflies' | 'none';
  stageTier?: number; // 0 = hub, 1..3 = escalating encounter stages, 4 = final boss
  groundColor: string;
  fogColor: string;
  ambientAudio: string;
  travelIn?: TravelConfig;
  props: SceneProp[];
  pois: PointOfInterest[];
}

export interface EnemyTemplate {
  id: string;
  name: string;
  modelUrl: string;
  weaponUrl?: string;
  shieldUrl?: string;
  baseHp: number;
  ac: number;
  attackBonus: number;
  damageDice: string;
  isBoss: boolean;
  x: number;
  z: number;
  attackName?: string;
  projectileFx?: 'fire' | 'frost' | 'none';
}

export interface CutsceneConfig {
  titleCard: string;
  beat1Narration: string;
  cameo?: {
    name: string;
    speakerVoice?: 'villain' | 'innkeeper' | 'sage';
    modelUrl: string;
    weaponUrl?: string;
    x: number;
    z: number;
    facing?: number;
    height?: number;
    color?: string;
    projectileFx?: 'fire' | 'frost' | 'none';
    targetX?: number;
    targetZ?: number;
    speech: string;
  };
  beat3NarrationTemplate: string; // Supports {partyList}
}

export interface CampaignSummary {
  id: string;
  title: string;
  badge: string;
  tagline: string;
  description: string;
  recommendedVoice: 'sage' | 'baritone' | 'british';
  actCount: number;
  filename: string;
}

export interface CampaignCartridge {
  id: string;
  title: string;
  badge: string;
  tagline: string;
  description: string;
  recommendedVoice: 'sage' | 'baritone' | 'british';
  lobbyIntro: string;
  victoryText: string;
  cutscene: CutsceneConfig;
  scenes: SceneConfig[];
  encounters: Record<string, EnemyTemplate[]>;
}

export interface ActiveRollEvent {
  actorId: string;
  actorName: string;
  label: string;
  d20: number;
  modifier: number;
  total: number;
  dc?: number;
  isCrit: boolean;
  isFumble: boolean;
  success: boolean;
  targetName?: string;
  damage?: number;
  healed?: number;
  timestamp: number;
}

export interface PendingSkillCheck {
  id: string;
  poiId?: string;
  title?: string;
  playerId: string;
  playerName: string;
  stat: 'STR' | 'DEX' | 'INT' | 'WIS' | 'CHA';
  dc: number;
  reason: string;
}

export interface ActiveShopState {
  poiId: string;
  title: string;
  keeperName: string;
  greeting: string;
  items: ShopItem[];
}

export interface ActiveDilemmaState {
  poiId: string;
  title: string;
  prompt: string;
  options: Array<DilemmaOption & { votes: string[] }>;
}

export interface ActiveRiddleState {
  poiId: string;
  speaker: string;
  question: string;
  hint: string;
  attemptsLeft: number;
  lastFeedback?: string;
}

export interface NarrationEntry {
  id: string;
  speaker: string;
  text: string;
  timestamp: number;
  kind: 'dm' | 'combat' | 'system' | 'player';
}

export interface DirectorCue {
  type:
    | 'party.walk'
    | 'actor.attack'
    | 'actor.hit'
    | 'actor.death'
    | 'actor.cheer'
    | 'fx.projectile'
    | 'fx.heal'
    | 'damage.pop'
    | 'sfx.play'
    | 'camera.focus'
    | 'camera.move'
    | 'camera.orbit'
    | 'cutscene.start'
    | 'cutscene.title'
    | 'cutscene.end'
    | 'music.mood'
    | 'travel.start'
    | 'travel.end'
    | 'temp.spawn'
    | 'temp.despawn';
  actorId?: string;
  targetId?: string;
  travelStyle?: TravelStyle;
  travelActors?: 'players' | 'enemies';
  x?: number;
  y?: number;
  z?: number;
  lookX?: number;
  lookY?: number;
  lookZ?: number;
  radius?: number;
  startAngle?: number;
  endAngle?: number;
  duration?: number;
  speed?: number;
  modelUrl?: string;
  weaponUrl?: string;
  height?: number;
  facing?: number;
  title?: string;
  anim?: string;
  fx?: 'fire' | 'frost' | 'holy' | 'slash' | 'arrow' | 'none';
  sfx?: string;
  value?: string;
  color?: string;
}

export interface GameState {
  phase: GamePhase;
  joinUrl: string;
  qrDataUrl: string;
  aiOnline: boolean;
  aiModelName: string;
  llmProvider: 'local' | 'webllm';
  activeLlmModelId: string;
  availableLocalModels: string[];
  botBrainMode: BotBrainMode;
  adventureLength: AdventureLength;
  spectatorMode: boolean;
  activeCampaignId: string;
  activeCampaign: CampaignSummary;
  availableCampaigns: CampaignSummary[];
  availableSkits: import('./skit-types').SkitSummary[];
  savedHeroes: SavedHeroProfile[];
  savedSessions: SavedSessionSummary[];
  chronicle: ChronicleEntry[];
  victoryAwards: CampaignAward[];
  victoryEpilogue?: string;
  sceneIndex: number;
  totalScenes: number;
  scene: SceneConfig;
  players: PlayerState[];
  enemies: EnemyState[];
  turnOrder: Array<{ id: string; kind: 'player' | 'enemy'; name: string; initiative: number }>;
  activeTurnIndex: number;
  roundNumber: number;
  dmNarration: string;
  dmSpeaker: string;
  dmThinking: boolean;
  narrationLog: NarrationEntry[];
  lastRoll: ActiveRollEvent | null;
  pendingSkillCheck: PendingSkillCheck | null;
  activeShop: ActiveShopState | null;
  activeDilemma: ActiveDilemmaState | null;
  activeRiddle: ActiveRiddleState | null;
}

// Messages sent from Phone / Dev Simulator -> Server
export type ClientMessage =
  | { type: 'register'; role: 'tv' | 'player'; playerId?: string }
  | { type: 'tv.audio_state'; busy: boolean; narrationId?: string }
  | { type: 'player.join'; playerId: string; name: string; classId: HeroClassId; isBot?: boolean; heroId?: string }
  | { type: 'player.claim_hero'; playerId: string; heroId: string }
  | { type: 'player.leave'; playerId: string }
  | { type: 'player.set_autoplay'; playerId: string; enabled: boolean }
  | { type: 'player.vote_poi'; playerId: string; poiId: string }
  | { type: 'player.custom_action'; playerId: string; text: string }
  | { type: 'player.combat_action'; playerId: string; abilityId: string; targetId?: string; customText?: string }
  | { type: 'player.bot_turn'; playerId: string }
  | { type: 'player.use_potion'; playerId: string }
  | { type: 'player.skill_roll'; playerId: string }
  | { type: 'player.shop_buy'; playerId: string; itemId: string }
  | { type: 'player.shop_close'; playerId?: string }
  | { type: 'player.dilemma_vote'; playerId: string; optionId: string }
  | { type: 'player.riddle_answer'; playerId: string; answer: string }
  | { type: 'host.resolve_skill_check' }
  | { type: 'host.resolve_dilemma'; optionId: string }
  | { type: 'host.riddle_answer'; answer: string }
  | { type: 'host.close_modal' }
  | { type: 'host.set_bot_brain'; mode: BotBrainMode }
  | { type: 'host.set_llm_model'; provider: 'local' | 'webllm'; modelId: string }
  | { type: 'tv.llm_response'; reqId: string; content: string | null; error?: string }
  | { type: 'host.set_adventure_length'; length: AdventureLength }
  | { type: 'host.save_session'; name?: string }
  | { type: 'host.resume_session'; sessionId: string }
  | { type: 'host.delete_session'; sessionId: string }
  | { type: 'host.delete_hero'; heroId: string }
  | { type: 'host.select_campaign'; campaignId: string }
  | { type: 'host.reload_campaigns' }
  | { type: 'host.start_adventure' }
  | { type: 'host.start_spectator' }
  | { type: 'host.stop_spectator' }
  | { type: 'host.trigger_poi'; poiId: string }
  | { type: 'host.play_cutscene' }
  | { type: 'host.play_promo'; promoId?: string }
  | { type: 'host.skip_cutscene' }
  | { type: 'host.trigger_ambush' }
  | { type: 'host.next_scene' }
  | { type: 'host.reset_game' }
  | { type: 'host.clear_party' }
  | { type: 'host.quick_fill_bots'; count: number }
  | { type: 'host.send_whisper'; playerId: string; text: string };

// Messages sent from Server -> TV & Phones
export type ServerMessage =
  | { type: 'state'; state: GameState }
  | { type: 'cues'; cues: DirectorCue[] }
  | { type: 'llm.request'; reqId: string; systemPrompt: string; userPrompt: string; maxTokens: number };
