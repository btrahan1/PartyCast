import type { DirectorCue, EnemyState, GamePhase, SceneConfig, SceneProp } from './types';

// A skit is a data-driven "mini-movie": a cast, a sequence of beats, and (optionally)
// inline stage definitions. The server's SkitPlayer interprets these and drives the TV.

// Cast member: either a hero (classId -> full PlayerState) or a raw model (temp.spawn / prop).
export interface SkitCastMember {
  id: string;
  name: string;
  classId?: string; // hero class id — builds a full PlayerState from HERO_CLASSES
  modelUrl?: string; // raw model url (for temp.spawn or reference)
  weaponUrl?: string;
  height?: number;
  color?: string;
  facing?: number;
  x?: number;
  z?: number;
  level?: number;
  xp?: number;
  xpToNext?: number;
  gold?: number;
  potions?: number;
}

// Inline stage definition (a self-contained SceneConfig without POIs).
export interface SkitStageInline {
  id: string;
  title: string;
  subtitle?: string;
  biome: SceneConfig['biome'];
  weather?: SceneConfig['weather'];
  groundColor: string;
  fogColor: string;
  ambientAudio?: string;
  stageTier?: number;
  travelIn?: SceneConfig['travelIn'];
  props: SceneProp[];
}

// Reference to an existing campaign's scene (used by the promo commercials).
export interface SkitStageCampaignRef {
  campaign: string; // campaign id
  scene: number; // scene index; negative counts from the end (-1 = last scene)
}

export type SkitStage = SkitStageInline | SkitStageCampaignRef;

// Enemy definition for a beat (partial EnemyState — the player fills in defaults).
export interface SkitEnemyDef {
  id: string;
  name: string;
  modelUrl: string;
  weaponUrl?: string;
  hp?: number;
  maxHp?: number;
  ac?: number;
  attackBonus?: number;
  damageDice?: string;
  isBoss?: boolean;
  x?: number;
  z?: number;
}

// A staggered action burst fired `delayMs` after the beat starts.
// Optionally swaps the stage or replaces the enemy roster mid-beat
// (used by the promo quick-cut montages and monster marches).
export interface SkitAction {
  delayMs: number;
  cues: DirectorCue[];
  stage?: SkitStage;
  enemies?: SkitEnemyDef[];
}

// One beat of the skit. Cues fire, narration speaks, then the player waits before the next beat.
export interface SkitBeat {
  // Optional stage setup applied at the start of this beat.
  stage?: SkitStage;
  // Optional phase / enemy overrides applied at the start of this beat.
  phase?: GamePhase;
  enemies?: SkitEnemyDef[];
  // Cues fired immediately when the beat starts.
  cues?: DirectorCue[];
  // Staggered action bursts (fired delayMs after beat start, in parallel with narration).
  actions?: SkitAction[];
  // Narration line spoken during this beat.
  narration?: { speaker: string; text: string };
  // How to wait before the next beat:
  //   "speech" (default) — wait for the TV to finish speaking this beat's narration
  //   "timer"            — wait delayMs (default 1000)
  //   "none"             — advance immediately (next beat's cues still fire on schedule)
  wait?: 'speech' | 'timer' | 'none';
  waitMs?: number;
  // End the skit (restore the previous game state) after this beat. Defaults to true on the last beat.
  end?: boolean;
}

// A complete skit cartridge.
export interface SkitCartridge {
  id: string;
  menuLabel: string;
  title: string;
  description?: string;
  cast: SkitCastMember[];
  stages?: Record<string, SkitStageInline>;
  beats: SkitBeat[];
}

// Summary sent to clients so the TV can render the skit menu dynamically.
export interface SkitSummary {
  id: string;
  menuLabel: string;
  title: string;
  description: string;
}