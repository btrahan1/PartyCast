import { HERO_CLASSES } from '../src/shared/classes';
import type { SkitCartridge, SkitCastMember, SkitStage, SkitEnemyDef } from '../src/shared/skit-types';
import type {
  CampaignCartridge,
  DirectorCue,
  EnemyState,
  GameState,
  HeroCareerStats,
  HeroClassId,
  PlayerState,
  SceneConfig
} from '../src/shared/types';
import type { CampaignLoader } from './campaign-loader';

// Host callbacks the player needs from the owning game instance.
export interface SkitPlayerHost {
  getState(): GameState;
  getActiveCartridge(): CampaignCartridge;
  setActiveCartridge(cart: CampaignCartridge): void;
  broadcastState(): void;
  broadcastCues(cues: DirectorCue[]): void;
  addLog(speaker: string, text: string, kind?: 'dm' | 'combat' | 'system' | 'player'): void;
  runAfterTvSpeech(fn: () => void, pauseAfterSpeechMs?: number): void;
  clearAllTimers(): void;
  clearModals(): void;
  endSkit(): void;
  getLoader(): CampaignLoader;
}

function emptyCareerStats(): HeroCareerStats {
  return {
    kills: 0,
    damageDealt: 0,
    healingDone: 0,
    crits: 0,
    fumbles: 0,
    riddlesSolved: 0,
    adventuresCompleted: 0
  };
}

// The generic skit "player": interprets a SkitCartridge and drives the TV stage.
// Replaces the four hand-coded play*Skit() methods with one data-driven interpreter.
export class SkitPlayer {
  private host: SkitPlayerHost;
  private timers: NodeJS.Timeout[] = [];
  private activeCutsceneId = 0;
  private cutsceneIdRef: () => number;

  constructor(host: SkitPlayerHost, cutsceneIdRef: () => number) {
    this.host = host;
    this.cutsceneIdRef = cutsceneIdRef;
  }

  public cancel(): void {
    this.activeCutsceneId++;
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
  }

  private scheduleTimer(delayMs: number, myCutscene: number, fn: () => void): void {
    const t = setTimeout(() => {
      if (this.activeCutsceneId !== myCutscene) return;
      fn();
    }, delayMs);
    this.timers.push(t);
  }

  private buildCastPlayer(member: SkitCastMember): PlayerState {
    const classId = (member.classId || 'knight') as HeroClassId;
    const spec = HERO_CLASSES[classId];
    return {
      id: member.id,
      name: member.name,
      classId,
      hp: spec.baseHp,
      maxHp: spec.baseHp,
      mana: spec.baseMana,
      maxMana: spec.baseMana,
      ac: spec.ac,
      bonusDamage: 3,
      attackBonus: 2,
      purchasedUpgrades: [],
      level: member.level ?? 3,
      xp: member.xp ?? 40,
      xpToNext: member.xpToNext ?? 220,
      gold: member.gold ?? 120,
      potions: member.potions ?? 2,
      shielded: false,
      connected: true,
      isBot: true,
      x: member.x ?? 0,
      z: member.z ?? 3.5,
      titles: [],
      careerStats: emptyCareerStats()
    };
  }

  private buildEnemy(def: SkitEnemyDef): EnemyState {
    const hp = def.hp ?? 50;
    return {
      id: def.id,
      name: def.name,
      modelUrl: def.modelUrl,
      weaponUrl: def.weaponUrl,
      hp,
      maxHp: def.maxHp ?? hp,
      ac: def.ac ?? 14,
      attackBonus: def.attackBonus ?? 6,
      damageDice: def.damageDice ?? '2d6+3',
      isBoss: def.isBoss ?? false,
      x: def.x ?? 0,
      z: def.z ?? 0,
      alive: true
    };
  }

  private isCampaignRef(stage: SkitStage): stage is { campaign: string; scene: number } {
    return typeof (stage as any).campaign === 'string';
  }

  private applyStage(stage: SkitStage, myCutscene: number): void {
    const state = this.host.getState();
    if (this.isCampaignRef(stage)) {
      const cart = this.host.getLoader().getCartridgeClone(stage.campaign, 'short');
      if (!cart) {
        console.warn(`[SkitPlayer] Skit stage references unknown campaign "${stage.campaign}"`);
        return;
      }
      const idx = stage.scene < 0 ? cart.scenes.length + stage.scene : stage.scene;
      const clamped = Math.max(0, Math.min(idx, cart.scenes.length - 1));
      this.host.setActiveCartridge(cart);
      state.activeCampaignId = cart.id;
      state.sceneIndex = clamped;
      state.totalScenes = cart.scenes.length;
      state.scene = cart.scenes[clamped];
    } else {
      // Inline stage: build a SceneConfig (no POIs) and swap it in.
      const scene: SceneConfig = {
        id: stage.id,
        title: stage.title,
        subtitle: stage.subtitle || '',
        biome: stage.biome,
        weather: stage.weather,
        stageTier: stage.stageTier,
        groundColor: stage.groundColor,
        fogColor: stage.fogColor,
        ambientAudio: stage.ambientAudio || '/audio/sfx/amb_dungeon.mp3',
        travelIn: stage.travelIn,
        props: stage.props || [],
        pois: []
      };
      state.scene = scene;
      state.sceneIndex = 0;
      state.totalScenes = 1;
    }
  }

  public play(skit: SkitCartridge): void {
    this.cancel();
    const myCutscene = ++this.activeCutsceneId;
    const state = this.host.getState();

    // Snapshot the live game so a skit never disrupts an active session.
    // (The host owns promoBackup; we just ask it to snapshot before we mutate.)
    this.host.clearAllTimers();
    this.host.clearModals();

    // Build the cast.
    const castPlayers: PlayerState[] = skit.cast
      .filter((m) => m.classId)
      .map((m) => this.buildCastPlayer(m));

    // Apply the first beat's stage/cast setup, then walk beats sequentially.
    const beats = skit.beats;
    const runBeat = (idx: number) => {
      if (this.activeCutsceneId !== myCutscene) return;
      if (idx >= beats.length) {
        this.finish();
        return;
      }
      const beat = beats[idx];

      // Stage / phase / enemies / cast setup.
      if (beat.stage) this.applyStage(beat.stage, myCutscene);
      if (beat.phase) state.phase = beat.phase;
      if (beat.enemies) state.enemies = beat.enemies.map((e) => this.buildEnemy(e));
      if (idx === 0 && castPlayers.length > 0) {
        state.players = castPlayers;
      }

      // Fire the beat's opening cues.
      if (beat.cues && beat.cues.length) this.host.broadcastCues(beat.cues);

      // Schedule staggered action bursts (optionally swapping the stage mid-beat).
      if (beat.actions) {
        for (const action of beat.actions) {
          this.scheduleTimer(action.delayMs, myCutscene, () => {
            let stateChanged = false;
            if (action.stage) {
              this.applyStage(action.stage, myCutscene);
              stateChanged = true;
            }
            if (action.enemies) {
              this.host.getState().enemies = action.enemies.map((e) => this.buildEnemy(e));
              stateChanged = true;
            }
            if (stateChanged) this.host.broadcastState();
            if (action.cues && action.cues.length) this.host.broadcastCues(action.cues);
          });
        }
      }

      // Narration.
      const isLast = idx === beats.length - 1;
      const shouldEnd = beat.end !== undefined ? beat.end : isLast;
      if (beat.narration) {
        this.host.addLog(beat.narration.speaker, beat.narration.text, 'dm');
      }
      this.host.broadcastState();

      // Wait, then advance or finish.
      const advance = () => {
        if (this.activeCutsceneId !== myCutscene) return;
        if (shouldEnd) {
          this.finish();
        } else {
          runBeat(idx + 1);
        }
      };

      const waitMode = beat.wait || (beat.narration ? 'speech' : 'timer');
      if (waitMode === 'speech' && beat.narration) {
        this.host.runAfterTvSpeech(advance, beat.waitMs ?? 450);
      } else if (waitMode === 'timer') {
        this.scheduleTimer(beat.waitMs ?? 1000, myCutscene, advance);
      } else {
        // 'none' — advance on the next tick so cue ordering stays sane.
        this.scheduleTimer(0, myCutscene, advance);
      }
    };

    runBeat(0);
  }

  private finish(): void {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
    this.host.endSkit();
  }
}