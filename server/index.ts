import express from 'express';
import http from 'http';
import os from 'os';
import fs from 'fs';
import crypto from 'crypto';
import { execFile } from 'child_process';
import { promisify } from 'util';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import QRCode from 'qrcode';

const execFileAsync = promisify(execFile);
const EDGE_TTS_BIN = 'C:\\Projects\\3DLLMStudio\\generator_env\\Scripts\\edge-tts.exe';

const VOICE_PRESETS: Record<string, { voice: string; pitch: string; rate: string }> = {
  sage: { voice: 'en-US-ChristopherNeural', pitch: '-14Hz', rate: '-9%' },
  baritone: { voice: 'en-US-SteffanNeural', pitch: '-16Hz', rate: '-10%' },
  british: { voice: 'en-GB-RyanNeural', pitch: '-12Hz', rate: '-7%' },
  villain: { voice: 'en-US-GuyNeural', pitch: '-18Hz', rate: '-10%' },
  innkeeper: { voice: 'en-GB-ThomasNeural', pitch: '-4Hz', rate: '+2%' },
  hero_knight: { voice: 'en-GB-RyanNeural', pitch: '-4Hz', rate: '+0%' },
  hero_mage: { voice: 'en-US-AriaNeural', pitch: '+4Hz', rate: '+2%' },
  hero_bard: { voice: 'en-US-AndrewNeural', pitch: '+2Hz', rate: '+4%' },
  hero_barbarian: { voice: 'en-US-GuyNeural', pitch: '-10Hz', rate: '-2%' },
  hero_paladin: { voice: 'en-GB-SoniaNeural', pitch: '+2Hz', rate: '+0%' }
};
import { HERO_CLASSES } from '../src/shared/classes';
import { applyXpToPlayer, xpRequiredForNextLevel } from '../src/shared/progression';
import type {
  ActiveRollEvent,
  AdventureLength,
  BotBrainMode,
  CampaignAward,
  CampaignCartridge,
  ClientMessage,
  DirectorCue,
  EnemyTemplate,
  GameState,
  HeroCareerStats,
  HeroClassId,
  NarrationEntry,
  PlayerState,
  PromoId,
  ServerMessage,
  ShopItem,
  TravelStyle
} from '../src/shared/types';
import { CampaignLoader } from './campaign-loader';
import { AIDungeonMaster } from './ai-dm';
import { BotBrain } from './bot-brain';
import { PersistenceManager } from './persistence';
import { AdventureForge } from './adventure-forge';
import { KokoroOfflineTTS } from './kokoro-tts';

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

const DEFAULT_SHOP_ITEMS: ShopItem[] = [
  {
    id: 'shop_potion',
    name: 'Spiced Healing Potion',
    icon: '🧪',
    description: 'Adds +1 Potion to your belt (heals 2d6+6 HP & +5 Mana anytime).',
    cost: 25,
    effect: 'potion',
    repeatable: true
  },
  {
    id: 'shop_oil',
    name: 'Runed Weapon Oil',
    icon: '⚔️',
    description: 'Permanent +3 Bonus Damage on all your attacks & spells!',
    cost: 50,
    effect: 'weapon_oil'
  },
  {
    id: 'shop_charm',
    name: 'Mithril Aegis Charm',
    icon: '🛡️',
    description: 'Permanent +2 Armor Class & +8 Max HP (heals +8 HP now)!',
    cost: 45,
    effect: 'mithril_charm'
  },
  {
    id: 'shop_elixir',
    name: 'Arcane Starlight Elixir',
    icon: '🔮',
    description: 'Permanent +6 Max Mana & restores your Mana to full!',
    cost: 35,
    effect: 'arcane_elixir'
  }
];

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const CAMPAIGNS_DIR = path.join(ROOT_DIR, 'campaigns');
const PORT = Number(process.env.PORT || 3000);

function getLanIp(): string {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    const list = nets[name] || [];
    for (const net of list) {
      if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('172.19.') && !net.address.startsWith('169.254.')) {
        return net.address;
      }
    }
  }
  return '127.0.0.1';
}

function rollD20(): number {
  return Math.floor(Math.random() * 20) + 1;
}

function rollDice(expr: string, doubleDice = false): number {
  const m = expr.match(/^(\d+)d(\d+)([+-]\d+)?$/i);
  if (!m) return 6;
  const count = parseInt(m[1], 10) * (doubleDice ? 2 : 1);
  const sides = parseInt(m[2], 10);
  const mod = m[3] ? parseInt(m[3], 10) : 0;
  let total = mod;
  for (let i = 0; i < count; i++) {
    total += Math.floor(Math.random() * sides) + 1;
  }
  return Math.max(1, total);
}

function getFormationPos(index: number, centerX = 0, centerZ = 4.5): { x: number; z: number } {
  const offsets = [
    { x: 0, z: 0 },
    { x: -2.4, z: 0.7 },
    { x: 2.4, z: 0.7 },
    { x: -4.2, z: 1.8 },
    { x: 4.2, z: 1.8 },
    { x: 0, z: 2.2 }
  ];
  const off = offsets[index % offsets.length];
  return { x: Number((centerX + off.x).toFixed(2)), z: Number((centerZ + off.z).toFixed(2)) };
}

class PartyCastGame {
  private loader: CampaignLoader;
  private persistence: PersistenceManager;
  private activeCartridge!: CampaignCartridge;
  private activeEnemyTemplates = new Map<string, EnemyTemplate>();
  private aiDm = new AIDungeonMaster();
  private state: GameState;
  private clients = new Set<WebSocket>();
  private tvSockets = new Set<WebSocket>();
  private socketPlayerMap = new Map<WebSocket, string>();
  private enemyTurnTimer: NodeJS.Timeout | null = null;
  private speechSafetyTimer: NodeJS.Timeout | null = null;
  private pendingAfterSpeech: (() => void) | null = null;
  private pendingSpeechId: string | null = null;
  private lastNarrationId = '';
  private lastNarrationAt = 0;
  private tvAudioBusy = false;
  private cutsceneId = 0;
  private cutsceneActive = false;
  private pendingTravelSceneIdx: number | null = null;
  private promoBackup: { cartridge: CampaignCartridge; state: GameState } | null = null;
  private promoTimers: NodeJS.Timeout[] = [];
  private spectatorTimer: NodeJS.Timeout | null = null;
  private spectatorBusy = false;
  private spectatorVisitedPois = new Set<string>();
  private botBrainMode: BotBrainMode = 'tactical';
  private adventureLength: AdventureLength = 'medium';
  private botTurnInFlight = new Set<string>();
  private pendingLlmRequests = new Map<string, { resolve: (val: string | null) => void; timer: NodeJS.Timeout }>();

  constructor(loader: CampaignLoader, persistence: PersistenceManager, joinUrl: string, qrDataUrl: string) {
    this.loader = loader;
    this.persistence = persistence;
    this.state = this.createInitialState(joinUrl, qrDataUrl);
    this.aiDm.webllmInvoker = (systemPrompt, userPrompt, maxTokens) =>
      this.invokeTvWebLlm(systemPrompt, userPrompt, maxTokens);
  }

  private invokeTvWebLlm(systemPrompt: string, userPrompt: string, maxTokens: number): Promise<string | null> {
    const tvWs = Array.from(this.tvSockets).find((ws) => ws.readyState === WebSocket.OPEN);
    if (!tvWs) return Promise.resolve(null);
    const reqId = `llm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    return new Promise<string | null>((resolve) => {
      const timer = setTimeout(() => {
        this.pendingLlmRequests.delete(reqId);
        resolve(null);
      }, 22000);
      this.pendingLlmRequests.set(reqId, { resolve, timer });
      this.sendTo(tvWs, { type: 'llm.request', reqId, systemPrompt, userPrompt, maxTokens });
    });
  }

  private createInitialState(joinUrl: string, qrDataUrl: string, campaignId?: string): GameState {
    const summaries = this.loader.listSummaries();
    this.activeCartridge = this.loader.getCartridgeClone(campaignId, this.adventureLength);
    this.activeEnemyTemplates.clear();
    const activeSummary = this.loader.getSummary(this.activeCartridge.id);

    return {
      phase: 'lobby',
      joinUrl,
      qrDataUrl,
      aiOnline: this.aiDm.online,
      aiModelName: this.aiDm.modelName,
      llmProvider: this.aiDm.provider,
      activeLlmModelId: this.aiDm.activeModelId,
      availableLocalModels: this.aiDm.availableLocalModels,
      botBrainMode: this.botBrainMode,
      adventureLength: this.adventureLength,
      spectatorMode: false,
      activeCampaignId: this.activeCartridge.id,
      activeCampaign: activeSummary,
      availableCampaigns: summaries,
      savedHeroes: this.persistence.loadHeroes(),
      savedSessions: this.persistence.listSessions(),
      chronicle: this.persistence.loadChronicle(),
      victoryAwards: [],
      victoryEpilogue: undefined,
      sceneIndex: 0,
      totalScenes: this.activeCartridge.scenes.length,
      scene: this.activeCartridge.scenes[0],
      players: [],
      enemies: [],
      turnOrder: [],
      activeTurnIndex: 0,
      roundNumber: 1,
      dmSpeaker: 'Dungeon Master',
      dmNarration: this.activeCartridge.lobbyIntro || `Welcome to ${this.activeCartridge.title}! Scan the QR code to join!`,
      dmThinking: false,
      narrationLog: [
        {
          id: `init_${Date.now()}`,
          speaker: 'Dungeon Master',
          text: this.activeCartridge.lobbyIntro || `Welcome to ${this.activeCartridge.title}!`,
          timestamp: Date.now(),
          kind: 'dm'
        }
      ],
      lastRoll: null,
      pendingSkillCheck: null,
      activeShop: null,
      activeDilemma: null,
      activeRiddle: null
    };
  }

  private clearModals(): void {
    this.state.pendingSkillCheck = null;
    this.state.activeShop = null;
    this.state.activeDilemma = null;
    this.state.activeRiddle = null;
  }

  public reloadCampaigns(selectId?: string): void {
    const summaries = this.loader.reload();
    this.state.availableCampaigns = summaries;
    if (selectId) {
      this.selectCampaign(selectId);
    } else {
      this.broadcastState();
    }
  }

  private selectCampaign(campaignId: string): void {
    this.cutsceneId++;
    this.pendingTravelSceneIdx = null;
    this.clearAllTimers();
    const existingPlayers = this.state.players;
    const { joinUrl, qrDataUrl } = this.state;

    this.state = this.createInitialState(joinUrl, qrDataUrl, campaignId);
    // Keep already-joined family heroes AND their persistent Level/Gear/Gold when starting a new campaign!
    existingPlayers.forEach((p, idx) => {
      const pos = getFormationPos(idx);
      p.hp = p.maxHp;
      p.mana = p.maxMana;
      p.shielded = false;
      p.secretWhisper = undefined;
      p.x = pos.x;
      p.z = pos.z;
    });
    this.state.players = existingPlayers;

    this.broadcastCues([{ type: 'cutscene.end' }]);
    this.addLog(
      'Dungeon Master',
      `Loaded "${this.activeCartridge.title}" (${this.adventureLength.toUpperCase()} — ${this.activeCartridge.scenes.length} Acts). ${this.activeCartridge.tagline}`,
      'system'
    );
    this.broadcastState();
  }

  private setAdventureLength(length: AdventureLength): void {
    const clean: AdventureLength = length === 'short' || length === 'long' ? length : 'medium';
    if (this.adventureLength === clean) return;
    this.adventureLength = clean;
    this.selectCampaign(this.state.activeCampaignId);
  }

  public addClient(ws: WebSocket): void {
    this.clients.add(ws);
    this.state.aiOnline = this.aiDm.online;
    this.sendTo(ws, { type: 'state', state: this.state });
  }

  public removeClient(ws: WebSocket): void {
    this.clients.delete(ws);
    this.tvSockets.delete(ws);
    if (this.tvSockets.size === 0 && this.tvAudioBusy) {
      this.onTvAudioState(false);
    }
    const pid = this.socketPlayerMap.get(ws);
    if (pid) {
      this.socketPlayerMap.delete(ws);
      const p = this.state.players.find((pl) => pl.id === pid);
      if (p && !p.isBot) {
        p.connected = false;
        this.broadcastState();
      }
    }
  }

  private sendTo(ws: WebSocket, msg: ServerMessage): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }

  private broadcastState(): void {
    this.state.aiOnline = this.aiDm.online;
    this.state.aiModelName = this.aiDm.modelName;
    this.state.llmProvider = this.aiDm.provider;
    this.state.activeLlmModelId = this.aiDm.activeModelId;
    this.state.availableLocalModels = this.aiDm.availableLocalModels;
    const payload = JSON.stringify({ type: 'state', state: this.state } satisfies ServerMessage);
    for (const ws of this.clients) {
      if (ws.readyState === WebSocket.OPEN) ws.send(payload);
    }
  }

  private broadcastCues(cues: DirectorCue[]): void {
    if (!cues.length) return;
    const payload = JSON.stringify({ type: 'cues', cues } satisfies ServerMessage);
    for (const ws of this.clients) {
      if (ws.readyState === WebSocket.OPEN) ws.send(payload);
    }
  }

  private addLog(speaker: string, text: string, kind: NarrationEntry['kind'] = 'dm'): void {
    const id = `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    this.lastNarrationId = id;
    this.lastNarrationAt = Date.now();
    this.state.dmSpeaker = speaker;
    this.state.dmNarration = text;
    this.state.narrationLog.unshift({
      id,
      speaker,
      text,
      timestamp: Date.now(),
      kind
    });
    if (this.state.narrationLog.length > 25) {
      this.state.narrationLog.length = 25;
    }
  }

  private onTvAudioState(busy: boolean, narrationId?: string): void {
    this.tvAudioBusy = busy;
    if (!busy && this.pendingAfterSpeech) {
      // Ignore stale busy:false from an earlier line while the newest narration is still loading/speaking!
      if (this.pendingSpeechId && narrationId && narrationId !== this.pendingSpeechId) {
        return;
      }
      if (this.speechSafetyTimer) {
        clearTimeout(this.speechSafetyTimer);
        this.speechSafetyTimer = null;
      }
      const fn = this.pendingAfterSpeech;
      this.pendingAfterSpeech = null;
      this.pendingSpeechId = null;
      fn();
    }
  }

  private runAfterTvSpeech(fn: () => void, pauseAfterSpeechMs = 450): void {
    if (this.enemyTurnTimer) clearTimeout(this.enemyTurnTimer);
    if (this.speechSafetyTimer) clearTimeout(this.speechSafetyTimer);
    this.pendingAfterSpeech = null;
    this.pendingSpeechId = null;

    if (this.tvSockets.size === 0) {
      this.enemyTurnTimer = setTimeout(fn, 1100);
      return;
    }

    const trigger = () => {
      if (this.speechSafetyTimer) {
        clearTimeout(this.speechSafetyTimer);
        this.speechSafetyTimer = null;
      }
      this.pendingAfterSpeech = null;
      this.pendingSpeechId = null;
      this.enemyTurnTimer = setTimeout(fn, pauseAfterSpeechMs);
    };

    this.pendingAfterSpeech = trigger;
    this.pendingSpeechId = this.lastNarrationId || null;
    // Safety fallback in case TV audio autoplay hasn't unlocked yet or tab disconnects
    this.speechSafetyTimer = setTimeout(() => {
      if (this.pendingAfterSpeech === trigger) {
        trigger();
      }
    }, 14000);
  }

  private clearAllTimers(): void {
    if (this.enemyTurnTimer) clearTimeout(this.enemyTurnTimer);
    if (this.speechSafetyTimer) clearTimeout(this.speechSafetyTimer);
    for (const t of this.promoTimers) clearTimeout(t);
    this.promoTimers = [];
    this.enemyTurnTimer = null;
    this.speechSafetyTimer = null;
    this.pendingAfterSpeech = null;
    this.pendingSpeechId = null;
  }

  public async handleMessage(ws: WebSocket, msg: ClientMessage): Promise<void> {
    switch (msg.type) {
      case 'register':
        if (msg.role === 'tv') {
          this.tvSockets.add(ws);
        } else if (msg.role === 'player' && msg.playerId) {
          this.socketPlayerMap.set(ws, msg.playerId);
          const existing = this.state.players.find((p) => p.id === msg.playerId);
          if (existing) {
            existing.connected = true;
            this.broadcastState();
          }
        }
        break;

      case 'tv.audio_state':
        this.onTvAudioState(msg.busy, msg.narrationId);
        break;

      case 'player.join':
        this.handlePlayerJoin(ws, msg.playerId, msg.name, msg.classId, !!msg.isBot, msg.heroId);
        break;

      case 'player.claim_hero':
        this.handleClaimHero(ws, msg.playerId, msg.heroId);
        break;

      case 'player.leave':
        this.handlePlayerLeave(msg.playerId);
        break;

      case 'player.set_autoplay':
        this.handleSetAutoPlay(msg.playerId, !!msg.enabled);
        break;

      case 'host.clear_party':
        this.clearPartyAndReset();
        break;

      case 'host.set_adventure_length':
        this.setAdventureLength(msg.length);
        break;

      case 'host.save_session':
        this.saveNamedSession(msg.name);
        break;

      case 'host.resume_session':
        await this.resumeSavedSession(msg.sessionId);
        break;

      case 'host.delete_session':
        this.state.savedSessions = this.persistence.deleteSession(msg.sessionId);
        this.broadcastState();
        break;

      case 'host.delete_hero':
        this.state.savedHeroes = this.persistence.deleteHero(msg.heroId);
        this.broadcastState();
        break;

      case 'host.quick_fill_bots':
        this.quickFillParty(msg.count);
        break;

      case 'host.set_bot_brain':
        this.botBrainMode = msg.mode === 'qwen' ? 'qwen' : 'tactical';
        this.state.botBrainMode = this.botBrainMode;
        this.addLog(
          'Dungeon Master',
          this.botBrainMode === 'qwen'
            ? 'Bot Companion Brain switched to Qwen 27B AI! Companions now strategize and call out in-character battle cries.'
            : 'Bot Companion Brain switched to Smart Tactical AI (instant class-aware healing, AoE, and target focus).',
          'system'
        );
        this.broadcastState();
        break;

      case 'host.set_llm_model':
        this.aiDm.setModel(msg.provider, msg.modelId);
        this.addLog(
          'Dungeon Master',
          msg.provider === 'webllm'
            ? `🌐 Switched AI Dungeon Master to In-Browser WebGPU (${this.aiDm.modelName})!`
            : `⚡ Switched AI Dungeon Master to Local Server model: ${msg.modelId}!`,
          'system'
        );
        this.broadcastState();
        break;

      case 'tv.llm_response': {
        if (msg.error) {
          console.warn('[PartyCast] WebGPU LLM response error:', msg.error);
        }
        const pending = this.pendingLlmRequests.get(msg.reqId);
        if (pending) {
          clearTimeout(pending.timer);
          this.pendingLlmRequests.delete(msg.reqId);
          pending.resolve(msg.content || null);
        }
        break;
      }

      case 'host.select_campaign':
        this.selectCampaign(msg.campaignId);
        break;

      case 'host.reload_campaigns':
        this.reloadCampaigns();
        break;

      case 'host.start_adventure':
        this.startAdventure();
        break;

      case 'host.start_spectator':
        this.startSpectatorMode();
        break;

      case 'host.stop_spectator':
        this.stopSpectatorMode(false);
        break;

      case 'host.trigger_poi':
        if (this.state.phase === 'explore') {
          for (const p of this.state.scene.pois) p.votes = [];
          await this.resolvePoi(msg.poiId);
        }
        break;

      case 'host.play_cutscene':
        this.playOpeningCutscene();
        break;

      case 'host.play_promo':
        if (msg.promoId === 'horde') {
          this.playHordePromoCommercial();
        } else if (msg.promoId === 'holiday_birthday') {
          this.playHolidayBirthdaySkit();
        } else {
          this.playPromoCommercial();
        }
        break;

      case 'host.skip_cutscene':
        this.skipCutscene();
        break;

      case 'host.trigger_ambush':
        this.startCombat();
        break;

      case 'host.next_scene':
        this.advanceScene();
        break;

      case 'host.reset_game':
        this.resetGame();
        break;

      case 'host.send_whisper': {
        const target = this.state.players.find((p) => p.id === msg.playerId);
        if (target) {
          target.secretWhisper = msg.text;
          this.broadcastState();
        }
        break;
      }

      case 'player.vote_poi':
        await this.handleVotePoi(msg.playerId, msg.poiId);
        break;

      case 'player.custom_action':
        await this.handleCustomAction(msg.playerId, msg.text);
        break;

      case 'player.combat_action':
        await this.handleCombatAction(msg.playerId, msg.abilityId, msg.targetId, msg.customText);
        break;

      case 'player.bot_turn':
        await this.executeBotTurn(msg.playerId);
        break;

      case 'player.use_potion':
        this.handleUsePotion(msg.playerId);
        break;

      case 'player.skill_roll':
        await this.handlePendingSkillRoll(msg.playerId);
        break;

      case 'player.shop_buy':
        this.handleShopBuy(msg.playerId, msg.itemId);
        break;

      case 'player.shop_close':
        if (this.state.activeShop) {
          this.state.activeShop = null;
          this.broadcastState();
        }
        break;

      case 'player.dilemma_vote':
        this.handleDilemmaVote(msg.playerId, msg.optionId);
        break;

      case 'player.riddle_answer':
        await this.handleRiddleAnswer(msg.playerId, msg.answer);
        break;

      case 'host.resolve_skill_check':
        if (this.state.pendingSkillCheck) {
          await this.handlePendingSkillRoll(this.state.pendingSkillCheck.playerId);
        }
        break;

      case 'host.resolve_dilemma':
        if (this.state.activeDilemma) {
          this.resolveDilemma(msg.optionId);
        }
        break;

      case 'host.riddle_answer':
        await this.handleRiddleAnswer('host_dm', msg.answer);
        break;

      case 'host.close_modal':
        this.clearModals();
        this.broadcastState();
        break;
    }
  }

  private handlePlayerJoin(
    ws: WebSocket,
    playerId: string,
    name: string,
    classId: HeroClassId,
    isBot: boolean,
    requestedHeroId?: string
  ): void {
    const spec = HERO_CLASSES[classId] || HERO_CLASSES.knight;
    const cleanName = (name || spec.name).trim().slice(0, 18);
    const saved = requestedHeroId
      ? this.persistence.loadHeroes().find((h) => h.heroId === requestedHeroId)
      : undefined;

    let existing = this.state.players.find((p) => p.id === playerId);
    const heroId = saved?.heroId || `hero_${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${spec.id}`;

    if (existing) {
      existing.heroId = heroId;
      existing.name = saved?.name || cleanName;
      existing.classId = saved?.classId || spec.id;
      existing.maxHp = saved?.maxHp ?? spec.baseHp;
      existing.hp = existing.maxHp;
      existing.maxMana = saved?.maxMana ?? spec.baseMana;
      existing.mana = existing.maxMana;
      existing.ac = saved?.ac ?? spec.ac;
      existing.bonusDamage = saved?.bonusDamage ?? 0;
      existing.attackBonus = saved?.attackBonus ?? 0;
      existing.purchasedUpgrades = saved ? [...saved.purchasedUpgrades] : [];
      existing.level = saved?.level ?? 1;
      existing.xp = saved?.xp ?? 0;
      existing.xpToNext = saved?.xpToNext ?? xpRequiredForNextLevel(existing.level);
      existing.gold = saved?.gold ?? 25;
      existing.potions = saved?.potions ?? 2;
      existing.titles = saved ? [...saved.titles] : [];
      existing.careerStats = saved ? { ...saved.careerStats } : emptyCareerStats();
      existing.connected = true;
      existing.isBot = isBot;
    } else {
      const pos = getFormationPos(this.state.players.length);
      const lvl = saved?.level ?? 1;
      existing = {
        id: playerId,
        heroId,
        name: saved?.name || cleanName,
        classId: saved?.classId || spec.id,
        hp: saved?.maxHp ?? spec.baseHp,
        maxHp: saved?.maxHp ?? spec.baseHp,
        mana: saved?.maxMana ?? spec.baseMana,
        maxMana: saved?.maxMana ?? spec.baseMana,
        ac: saved?.ac ?? spec.ac,
        bonusDamage: saved?.bonusDamage ?? 0,
        attackBonus: saved?.attackBonus ?? 0,
        purchasedUpgrades: saved ? [...saved.purchasedUpgrades] : [],
        level: lvl,
        xp: saved?.xp ?? 0,
        xpToNext: saved?.xpToNext ?? xpRequiredForNextLevel(lvl),
        gold: saved?.gold ?? 25,
        potions: saved?.potions ?? 2,
        shielded: false,
        connected: true,
        isBot,
        x: pos.x,
        z: pos.z,
        titles: saved ? [...saved.titles] : [],
        careerStats: saved ? { ...saved.careerStats } : emptyCareerStats()
      };
      this.state.players.push(existing);
    }

    if (!isBot) {
      this.socketPlayerMap.set(ws, playerId);
      this.state.savedHeroes = this.persistence.upsertPlayersToRoster([existing]);
    }

    const lvlTag = existing.level > 1 ? ` (Lv.${existing.level} Veteran!)` : '';
    this.addLog('Dungeon Master', `${existing.name} the ${HERO_CLASSES[existing.classId].name}${lvlTag} joins the party!`, 'system');
    this.broadcastCues([
      { type: 'actor.cheer', actorId: existing.id },
      { type: 'sfx.play', sfx: 'buff_apply' }
    ]);
    this.broadcastState();
  }

  private handleClaimHero(ws: WebSocket, phonePlayerId: string, heroId: string): void {
    // Case 1: Hero is already standing on the stage (e.g. from a resumed saved session!) — bind this phone directly to them!
    const inParty = this.state.players.find((p) => p.heroId === heroId || p.id === heroId);
    if (inParty) {
      const oldId = inParty.id;
      inParty.id = phonePlayerId;
      inParty.connected = true;
      inParty.isBot = false;
      // Update turnOrder / skillCheck references cleanly
      for (const t of this.state.turnOrder) {
        if (t.id === oldId) t.id = phonePlayerId;
      }
      if (this.state.pendingSkillCheck?.playerId === oldId) {
        this.state.pendingSkillCheck.playerId = phonePlayerId;
      }
      this.socketPlayerMap.set(ws, phonePlayerId);
      this.addLog('Dungeon Master', `${inParty.name} (Lv.${inParty.level}) has returned to the table!`, 'system');
      this.broadcastCues([{ type: 'actor.cheer', actorId: inParty.id }, { type: 'sfx.play', sfx: 'buff_apply' }]);
      this.broadcastState();
      return;
    }

    // Case 2: Bring a saved veteran hero from the Tavern Ledger into the party!
    const saved = this.persistence.loadHeroes().find((h) => h.heroId === heroId);
    if (!saved) return;
    this.handlePlayerJoin(ws, phonePlayerId, saved.name, saved.classId, false, saved.heroId);
  }

  private quickFillParty(targetCount: number): void {
    const presets: Array<{ name: string; classId: HeroClassId }> = [
      { name: 'Sir Gareth', classId: 'knight' },
      { name: 'Lyra Frost', classId: 'mage' },
      { name: 'Vex Shadow', classId: 'rogue' },
      { name: 'Sister Clara', classId: 'paladin' },
      { name: 'Bjorn Axe', classId: 'barbarian' }
    ];
    for (let i = 0; i < Math.min(5, targetCount); i++) {
      if (this.state.players.length >= targetCount) break;
      const preset = presets[i];
      const botId = `bot_${i + 1}`;
      if (!this.state.players.some((p) => p.id === botId)) {
        const spec = HERO_CLASSES[preset.classId];
        const pos = getFormationPos(this.state.players.length);
        this.state.players.push({
          id: botId,
          name: preset.name,
          classId: preset.classId,
          hp: spec.baseHp,
          maxHp: spec.baseHp,
          mana: spec.baseMana,
          maxMana: spec.baseMana,
          ac: spec.ac,
          bonusDamage: 0,
          attackBonus: 0,
          purchasedUpgrades: [],
          level: 1,
          xp: 0,
          xpToNext: xpRequiredForNextLevel(1),
          gold: 25,
          potions: 2,
          shielded: false,
          connected: true,
          isBot: true,
          x: pos.x,
          z: pos.z,
          titles: [],
          careerStats: emptyCareerStats()
        });
      }
    }
    this.addLog('Dungeon Master', `A full party of ${this.state.players.length} heroes stands ready for adventure!`, 'system');
    this.broadcastState();
  }

  private handlePlayerLeave(playerId: string): void {
    const idx = this.state.players.findIndex((p) => p.id === playerId);
    if (idx === -1) return;
    const [removed] = this.state.players.splice(idx, 1);
    if (!removed.isBot) {
      this.state.savedHeroes = this.persistence.upsertPlayersToRoster([removed]);
    }
    this.state.turnOrder = this.state.turnOrder.filter((t) => !(t.kind === 'player' && t.id === playerId));
    if (this.state.pendingSkillCheck?.playerId === playerId) {
      this.state.pendingSkillCheck = null;
    }
    this.addLog('Dungeon Master', `${removed.name} stepped away from the table to switch heroes.`, 'system');
    this.broadcastState();
  }

  private handleSetAutoPlay(playerId: string, enabled: boolean): void {
    const player = this.state.players.find((p) => p.id === playerId);
    if (!player) return;
    player.autoPlay = enabled;
    this.addLog(
      'Dungeon Master',
      enabled
        ? `🤖 ${player.name} switched to Auto-Play! The AI will control their turns until they take back over.`
        : `🎮 ${player.name} turned Auto-Play OFF and resumed manual control!`,
      'system'
    );
    this.broadcastState();

    // If they just toggled Auto-Play ON during their own active combat turn, act immediately!
    if (enabled && this.state.phase === 'combat') {
      const current = this.state.turnOrder[this.state.activeTurnIndex];
      if (current?.kind === 'player' && current.id === player.id) {
        this.scheduleNextAutoTurnIfNeeded(700);
      }
    }
    // If they have a pending skill check right now, roll it automatically!
    if (enabled && this.state.pendingSkillCheck?.playerId === player.id) {
      setTimeout(() => {
        if (this.state.pendingSkillCheck?.playerId === player.id && player.autoPlay) {
          void this.handlePendingSkillRoll(player.id);
        }
      }, 900);
    }
  }

  private clearPartyAndReset(): void {
    this.stopSpectatorMode(true);
    if (this.state.players.length > 0) {
      this.state.savedHeroes = this.persistence.upsertPlayersToRoster(this.state.players);
    }
    this.cutsceneId++;
    this.cutsceneActive = false;
    this.pendingTravelSceneIdx = null;
    this.promoBackup = null;
    this.clearAllTimers();
    const { joinUrl, qrDataUrl, activeCampaignId } = this.state;
    this.state = this.createInitialState(joinUrl, qrDataUrl, activeCampaignId);
    this.broadcastCues([{ type: 'travel.end' }, { type: 'cutscene.end' }]);
    this.addLog('Dungeon Master', 'Fresh table! All heroes cleared — scan the QR code on your phones to pick a hero!', 'system');
    this.broadcastState();
  }

  private spawnRandomBotParty(count = 5): void {
    const namePools: Record<HeroClassId, string[]> = {
      knight: ['Sir Gareth', 'Dame Evelyn', 'Sir Roland', 'Captain Valor'],
      mage: ['Lyra Frost', 'Aldric Star', 'Zara Ember', 'Merlin Jr.'],
      rogue: ['Vex Shadow', 'Pip Quickstep', 'Nyx Dagger', 'Toby Sneak'],
      paladin: ['Sister Clara', 'Sir Cedric', 'Aurelia Dawn', 'Brother Oak'],
      barbarian: ['Bjorn Axe', 'Freya Storm', 'Grom Hammer', 'Krag Thunder'],
      ranger: ['Rowan Arrow', 'Willow Swift', 'Flint Hawk', 'Kael Trail'],
      druid: ['Bramble Moss', 'Faye Moonleaf', 'Orin Wild', 'Fern Sprout'],
      witch: ['Morganna Hex', 'Hazel Brew', 'Vespera Mist', 'Binx Cackle'],
      bard: ['Barnaby Lute', 'Melody Charm', 'Fable Song', 'Jester Finn'],
      valkyrie: ['Astrid Wing', 'Sigrid Spear', 'Hilda Sky', 'Brynhild']
    };

    const allClasses = Object.keys(HERO_CLASSES) as HeroClassId[];
    // Fisher-Yates shuffle for 5 distinct random classes every movie!
    for (let i = allClasses.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [allClasses[i], allClasses[j]] = [allClasses[j], allClasses[i]];
    }

    const picked = allClasses.slice(0, Math.min(count, allClasses.length));
    this.state.players = picked.map((classId, idx) => {
      const spec = HERO_CLASSES[classId];
      const names = namePools[classId] || [spec.name];
      const heroName = names[Math.floor(Math.random() * names.length)];
      const pos = getFormationPos(idx);
      return {
        id: `spec_bot_${idx + 1}`,
        name: heroName,
        classId,
        hp: spec.baseHp,
        maxHp: spec.baseHp,
        mana: spec.baseMana,
        maxMana: spec.baseMana,
        ac: spec.ac,
        bonusDamage: 0,
        attackBonus: 0,
        purchasedUpgrades: [],
        level: 1,
        xp: 0,
        xpToNext: xpRequiredForNextLevel(1),
        gold: 35,
        potions: 2,
        shielded: false,
        connected: true,
        isBot: true,
        x: pos.x,
        z: pos.z,
        titles: [],
        careerStats: emptyCareerStats()
      };
    });
  }

  private startSpectatorMode(): void {
    this.stopSpectatorMode(true);
    this.cutsceneId++;
    this.cutsceneActive = false;
    this.pendingTravelSceneIdx = null;
    this.promoBackup = null;
    this.clearAllTimers();

    const { joinUrl, qrDataUrl, activeCampaignId } = this.state;
    this.state = this.createInitialState(joinUrl, qrDataUrl, activeCampaignId);
    this.spawnRandomBotParty(5);
    this.state.spectatorMode = true;

    this.addLog(
      'Dungeon Master',
      `🍿 MOVIE MODE STARTED! Five random heroes (${this.state.players.map((p) => p.name).join(', ')}) set off automatically on "${this.activeCartridge.title}"! Sit back and enjoy the show!`,
      'system'
    );
    this.broadcastState();
    this.playOpeningCutscene();

    this.spectatorTimer = setInterval(() => {
      void this.runSpectatorTick();
    }, 2400);
  }

  private stopSpectatorMode(silent = false): void {
    if (this.spectatorTimer) {
      clearInterval(this.spectatorTimer);
      this.spectatorTimer = null;
    }
    this.spectatorBusy = false;
    this.spectatorVisitedPois.clear();
    if (this.state && this.state.spectatorMode) {
      this.state.spectatorMode = false;
      if (!silent) {
        this.addLog('Dungeon Master', '⏹ Movie Mode paused — you now have full manual control of the adventure!', 'system');
        this.broadcastState();
      }
    }
  }

  private async runSpectatorTick(): Promise<void> {
    if (!this.state.spectatorMode) {
      this.stopSpectatorMode(true);
      return;
    }
    if (this.state.phase === 'victory') {
      // Movie finished cleanly! Keep victory awards on screen and stop ticking.
      if (this.spectatorTimer) {
        clearInterval(this.spectatorTimer);
        this.spectatorTimer = null;
      }
      return;
    }
    if (
      this.spectatorBusy ||
      this.cutsceneActive ||
      this.pendingTravelSceneIdx !== null ||
      this.tvAudioBusy ||
      this.pendingAfterSpeech !== null ||
      this.botTurnInFlight.size > 0 ||
      this.state.dmThinking ||
      Date.now() - this.lastNarrationAt < 1400
    ) {
      return;
    }

    if (this.state.phase === 'combat') {
      // Combat is already driven by bots + runAfterTvSpeech; nudge ONLY if genuinely idle!
      if (!this.enemyTurnTimer && !this.pendingAfterSpeech && this.botTurnInFlight.size === 0 && this.isNextTurnAuto()) {
        this.scheduleNextAutoTurnIfNeeded(900);
      }
      return;
    }

    if (this.state.phase !== 'explore') return;

    this.spectatorBusy = true;
    try {
      // 1. Handle open Shop: let up to 2 bots buy an affordable upgrade/potion, then close & mark visited!
      if (this.state.activeShop) {
        const shopKey = `${this.state.scene.id}:${this.state.activeShop.poiId}`;
        this.spectatorVisitedPois.add(shopKey);
        const items = this.state.activeShop.items;
        let purchases = 0;
        for (const bot of this.state.players) {
          if (purchases >= 2) break;
          const affordable = items.find(
            (it) => bot.gold >= it.cost && (it.repeatable || !bot.purchasedUpgrades.includes(it.id))
          );
          if (affordable) {
            this.handleShopBuy(bot.id, affordable.id);
            purchases++;
          }
        }
        this.state.activeShop = null;
        this.broadcastState();
        return;
      }

      // 2. Handle open Dilemma: party picks a fun random choice!
      if (this.state.activeDilemma && this.state.activeDilemma.options.length > 0) {
        const opts = this.state.activeDilemma.options;
        const chosen = opts[Math.floor(Math.random() * opts.length)];
        this.resolveDilemma(chosen.id);
        return;
      }

      // 3. Handle pending Skill Check: roll the d20!
      if (this.state.pendingSkillCheck) {
        await this.handlePendingSkillRoll(this.state.pendingSkillCheck.playerId);
        return;
      }

      // 4. Handle open Stone Oracle Riddle: heroes solve it!
      if (this.state.activeRiddle) {
        const poi = this.state.scene.pois.find((p) => p.id === this.state.activeRiddle?.poiId);
        const answer = poi?.riddleAnswers?.[0] || 'fire';
        const speaker = this.state.players[0]?.id || 'host_dm';
        await this.handleRiddleAnswer(speaker, answer);
        return;
      }

      // 5. Pick the next unresolved POI in natural movie pacing order!
      const priority: Record<string, number> = {
        npc: 1,
        chest: 2,
        shop: 3,
        skill_check: 4,
        dilemma: 5,
        riddle: 6,
        explore: 7,
        combat: 8,
        portal: 9,
        victory: 10
      };

      const available = this.state.scene.pois
        .filter((p) => {
          if (p.resolved) return false;
          const key = `${this.state.scene.id}:${p.id}`;
          if (this.spectatorVisitedPois.has(key)) return false;
          if (p.requiresPoiId) {
            const req = this.state.scene.pois.find((r) => r.id === p.requiresPoiId);
            if (req && !req.resolved) return false;
          }
          return true;
        })
        .sort((a, b) => (priority[a.kind] ?? 50) - (priority[b.kind] ?? 50));

      if (available.length > 0) {
        const next = available[0];
        if (next.kind !== 'portal' && next.kind !== 'combat' && next.kind !== 'victory') {
          this.spectatorVisitedPois.add(`${this.state.scene.id}:${next.id}`);
        }
        await this.resolvePoi(next.id);
      } else if (this.state.sceneIndex < this.activeCartridge.scenes.length - 1) {
        this.advanceScene();
      } else {
        await this.triggerVictory();
      }
    } finally {
      this.spectatorBusy = false;
    }
  }

  private startAdventure(): void {
    this.cutsceneId++;
    this.pendingTravelSceneIdx = null;
    this.clearAllTimers();
    if (this.state.players.length === 0) {
      this.quickFillParty(3);
    }
    this.state.phase = 'explore';
    this.state.sceneIndex = 0;
    this.state.scene = this.activeCartridge.scenes[0];
    this.broadcastCues([
      { type: 'cutscene.end' },
      { type: 'sfx.play', sfx: 'buff_apply' }
    ]);
    this.addLog(
      'Dungeon Master',
      `${this.state.scene.title} begins! ${this.state.scene.subtitle} Vote on your phones where the party should explore first!`,
      'dm'
    );
    this.broadcastState();
  }

  private playOpeningCutscene(): void {
    this.clearAllTimers();
    const myCutscene = ++this.cutsceneId;
    this.cutsceneActive = true;
    this.cutsceneActive = true;

    if (this.state.players.length === 0) {
      this.quickFillParty(3);
    }

    const cs = this.activeCartridge.cutscene;
    this.state.sceneIndex = 0;
    this.state.scene = this.activeCartridge.scenes[0];
    this.state.phase = 'explore';
    this.state.enemies = [];
    this.state.players.forEach((p, idx) => {
      const pos = getFormationPos(idx, 0, 4.6);
      p.x = pos.x;
      p.z = pos.z;
    });

    const playHeroSweepBeat = () => {
      if (this.cutsceneId !== myCutscene) return;
      const heroNames = this.state.players.map((p) => p.name);
      const partyList =
        heroNames.length === 1
          ? heroNames[0]
          : heroNames.length === 2
            ? `${heroNames[0]} and ${heroNames[1]}`
            : `${heroNames.slice(0, -1).join(', ')}, and ${heroNames[heroNames.length - 1]}`;

      this.broadcastCues([
        { type: 'temp.despawn', actorId: 'cameo_villain' },
        { type: 'sfx.play', sfx: 'impact_frost' },
        {
          type: 'camera.orbit',
          lookX: 0,
          lookY: 1.75,
          lookZ: 4.8,
          y: 2.7,
          radius: 4.3,
          startAngle: Math.PI - 0.78,
          endAngle: Math.PI + 0.78,
          duration: 8.0
        },
        { type: 'actor.cheer' },
        { type: 'sfx.play', sfx: 'buff_apply' }
      ]);

      this.addLog(
        'Dungeon Master',
        cs.beat3NarrationTemplate.replace('{partyList}', partyList),
        'dm'
      );
      this.broadcastState();

      this.runAfterTvSpeech(() => {
        if (this.cutsceneId !== myCutscene) return;
        this.cutsceneActive = false;
        this.broadcastCues([{ type: 'cutscene.end' }]);
        this.broadcastState();
      }, 550);
    };

    // BEAT 1: Wide crane sweep over Act I scene
    this.broadcastCues([
      { type: 'cutscene.start', title: cs.titleCard || this.activeCartridge.title.toUpperCase() },
      { type: 'camera.move', x: -11, y: 12.5, z: 12, lookX: 0, lookY: 2.0, lookZ: -3.5, speed: 0.75 }
    ]);
    this.addLog('Dungeon Master', cs.beat1Narration, 'dm');
    this.broadcastState();

    // BEAT 2: Optional Villain Cameo from Cartridge
    this.runAfterTvSpeech(() => {
      if (this.cutsceneId !== myCutscene) return;
      if (!cs.cameo) {
        playHeroSweepBeat();
        return;
      }

      const cameo = cs.cameo;
      const camX = cameo.x > 0 ? cameo.x - 5.2 : cameo.x + 5.2;
      this.broadcastCues([
        {
          type: 'temp.spawn',
          actorId: 'cameo_villain',
          modelUrl: cameo.modelUrl,
          weaponUrl: cameo.weaponUrl,
          x: cameo.x,
          z: cameo.z,
          facing: cameo.facing ?? 0,
          height: cameo.height ?? 3.15,
          color: cameo.color || '#38bdf8',
          value: cameo.name
        },
        { type: 'camera.move', x: camX, y: 4.8, z: cameo.z + 6.2, lookX: cameo.x, lookY: 2.2, lookZ: cameo.z, speed: 1.5 },
        { type: 'sfx.play', sfx: 'mob_undead_aggro' }
      ]);

      if (cameo.projectileFx && cameo.projectileFx !== 'none') {
        setTimeout(() => {
          if (this.cutsceneId !== myCutscene) return;
          this.broadcastCues([
            { type: 'actor.attack', actorId: 'cameo_villain', anim: 'Spellcast_Shoot' },
            {
              type: 'fx.projectile',
              actorId: 'cameo_villain',
              x: cameo.x,
              z: cameo.z,
              lookX: cameo.targetX ?? 0,
              lookZ: cameo.targetZ ?? -1.0,
              fx: cameo.projectileFx
            },
            { type: 'sfx.play', sfx: cameo.projectileFx === 'fire' ? 'cast_fire' : 'cast_frost' }
          ]);
        }, 650);
      }

      this.addLog(cameo.name, cameo.speech, 'dm');
      this.broadcastState();

      this.runAfterTvSpeech(() => playHeroSweepBeat(), 550);
    }, 550);
  }

  private skipCutscene(): void {
    this.cutsceneId++;
    this.cutsceneActive = false;
    this.clearAllTimers();
    if (this.promoBackup) {
      this.endPromoAndRestore();
      return;
    }
    if (this.pendingTravelSceneIdx !== null) {
      const targetIdx = this.pendingTravelSceneIdx;
      this.completeSceneArrival(targetIdx);
      return;
    }
    this.broadcastCues([{ type: 'cutscene.end' }]);
    this.addLog(
      'Dungeon Master',
      'Act I begins! Vote on your phones where the party should explore first!',
      'dm'
    );
    this.broadcastState();
  }

  private schedulePromoTimer(delayMs: number, myCutscene: number, fn: () => void): void {
    const t = setTimeout(() => {
      if (this.cutsceneId !== myCutscene) return;
      fn();
    }, delayMs);
    this.promoTimers.push(t);
  }

  private endPromoAndRestore(): void {
    this.clearAllTimers();
    if (this.promoBackup) {
      this.activeCartridge = this.promoBackup.cartridge;
      this.state = this.promoBackup.state;
      this.promoBackup = null;
    }
    this.broadcastCues([{ type: 'travel.end' }, { type: 'cutscene.end' }]);
    this.broadcastState();
  }

  private playPromoCommercial(): void {
    this.clearAllTimers();
    this.clearModals();
    this.pendingTravelSceneIdx = null;
    const myCutscene = ++this.cutsceneId;

    // Snapshot current game state so playing the 30s promo NEVER disrupts an active session!
    if (!this.promoBackup) {
      this.promoBackup = {
        cartridge: JSON.parse(JSON.stringify(this.activeCartridge)),
        state: JSON.parse(JSON.stringify(this.state))
      };
    }

    const cartTavern = this.loader.getCartridgeClone('tavern-crypt', 'short');
    const cartWinter = this.loader.getCartridgeClone('winterkeep-star', 'short');
    const cartGoblin = this.loader.getCartridgeClone('goblin-invasion', 'short');
    const cartObsidian = this.loader.getCartridgeClone('obsidian-keep', 'short');

    // Assemble all 6 Hero Archetypes in a crisp hero line!
    const showcaseDefs: Array<{ id: string; name: string; classId: HeroClassId; x: number; z: number }> = [
      { id: 'promo_knight', name: 'Sir Gareth', classId: 'knight', x: -5.2, z: 3.9 },
      { id: 'promo_mage', name: 'Lyra Frost', classId: 'mage', x: -3.1, z: 3.5 },
      { id: 'promo_rogue', name: 'Vex Shadow', classId: 'rogue', x: -1.0, z: 3.3 },
      { id: 'promo_paladin', name: 'Sister Clara', classId: 'paladin', x: 1.0, z: 3.3 },
      { id: 'promo_barbarian', name: 'Bjorn Axe', classId: 'barbarian', x: 3.1, z: 3.5 },
      { id: 'promo_ranger', name: 'Rowan Swift', classId: 'ranger', x: 5.2, z: 3.9 }
    ];

    const promoPlayers: PlayerState[] = showcaseDefs.map((d) => {
      const spec = HERO_CLASSES[d.classId];
      return {
        id: d.id,
        name: d.name,
        classId: d.classId,
        hp: spec.baseHp,
        maxHp: spec.baseHp,
        mana: spec.baseMana,
        maxMana: spec.baseMana,
        ac: spec.ac,
        bonusDamage: 3,
        attackBonus: 2,
        purchasedUpgrades: [],
        level: 3,
        xp: 40,
        xpToNext: 220,
        gold: 120,
        potions: 2,
        shielded: false,
        connected: true,
        isBot: true,
        x: d.x,
        z: d.z,
        titles: [],
        careerStats: emptyCareerStats()
      };
    });

    const loadPromoScene = (cart: CampaignCartridge, sceneIdx: number) => {
      this.activeCartridge = cart;
      this.state.activeCampaignId = cart.id;
      this.state.sceneIndex = sceneIdx;
      this.state.totalScenes = cart.scenes.length;
      this.state.scene = cart.scenes[Math.min(sceneIdx, cart.scenes.length - 1)];
      this.state.phase = 'explore';
      this.state.players = promoPlayers;
      this.state.enemies = [];
    };

    // BEAT 6 (~5.5s): Iconic Descent into the Final Crypt + Closing End Card!
    const playBeat6Descent = () => {
      if (this.cutsceneId !== myCutscene) return;
      this.state.enemies = [];
      this.state.phase = 'explore';
      this.broadcastCues([
        { type: 'travel.start', travelStyle: 'stairs' },
        { type: 'music.mood', value: 'victory' },
        { type: 'cutscene.title', value: 'DESCEND INTO THE FINAL CRYPT', title: '🎲 PARTYCAST — GATHER YOUR PARTY!' },
        { type: 'sfx.play', sfx: 'foot_stone' }
      ]);
      this.addLog(
        'Dungeon Master',
        'Descend into the final crypt, and let your legend begin. PartyCast — gather your party tonight!',
        'dm'
      );
      this.broadcastState();

      this.runAfterTvSpeech(() => {
        if (this.cutsceneId !== myCutscene) return;
        this.endPromoAndRestore();
      }, 1500);
    };

    // BEAT 5 (~5.5s): Epic 3D Battle Clash in the Crimson Ossuary!
    const playBeat5Battle = () => {
      if (this.cutsceneId !== myCutscene) return;
      loadPromoScene(cartTavern, cartTavern.scenes.length - 1);
      this.state.phase = 'combat';
      this.state.enemies = [
        {
          id: 'promo_boss_demon',
          name: 'The Crimson Baron',
          modelUrl: '/models/creatures/demon.glb',
          hp: 65,
          maxHp: 65,
          ac: 14,
          attackBonus: 6,
          damageDice: '2d6+4',
          isBoss: true,
          x: 0,
          z: -4.8,
          alive: true
        },
        {
          id: 'promo_boss_golem',
          name: 'Ossuary Golem',
          modelUrl: '/models/chars/enemies/skeleton_golem.glb',
          hp: 36,
          maxHp: 36,
          ac: 13,
          attackBonus: 5,
          damageDice: '1d10+3',
          isBoss: false,
          x: -3.6,
          z: -3.8,
          alive: true
        },
        {
          id: 'promo_boss_lich',
          name: 'Lord Malakor',
          modelUrl: '/models/chars/enemies/necromancer.glb',
          weaponUrl: '/models/weapons/skeleton_staff.glb',
          hp: 40,
          maxHp: 40,
          ac: 14,
          attackBonus: 6,
          damageDice: '2d6+2',
          isBoss: false,
          x: 3.6,
          z: -3.8,
          alive: true
        }
      ];

      this.broadcastCues([
        { type: 'travel.end' },
        { type: 'music.mood', value: 'boss' },
        { type: 'cutscene.title', value: 'ROLL FOR INITIATIVE', title: 'EPIC 3D BOSS BATTLES' },
        {
          type: 'camera.orbit',
          lookX: 0,
          lookY: 1.6,
          lookZ: -1.0,
          y: 6.2,
          radius: 12.2,
          startAngle: -0.55,
          endAngle: 0.55,
          duration: 5.5
        },
        { type: 'sfx.play', sfx: 'mob_undead_aggro' }
      ]);
      this.addLog(
        'Dungeon Master',
        'Clash with skeletons, mimics, and towering demon lords in voiced, dice-rolling three-D combat!',
        'dm'
      );
      this.broadcastState();

      // Rapid cinematic spell & weapon volley!
      this.schedulePromoTimer(550, myCutscene, () => {
        this.broadcastCues([
          { type: 'actor.attack', actorId: 'promo_mage', targetId: 'promo_boss_demon', anim: 'Spellcast_Shoot' },
          { type: 'fx.projectile', actorId: 'promo_mage', targetId: 'promo_boss_demon', fx: 'fire' },
          { type: 'sfx.play', sfx: 'cast_fire' }
        ]);
      });
      this.schedulePromoTimer(1000, myCutscene, () => {
        this.broadcastCues([
          { type: 'actor.hit', actorId: 'promo_boss_demon' },
          { type: 'fx.heal', targetId: 'promo_boss_demon', color: '#fb923c' },
          { type: 'sfx.play', sfx: 'impact_fire' },
          { type: 'actor.attack', actorId: 'promo_ranger', targetId: 'promo_boss_golem', anim: '2H_Ranged_Shoot' },
          { type: 'fx.projectile', actorId: 'promo_ranger', targetId: 'promo_boss_golem', fx: 'arrow' }
        ]);
      });
      this.schedulePromoTimer(1850, myCutscene, () => {
        this.broadcastCues([
          { type: 'actor.attack', actorId: 'promo_boss_demon', targetId: 'promo_knight', anim: 'Spellcast_Shoot' },
          { type: 'fx.projectile', actorId: 'promo_boss_demon', targetId: 'promo_knight', fx: 'frost' },
          { type: 'sfx.play', sfx: 'cast_frost' },
          { type: 'actor.attack', actorId: 'promo_barbarian', targetId: 'promo_boss_lich', anim: '2H_Melee_Attack_Spin' }
        ]);
      });
      this.schedulePromoTimer(2650, myCutscene, () => {
        this.broadcastCues([
          { type: 'actor.attack', actorId: 'promo_paladin', anim: 'Spellcast_Raise' },
          { type: 'fx.heal', targetId: 'promo_knight', color: '#fde047' },
          { type: 'fx.heal', targetId: 'promo_paladin', color: '#4ade80' },
          { type: 'sfx.play', sfx: 'heal_impact' },
          { type: 'actor.attack', actorId: 'promo_knight', targetId: 'promo_boss_demon', anim: '1H_Melee_Attack_Chop' }
        ]);
      });

      this.runAfterTvSpeech(() => playBeat6Descent(), 350);
    };

    // BEAT 4 (~3.8s): The Walk to the Crypt (Graveyard Travel Montage)!
    const playBeat4GraveyardWalk = () => {
      if (this.cutsceneId !== myCutscene) return;
      this.broadcastCues([
        { type: 'cutscene.title', value: 'JOURNEY TOGETHER', title: 'THE MARCH TO THE CRYPT' },
        { type: 'travel.start', travelStyle: 'graveyard' },
        { type: 'sfx.play', sfx: 'foot_stone' }
      ]);
      this.addLog(
        'Dungeon Master',
        'March together down moonlit graveyard roads toward ancient danger...',
        'dm'
      );
      this.broadcastState();

      this.runAfterTvSpeech(() => playBeat5Battle(), 350);
    };

    // BEAT 3 (~5.5s): Quick-Cut Adventure Towns Montage (Emerald Glade -> Oakhaven -> Golden Tankard)!
    const playBeat3Towns = () => {
      if (this.cutsceneId !== myCutscene) return;
      loadPromoScene(cartGoblin, 0);
      this.broadcastCues([
        { type: 'cutscene.title', value: 'EXPLORE LIVING 3D WORLDS', title: 'FORESTS • OUTPOSTS • TAVERNS' },
        { type: 'camera.move', x: -10.5, y: 11.2, z: 12.0, lookX: 0, lookY: 1.8, lookZ: -2.5, speed: 1.1 }
      ]);
      this.addLog(
        'Dungeon Master',
        'Explore firefly forests, ember outposts, and cozy taverns packed with shops, riddles, and hidden traps!',
        'dm'
      );
      this.broadcastState();

      // Quick cut to Oakhaven Ember Outpost
      this.schedulePromoTimer(2100, myCutscene, () => {
        loadPromoScene(cartObsidian, 0);
        this.broadcastCues([
          { type: 'camera.move', x: 10.5, y: 10.2, z: 11.5, lookX: 0, lookY: 2.0, lookZ: -3.0, speed: 1.3 }
        ]);
        this.broadcastState();
      });

      // Quick cut to Inside The Golden Tankard Tavern
      this.schedulePromoTimer(4000, myCutscene, () => {
        loadPromoScene(cartTavern, 0);
        this.broadcastCues([
          { type: 'camera.move', x: -7.5, y: 7.4, z: 9.8, lookX: 0, lookY: 1.8, lookZ: -3.5, speed: 1.3 }
        ]);
        this.broadcastState();
      });

      this.runAfterTvSpeech(() => playBeat4GraveyardWalk(), 350);
    };

    // BEAT 2 (~7.5s): All 6 Hero Archetypes Casting Their Signature Spells & Skills!
    const playBeat2Heroes = () => {
      if (this.cutsceneId !== myCutscene) return;
      loadPromoScene(cartWinter, 0);
      this.broadcastCues([
        { type: 'cutscene.title', value: 'CHOOSE YOUR LEGEND', title: '6 PLAYABLE HERO ARCHETYPES' },
        {
          type: 'camera.orbit',
          lookX: 0,
          lookY: 1.75,
          lookZ: 3.6,
          y: 2.8,
          radius: 6.2,
          startAngle: Math.PI - 0.82,
          endAngle: Math.PI + 0.82,
          duration: 7.2
        }
      ]);
      this.addLog(
        'Dungeon Master',
        'Play as Knights, Mages, Rogues, Paladins, Barbarians, and Rangers — each unleashing spells and special skills right from their phone!',
        'dm'
      );
      this.broadcastState();

      // Stagger each archetype's signature showcase move!
      this.schedulePromoTimer(350, myCutscene, () => {
        this.broadcastCues([
          { type: 'actor.attack', actorId: 'promo_knight', anim: '1H_Melee_Attack_Chop' },
          { type: 'fx.heal', targetId: 'promo_knight', color: '#f59e0b' },
          { type: 'sfx.play', sfx: 'melee_swing_heavy' }
        ]);
      });
      this.schedulePromoTimer(1250, myCutscene, () => {
        this.broadcastCues([
          { type: 'actor.attack', actorId: 'promo_mage', anim: 'Spellcast_Shoot' },
          { type: 'fx.projectile', actorId: 'promo_mage', lookX: -3.1, lookZ: -3.5, fx: 'fire' },
          { type: 'sfx.play', sfx: 'cast_fire' }
        ]);
      });
      this.schedulePromoTimer(2150, myCutscene, () => {
        this.broadcastCues([
          { type: 'actor.attack', actorId: 'promo_rogue', anim: 'Dualwield_Melee_Attack_Chop' },
          { type: 'fx.heal', targetId: 'promo_rogue', color: '#ef4444' },
          { type: 'sfx.play', sfx: 'melee_swing_blade' }
        ]);
      });
      this.schedulePromoTimer(3050, myCutscene, () => {
        this.broadcastCues([
          { type: 'actor.attack', actorId: 'promo_paladin', anim: 'Spellcast_Raise' },
          { type: 'fx.heal', targetId: 'promo_paladin', color: '#fde047' },
          { type: 'sfx.play', sfx: 'heal_impact' }
        ]);
      });
      this.schedulePromoTimer(3950, myCutscene, () => {
        this.broadcastCues([
          { type: 'actor.attack', actorId: 'promo_barbarian', anim: '2H_Melee_Attack_Spin' },
          { type: 'fx.heal', targetId: 'promo_barbarian', color: '#fb923c' },
          { type: 'sfx.play', sfx: 'melee_swing_heavy' }
        ]);
      });
      this.schedulePromoTimer(4850, myCutscene, () => {
        this.broadcastCues([
          { type: 'actor.attack', actorId: 'promo_ranger', anim: '2H_Ranged_Shoot' },
          { type: 'fx.projectile', actorId: 'promo_ranger', lookX: 5.2, lookZ: -3.5, fx: 'arrow' },
          { type: 'sfx.play', sfx: 'melee_swing_light' }
        ]);
      });

      this.runAfterTvSpeech(() => playBeat3Towns(), 350);
    };

    // BEAT 1 (~6s): The Hook inside The Golden Tankard Tavern!
    loadPromoScene(cartTavern, 0);
    this.broadcastCues([
      { type: 'cutscene.start', value: 'LOVE PLAYING D&D?', title: 'NEED A DUNGEON MASTER?' },
      { type: 'music.mood', value: 'travel' },
      { type: 'camera.move', x: -8.8, y: 8.6, z: 10.2, lookX: 0, lookY: 1.8, lookZ: -2.2, speed: 0.9 },
      { type: 'actor.cheer' },
      { type: 'sfx.play', sfx: 'buff_apply' }
    ]);
    this.addLog(
      'Dungeon Master',
      'Love playing D and D, but need a Dungeon Master? Gather your friends — your phones are your character sheets, and PartyCast is your Dungeon Master!',
      'dm'
    );
    this.broadcastState();

    this.schedulePromoTimer(2800, myCutscene, () => {
      this.broadcastCues([
        { type: 'cutscene.title', value: 'YOUR PHONES ARE YOUR CHARACTER SHEETS', title: 'PARTYCAST IS YOUR AI DUNGEON MASTER' }
      ]);
    });

    this.runAfterTvSpeech(() => playBeat2Heroes(), 350);
  }

  private playHolidayBirthdaySkit(): void {
    this.clearAllTimers();
    this.clearModals();
    this.pendingTravelSceneIdx = null;
    const myCutscene = ++this.cutsceneId;
    this.cutsceneActive = true;

    // Non-destructive backup so playing the Holiday Greeting Skit never disrupts a game!
    if (!this.promoBackup) {
      this.promoBackup = {
        cartridge: JSON.parse(JSON.stringify(this.activeCartridge)),
        state: JSON.parse(JSON.stringify(this.state))
      };
    }

    const cartWinter = this.loader.getCartridgeClone('winterkeep-star', 'short');

    const castDefs: Array<{ id: string; name: string; classId: HeroClassId; x: number; z: number }> = [
      { id: 'hol_gareth', name: 'Sir Gareth', classId: 'knight', x: -4.4, z: 3.6 },
      { id: 'hol_lyra', name: 'Lyra Frost', classId: 'mage', x: -2.2, z: 3.2 },
      { id: 'hol_bard', name: 'Barnaby the Bard', classId: 'bard', x: 0.0, z: 3.0 },
      { id: 'hol_clara', name: 'Sister Clara', classId: 'paladin', x: 2.2, z: 3.2 },
      { id: 'hol_bjorn', name: 'Bjorn Axe', classId: 'barbarian', x: 4.4, z: 3.6 }
    ];

    const castPlayers: PlayerState[] = castDefs.map((d) => {
      const spec = HERO_CLASSES[d.classId];
      return {
        id: d.id,
        name: d.name,
        classId: d.classId,
        hp: spec.baseHp,
        maxHp: spec.baseHp,
        mana: spec.baseMana,
        maxMana: spec.baseMana,
        ac: spec.ac,
        bonusDamage: 3,
        attackBonus: 2,
        purchasedUpgrades: [],
        level: 60,
        xp: 0,
        xpToNext: 999,
        gold: 600,
        potions: 3,
        shielded: false,
        connected: true,
        isBot: true,
        x: d.x,
        z: d.z,
        titles: [],
        careerStats: emptyCareerStats()
      };
    });

    this.activeCartridge = cartWinter;
    this.state.activeCampaignId = cartWinter.id;
    this.state.sceneIndex = 0;
    this.state.totalScenes = cartWinter.scenes.length;
    this.state.scene = cartWinter.scenes[0];
    this.state.phase = 'explore';
    this.state.players = castPlayers;
    this.state.enemies = [];

    // BEAT 6: Grand Finale Fireworks, Full-Party Orbit & Holiday Toast (Sister Clara)
    const playBeat6Finale = () => {
      if (this.cutsceneId !== myCutscene) return;
      this.broadcastCues([
        { type: 'music.mood', value: 'victory' },
        { type: 'cutscene.title', value: '🎄 MERRY CHRISTMAS TO ALL! 🎄', title: '🎂 HAPPY 60TH BIRTHDAY, BART! 🎉' },
        {
          type: 'camera.orbit',
          lookX: 0,
          lookY: 1.8,
          lookZ: 3.3,
          y: 3.4,
          radius: 7.4,
          startAngle: Math.PI - 0.85,
          endAngle: Math.PI + 0.85,
          duration: 10.0
        },
        { type: 'actor.cheer' },
        { type: 'fx.heal', targetId: 'hol_gareth', color: '#fbbf24' },
        { type: 'fx.heal', targetId: 'hol_lyra', color: '#38bdf8' },
        { type: 'fx.heal', targetId: 'hol_bard', color: '#4ade80' },
        { type: 'fx.heal', targetId: 'hol_clara', color: '#f472b6' },
        { type: 'fx.heal', targetId: 'hol_bjorn', color: '#f97316' },
        { type: 'sfx.play', sfx: 'heal_impact' }
      ]);
      this.schedulePromoTimer(2600, myCutscene, () => {
        this.broadcastCues([
          { type: 'actor.cheer' },
          { type: 'fx.heal', targetId: 'hol_bard', color: '#fde047' },
          { type: 'fx.heal', targetId: 'hol_clara', color: '#38bdf8' },
          { type: 'sfx.play', sfx: 'buff_apply' }
        ]);
      });
      this.addLog(
        'Sister Clara',
        'From all of us here in Winterkeep — to Bart, Mihwa, Teddy, Anna, Dylan, Chris, and Jacob — Merry Christmas, Happy Sixtieth Birthday Bart, and let the holiday adventures begin!',
        'dm'
      );
      this.broadcastState();

      this.runAfterTvSpeech(() => {
        if (this.cutsceneId !== myCutscene) return;
        this.cutsceneActive = false;
        this.endPromoAndRestore();
      }, 1800);
    };

    // BEAT 5: Bjorn Axe's Big 60th Birthday Toast!
    const playBeat5Bjorn = () => {
      if (this.cutsceneId !== myCutscene) return;
      this.broadcastCues([
        { type: 'camera.move', x: 5.6, y: 2.8, z: 7.4, lookX: 4.2, lookY: 1.7, lookZ: 3.5, speed: 1.6 },
        { type: 'actor.attack', actorId: 'hol_bjorn', anim: '2H_Melee_Attack_Spin' },
        { type: 'fx.heal', targetId: 'hol_bjorn', color: '#f97316' },
        { type: 'sfx.play', sfx: 'cast_fire' },
        { type: 'cutscene.title', value: 'LEVEL 60 ACHIEVED!', title: '🔥 A BARBARIAN BIRTHDAY TOAST! 🔥' }
      ]);
      this.addLog(
        'Bjorn Axe',
        "Sixty years of adventure calls for a mighty barbarian toast! Bart, we couldn't fit sixty candles on the cake without setting the tavern roof on fire — so let's light up the sky instead!",
        'dm'
      );
      this.broadcastState();
      this.runAfterTvSpeech(() => playBeat6Finale(), 600);
    };

    // BEAT 4: Barnaby the Bard Welcomes Uncle Chris & Joshua!
    const playBeat4Bard = () => {
      if (this.cutsceneId !== myCutscene) return;
      this.broadcastCues([
        { type: 'camera.move', x: 0.4, y: 2.7, z: 6.8, lookX: 0.0, lookY: 1.7, lookZ: 3.0, speed: 1.6 },
        { type: 'actor.cheer', actorId: 'hol_bard' },
        { type: 'fx.heal', targetId: 'hol_bard', color: '#4ade80' },
        { type: 'sfx.play', sfx: 'buff_apply' },
        { type: 'cutscene.title', value: 'WELCOME TO THE FEAST!', title: '🎶 CHEERS TO CHRIS & JACOB! 🍻' }
      ]);
      this.addLog(
        'Barnaby the Bard',
        "Raise your tankards and strike up the lute for Teddy's Uncle Chris, and Chris's friend, Jacob! Welcome to the party — may your dice roll nothing but natural twenties all weekend long!",
        'dm'
      );
      this.broadcastState();
      this.runAfterTvSpeech(() => playBeat5Bjorn(), 600);
    };

    // BEAT 3: Lyra Frost Welcomes Teddy, Anna & Dylan!
    const playBeat3Lyra = () => {
      if (this.cutsceneId !== myCutscene) return;
      this.broadcastCues([
        { type: 'camera.move', x: -3.2, y: 2.7, z: 7.0, lookX: -2.2, lookY: 1.7, lookZ: 3.2, speed: 1.6 },
        { type: 'actor.attack', actorId: 'hol_lyra', anim: 'Spellcast_Shoot' },
        { type: 'fx.heal', targetId: 'hol_lyra', color: '#38bdf8' },
        { type: 'sfx.play', sfx: 'cast_frost' },
        { type: 'cutscene.title', value: 'WINTER MAGIC & DRAGONS!', title: '❄️ WELCOME TEDDY, ANNA & DYLAN! 🦖' }
      ]);
      this.addLog(
        'Lyra Frost',
        "And a magical Merry Christmas to our bravest young adventurer, Teddy — along with Teddy's mom, Anna, and Teddy's dad, Dylan! Teddy, I saved the biggest dragons and dinosaurs just for you!",
        'dm'
      );
      this.broadcastState();
      this.runAfterTvSpeech(() => playBeat4Bard(), 600);
    };

    // BEAT 2: Sir Gareth Welcomes Bart (60th Birthday!) & Mihwa!
    const playBeat2Gareth = () => {
      if (this.cutsceneId !== myCutscene) return;
      this.broadcastCues([
        { type: 'camera.move', x: -5.6, y: 2.8, z: 7.4, lookX: -4.2, lookY: 1.7, lookZ: 3.5, speed: 1.6 },
        { type: 'actor.cheer', actorId: 'hol_gareth' },
        { type: 'fx.heal', targetId: 'hol_gareth', color: '#fbbf24' },
        { type: 'sfx.play', sfx: 'heal_impact' },
        { type: 'cutscene.title', value: 'A ROYAL SALUTE!', title: '🎂 HAPPY 60TH BART & WELCOME MIHWA! 👑' }
      ]);
      this.addLog(
        'Sir Gareth',
        'Hear ye, hear ye! Welcome to our grand holiday feast! First, a royal salute to the birthday boy himself, Bart, turning sixty — and to his wonderful wife, Mihwa! Level sixty looks legendary on you, Bart!',
        'dm'
      );
      this.broadcastState();
      this.runAfterTvSpeech(() => playBeat3Lyra(), 600);
    };

    // BEAT 1: Snowy Winterkeep Establishing Sweep (Dungeon Master)
    this.broadcastCues([
      { type: 'cutscene.start', value: '🎄 A WINTERKEEP HOLIDAY CELEBRATION 🎄', title: '🎂 HAPPY 60TH BIRTHDAY, BART! 🎄' },
      { type: 'music.mood', value: 'tavern' },
      { type: 'camera.move', x: -9.5, y: 9.5, z: 12.5, lookX: 0, lookY: 1.8, lookZ: 1.5, speed: 0.85 },
      { type: 'sfx.play', sfx: 'buff_apply' }
    ]);
    this.addLog(
      'Dungeon Master',
      'Snow falls softly over Winterkeep tonight, and the heroes of the realm have gathered around the crackling hearth for the greatest holiday celebration of the year!',
      'dm'
    );
    this.broadcastState();

    this.runAfterTvSpeech(() => playBeat2Gareth(), 600);
  }

  private playHordePromoCommercial(): void {
    this.clearAllTimers();
    this.clearModals();
    this.pendingTravelSceneIdx = null;
    const myCutscene = ++this.cutsceneId;

    if (!this.promoBackup) {
      this.promoBackup = {
        cartridge: JSON.parse(JSON.stringify(this.activeCartridge)),
        state: JSON.parse(JSON.stringify(this.state))
      };
    }

    const cartWinter = this.loader.getCartridgeClone('winterkeep-star', 'short');
    const cartObsidian = this.loader.getCartridgeClone('obsidian-keep', 'short');

    const showcaseDefs: Array<{ id: string; name: string; classId: HeroClassId; x: number; z: number }> = [
      { id: 'hp_knight', name: 'Sir Gareth', classId: 'knight', x: -5.2, z: 3.9 },
      { id: 'hp_mage', name: 'Lyra Frost', classId: 'mage', x: -3.1, z: 3.5 },
      { id: 'hp_rogue', name: 'Vex Shadow', classId: 'rogue', x: -1.0, z: 3.3 },
      { id: 'hp_paladin', name: 'Sister Clara', classId: 'paladin', x: 1.0, z: 3.3 },
      { id: 'hp_barbarian', name: 'Bjorn Axe', classId: 'barbarian', x: 3.1, z: 3.5 },
      { id: 'hp_ranger', name: 'Rowan Swift', classId: 'ranger', x: 5.2, z: 3.9 }
    ];

    const promoPlayers: PlayerState[] = showcaseDefs.map((d) => {
      const spec = HERO_CLASSES[d.classId];
      return {
        id: d.id,
        name: d.name,
        classId: d.classId,
        hp: spec.baseHp,
        maxHp: spec.baseHp,
        mana: spec.baseMana,
        maxMana: spec.baseMana,
        ac: spec.ac,
        bonusDamage: 3,
        attackBonus: 2,
        purchasedUpgrades: [],
        level: 3,
        xp: 40,
        xpToNext: 220,
        gold: 120,
        potions: 2,
        shielded: false,
        connected: true,
        isBot: true,
        x: d.x,
        z: d.z,
        titles: [],
        careerStats: emptyCareerStats()
      };
    });

    const makeMonster = (id: string, name: string, modelUrl: string, isBoss = false, weaponUrl?: string) => ({
      id,
      name,
      modelUrl,
      weaponUrl,
      hp: 50,
      maxHp: 50,
      ac: 14,
      attackBonus: 6,
      damageDice: '2d6+3',
      isBoss,
      x: 0,
      z: 0,
      alive: true
    });

    // BEAT 5: Closing Tagline ("PartyCast! Dungeons & Dragons, anytime, anywhere!")
    const playBeat5Tagline = () => {
      if (this.cutsceneId !== myCutscene) return;
      this.broadcastCues([
        { type: 'cutscene.title', value: 'DUNGEONS & DRAGONS • ANYTIME • ANYWHERE', title: '🎲 PARTYCAST!' },
        { type: 'actor.cheer' },
        ...promoPlayers.map((p, idx) => ({
          type: 'fx.heal' as const,
          targetId: p.id,
          color: idx % 2 === 0 ? '#fbbf24' : '#38bdf8'
        })),
        { type: 'sfx.play', sfx: 'heal_impact' }
      ]);
      this.addLog('Dungeon Master', 'PartyCast! Dungeons and Dragons, anytime, anywhere!', 'dm');
      this.broadcastState();

      this.runAfterTvSpeech(() => {
        if (this.cutsceneId !== myCutscene) return;
        this.endPromoAndRestore();
      }, 1500);
    };

    // BEAT 4: Hero Archetypes Defending the City Gates! ("Gather your friends and heed the call!")
    const playBeat4HeroesCall = () => {
      if (this.cutsceneId !== myCutscene) return;
      this.activeCartridge = cartObsidian;
      this.state.activeCampaignId = cartObsidian.id;
      this.state.sceneIndex = 0;
      this.state.scene = cartObsidian.scenes[0];
      this.state.phase = 'explore';
      this.state.players = promoPlayers;
      this.state.enemies = [];

      this.broadcastCues([
        { type: 'travel.end' },
        { type: 'music.mood', value: 'victory' },
        { type: 'cutscene.title', value: 'DEFEND THE REALM', title: 'GATHER YOUR FRIENDS & HEED THE CALL!' },
        {
          type: 'camera.orbit',
          lookX: 0,
          lookY: 1.75,
          lookZ: 3.6,
          y: 2.8,
          radius: 6.2,
          startAngle: Math.PI - 0.85,
          endAngle: Math.PI + 0.85,
          duration: 6.5
        },
        { type: 'sfx.play', sfx: 'buff_apply' }
      ]);
      this.addLog(
        'Dungeon Master',
        'Gather your friends and heed the call — unleash knights, mages, paladins, and rangers right from your phones!',
        'dm'
      );
      this.broadcastState();

      // Rapid heroic skill showcase across the defenders!
      this.schedulePromoTimer(350, myCutscene, () => {
        this.broadcastCues([
          { type: 'actor.attack', actorId: 'hp_knight', anim: '1H_Melee_Attack_Chop' },
          { type: 'fx.heal', targetId: 'hp_knight', color: '#f59e0b' },
          { type: 'sfx.play', sfx: 'melee_swing_heavy' }
        ]);
      });
      this.schedulePromoTimer(950, myCutscene, () => {
        this.broadcastCues([
          { type: 'actor.attack', actorId: 'hp_mage', anim: 'Spellcast_Shoot' },
          { type: 'fx.projectile', actorId: 'hp_mage', lookX: -3.1, lookZ: -4.0, fx: 'fire' },
          { type: 'sfx.play', sfx: 'cast_fire' }
        ]);
      });
      this.schedulePromoTimer(1550, myCutscene, () => {
        this.broadcastCues([
          { type: 'actor.attack', actorId: 'hp_paladin', anim: 'Spellcast_Raise' },
          { type: 'fx.heal', targetId: 'hp_paladin', color: '#fde047' },
          { type: 'sfx.play', sfx: 'heal_impact' },
          { type: 'actor.attack', actorId: 'hp_rogue', anim: 'Dualwield_Melee_Attack_Chop' }
        ]);
      });
      this.schedulePromoTimer(2250, myCutscene, () => {
        this.broadcastCues([
          { type: 'actor.attack', actorId: 'hp_barbarian', anim: '2H_Melee_Attack_Spin' },
          { type: 'fx.heal', targetId: 'hp_barbarian', color: '#fb923c' },
          { type: 'actor.attack', actorId: 'hp_ranger', anim: '2H_Ranged_Shoot' },
          { type: 'fx.projectile', actorId: 'hp_ranger', lookX: 5.2, lookZ: -4.0, fx: 'arrow' },
          { type: 'sfx.play', sfx: 'melee_swing_heavy' }
        ]);
      });

      this.runAfterTvSpeech(() => playBeat5Tagline(), 300);
    };

    // BEAT 3: Monster March #3 — DRAGONS & DEMONS on the Burning Ember Road! ("Do you have what it takes to save your city?!")
    const playBeat3DragonEmberMarch = () => {
      if (this.cutsceneId !== myCutscene) return;
      this.state.enemies = [
        makeMonster('hm_dragon', 'Infernal Dragon', '/models/creatures/dragonevolved.glb', true),
        makeMonster('hm_demon1', 'Crimson Baron', '/models/creatures/demon.glb', true),
        makeMonster('hm_demon2', 'Abyssal Fiend', '/models/creatures/demonalt.glb', false),
        makeMonster('hm_goleling', 'Obsidian Crusher', '/models/creatures/golelingevolved.glb', false)
      ];
      this.broadcastCues([
        { type: 'cutscene.title', value: 'DEMONS & DRAGONS ADVANCE', title: 'DO YOU HAVE WHAT IT TAKES TO SAVE YOUR CITY?' },
        { type: 'travel.start', travelStyle: 'ember_road', travelActors: 'enemies' },
        { type: 'sfx.play', sfx: 'mob_undead_aggro' }
      ]);
      this.addLog('Dungeon Master', 'Do you have what it takes to save your city?!', 'dm');
      this.broadcastState();

      this.runAfterTvSpeech(() => playBeat4HeroesCall(), 450);
    };

    // BEAT 2: Monster March #2 — YETIS, LICHES & UNDEAD across the Moonlit Graveyard!
    const playBeat2UndeadGraveyardMarch = () => {
      if (this.cutsceneId !== myCutscene) return;
      this.state.enemies = [
        makeMonster('hm_yeti', 'Frost Yeti', '/models/creatures/yeti.glb', true),
        makeMonster('hm_lich', 'Lord Malakor', '/models/chars/enemies/necromancer.glb', true, '/models/weapons/skeleton_staff.glb'),
        makeMonster('hm_golem', 'Bone Golem', '/models/chars/enemies/skeleton_golem.glb', false),
        makeMonster('hm_ghost', 'Crypt Phantom', '/models/creatures/ghost.glb', false),
        makeMonster('hm_skel', 'Rimeblade Sentry', '/models/chars/enemies/skeleton_warrior.glb', false, '/models/weapons/skeleton_blade.glb')
      ];
      this.broadcastCues([
        { type: 'cutscene.title', value: 'FROM THE FROZEN GRAVES', title: 'YETIS • LICHES • UNDEAD LEGIONS' },
        { type: 'travel.start', travelStyle: 'graveyard', travelActors: 'enemies' },
        { type: 'sfx.play', sfx: 'mob_undead_aggro' }
      ]);
      this.addLog(
        'Dungeon Master',
        'Orcs, giants, yetis, and legions of the undead are marching straight for your gates!',
        'dm'
      );
      this.broadcastState();

      this.runAfterTvSpeech(() => playBeat3DragonEmberMarch(), 350);
    };

    // BEAT 1: "THE HORDE IS COMING!" -> Town Establish + Immediate Monster March #1 (Orcs, Giants, Goblins, Wolves in the Forest!)
    this.activeCartridge = cartWinter;
    this.state.activeCampaignId = cartWinter.id;
    this.state.sceneIndex = 0;
    this.state.totalScenes = cartWinter.scenes.length;
    this.state.scene = cartWinter.scenes[0];
    this.state.phase = 'explore';
    this.state.players = promoPlayers;
    this.state.enemies = [];

    this.broadcastCues([
      { type: 'cutscene.start', value: 'DARKNESS RISES', title: 'THE HORDE IS COMING!' },
      { type: 'music.mood', value: 'boss' },
      { type: 'camera.move', x: -10.5, y: 11.5, z: 12.0, lookX: 0, lookY: 2.0, lookZ: -4.0, speed: 0.9 },
      { type: 'sfx.play', sfx: 'mob_undead_aggro' }
    ]);
    this.addLog('Dungeon Master', 'The Horde is coming! From the shadowed woods, the monsters march toward town!', 'dm');
    this.broadcastState();

    // Quick cinematic cut after 1.7s straight into the Orc/Giant/Goblin Forest March!
    this.schedulePromoTimer(1700, myCutscene, () => {
      this.state.enemies = [
        makeMonster('hm_giant', 'Mountain Giant', '/models/creatures/giant.glb', true),
        makeMonster('hm_orc', 'Orc Warlord', '/models/creatures/orcenemy.glb', true),
        makeMonster('hm_goblin', 'Goblin Raider', '/models/creatures/goblin.glb', false),
        makeMonster('hm_wolf', 'Dire Timber Wolf', '/models/creatures/wolf.glb', false),
        makeMonster('hm_boar', 'War Boar', '/models/creatures/wild_boar.glb', false)
      ];
      this.broadcastCues([
        { type: 'cutscene.title', value: 'FROM THE SHADOWED WILDS', title: 'ORCS • GIANTS • GOBLIN HORDES' },
        { type: 'travel.start', travelStyle: 'forest', travelActors: 'enemies' },
        { type: 'sfx.play', sfx: 'foot_stone' }
      ]);
      this.broadcastState();
    });

    this.runAfterTvSpeech(() => playBeat2UndeadGraveyardMarch(), 650);
  }

  private async handleVotePoi(playerId: string, poiId: string): Promise<void> {
    if (this.state.phase !== 'explore') return;
    const poi = this.state.scene.pois.find((p) => p.id === poiId);
    if (!poi) return;

    // Remove player's vote from other POIs
    for (const p of this.state.scene.pois) {
      p.votes = p.votes.filter((id) => id !== playerId);
    }
    poi.votes.push(playerId);

    const activeHumans = this.state.players.filter((p) => p.connected && !p.isBot);
    const neededVotes = Math.max(1, Math.ceil((activeHumans.length || this.state.players.length) / 2));

    if (poi.votes.length >= neededVotes) {
      // Clear votes and walk party to POI!
      for (const p of this.state.scene.pois) p.votes = [];
      await this.resolvePoi(poi.id);
    } else {
      this.broadcastState();
    }
  }

  private async resolvePoi(poiId: string): Promise<void> {
    const poi = this.state.scene.pois.find((p) => p.id === poiId);
    if (!poi) return;

    // Walk party near POI
    this.state.players.forEach((p, idx) => {
      const pos = getFormationPos(idx, poi.x * 0.65, Math.min(7, poi.z + 2.5));
      p.x = pos.x;
      p.z = pos.z;
    });
    this.broadcastCues([
      { type: 'party.walk', x: poi.x * 0.65, z: Math.min(7, poi.z + 2.5) },
      { type: 'sfx.play', sfx: 'foot_stone' }
    ]);

    if (poi.kind === 'npc') {
      poi.resolved = true;
      const lucky = this.state.players[Math.floor(Math.random() * this.state.players.length)];
      if (lucky && poi.secretWhisper) {
        lucky.secretWhisper = poi.secretWhisper;
      }
      this.broadcastCues([
        { type: 'actor.cheer', actorId: `npc_${poi.id}` },
        { type: 'sfx.play', sfx: 'buff_apply' }
      ]);
      this.addLog(
        poi.npcSpeaker || 'Townsperson',
        poi.npcLine || `"${poi.description}"`,
        'dm'
      );
      this.broadcastState();
      return;
    }

    if (poi.kind === 'chest') {
      if (poi.resolved) {
        this.addLog('Dungeon Master', 'This stash has already been looted clean!', 'dm');
        this.broadcastState();
        return;
      }
      poi.resolved = true;
      const gold = poi.lootGold ?? 35;
      const pots = poi.lootPotions ?? 1;
      for (const p of this.state.players) {
        p.gold += gold;
        p.potions += pots;
      }
      this.addLog(
        'Dungeon Master',
        `JACKPOT! Inside ${poi.label}, every hero claims +${gold} Gold and +${pots} Healing Potion!`,
        'dm'
      );
      this.broadcastCues([
        { type: 'sfx.play', sfx: 'heal_impact' },
        { type: 'actor.cheer' }
      ]);
      this.broadcastState();
      return;
    }

    if (poi.kind === 'portal') {
      if (poi.requiresPoiId) {
        const reqPoi = this.state.scene.pois.find((p) => p.id === poi.requiresPoiId);
        if (reqPoi && !reqPoi.resolved) {
          this.addLog(
            poi.lockedWarningSpeaker || 'Dungeon Master',
            poi.lockedWarningLine || `The path ahead is barred! Clear "${reqPoi.label}" first to unlock the next stage!`,
            'dm'
          );
          reqPoi.resolved = true;
          this.startCombat(poi.encounterId || reqPoi.encounterId);
          return;
        }
      }
      this.advanceScene();
      return;
    }

    if (poi.kind === 'combat') {
      poi.resolved = true;
      this.startCombat(poi.encounterId);
      return;
    }

    if (poi.kind === 'victory' || poi.id === 'poi_claim_star') {
      if (poi.requiresPoiId) {
        const reqPoi = this.state.scene.pois.find((p) => p.id === poi.requiresPoiId);
        if (reqPoi && !reqPoi.resolved) {
          this.addLog(
            poi.lockedWarningSpeaker || 'Boss',
            poi.lockedWarningLine || 'Not so fast, mortals! Face me first!',
            'dm'
          );
          reqPoi.resolved = true;
          this.startCombat(poi.encounterId || reqPoi.encounterId);
          return;
        }
      }
      await this.triggerVictory();
      return;
    }

    if (poi.kind === 'shop') {
      this.clearModals();
      const keeper = poi.npcSpeaker || 'Camp Quartermaster';
      const greeting = poi.shopGreeting || poi.npcLine || 'Step right up, heroes! Spend your gold on potions and enchanted gear!';
      this.state.activeShop = {
        poiId: poi.id,
        title: poi.shopTitle || poi.label,
        keeperName: keeper,
        greeting,
        items: poi.shopItems?.length ? poi.shopItems : DEFAULT_SHOP_ITEMS
      };
      this.broadcastCues([
        { type: 'actor.cheer', actorId: `npc_${poi.id}` },
        { type: 'sfx.play', sfx: 'buff_apply' }
      ]);
      this.addLog(keeper, greeting, 'dm');
      this.broadcastState();
      return;
    }

    if (poi.kind === 'skill_check') {
      if (poi.resolved) {
        this.addLog('Dungeon Master', `${poi.label} has already been handled!`, 'dm');
        this.broadcastState();
        return;
      }
      this.clearModals();
      const stat = poi.skillStat || 'DEX';
      const dc = poi.skillDc ?? 12;
      const living = this.state.players.filter((p) => p.hp > 0);
      const pool = living.length ? living : this.state.players;
      const humans = pool.filter((p) => p.connected && !p.isBot);
      const candidates = humans.length ? humans : pool;
      // Pick the hero with the highest matching stat so each class gets to shine!
      const chosen = candidates
        .slice()
        .sort((a, b) => HERO_CLASSES[b.classId].stats[stat] - HERO_CLASSES[a.classId].stats[stat])[0];
      if (!chosen) return;

      const reason = poi.skillPrompt || poi.description;
      this.state.pendingSkillCheck = {
        id: `sc_${Date.now()}`,
        poiId: poi.id,
        title: poi.label,
        playerId: chosen.id,
        playerName: chosen.name,
        stat,
        dc,
        reason
      };
      this.addLog(
        'Dungeon Master',
        `SKILL CHECK! ${chosen.name}, step forward and roll ${stat} against DC ${dc}: ${reason}`,
        'dm'
      );
      this.broadcastCues([{ type: 'sfx.play', sfx: 'buff_apply' }]);
      this.broadcastState();

      if (chosen.isBot) {
        setTimeout(() => {
          if (this.state.pendingSkillCheck?.playerId === chosen.id) {
            this.handlePendingSkillRoll(chosen.id);
          }
        }, 1800);
      }
      return;
    }

    if (poi.kind === 'dilemma') {
      if (poi.resolved) {
        this.addLog('Dungeon Master', 'The party has already made their decision here!', 'dm');
        this.broadcastState();
        return;
      }
      this.clearModals();
      const options = (poi.dilemmaOptions || []).map((o) => ({ ...o, votes: [] as string[] }));
      if (!options.length) return;
      this.state.activeDilemma = {
        poiId: poi.id,
        title: poi.dilemmaTitle || poi.label,
        prompt: poi.dilemmaPrompt || poi.description,
        options
      };
      this.addLog(
        'Dungeon Master',
        `PARTY CROSSROADS — ${this.state.activeDilemma.title}: ${this.state.activeDilemma.prompt} Vote on your phones!`,
        'dm'
      );
      this.broadcastCues([{ type: 'sfx.play', sfx: 'buff_apply' }]);
      this.broadcastState();
      return;
    }

    if (poi.kind === 'riddle') {
      if (poi.resolved) {
        this.addLog('Dungeon Master', 'The Stone Oracle rests in satisfied silence.', 'dm');
        this.broadcastState();
        return;
      }
      this.clearModals();
      const speaker = poi.riddleSpeaker || 'Ancient Stone Oracle';
      const question = poi.riddleQuestion || 'I follow you by firelight yet vanish in pitch dark. What am I?';
      this.state.activeRiddle = {
        poiId: poi.id,
        speaker,
        question,
        hint: poi.riddleHint || 'Think carefully about what stays right beside you.',
        attemptsLeft: 2
      };
      this.addLog(speaker, `"Answer my riddle, mortals, and claim an ancient blessing: ${question}"`, 'dm');
      this.broadcastCues([{ type: 'sfx.play', sfx: 'buff_apply' }]);
      this.broadcastState();
    }
  }

  private advanceScene(): void {
    // If already in a travel transition, pressing Next immediately completes arrival!
    if (this.pendingTravelSceneIdx !== null) {
      const targetIdx = this.pendingTravelSceneIdx;
      this.cutsceneId++;
      this.clearAllTimers();
      this.completeSceneArrival(targetIdx);
      return;
    }

    const nextIdx = this.state.sceneIndex + 1;
    if (nextIdx >= this.activeCartridge.scenes.length) {
      void this.triggerVictory();
      return;
    }

    const nextScene = this.activeCartridge.scenes[nextIdx];
    const fallbackStyle: TravelStyle =
      nextScene.biome === 'forest'
        ? 'forest'
        : nextScene.biome === 'crypt'
          ? 'stairs'
          : nextScene.biome === 'courtyard'
            ? 'graveyard'
            : 'ember_road';

    const travelCfg = nextScene.travelIn || {
      style: fallbackStyle,
      titleCard: nextScene.title.toUpperCase(),
      narration:
        fallbackStyle === 'stairs'
          ? `Torches gutter along the damp stone walls as the heroes descend step by step toward ${nextScene.title}.`
          : fallbackStyle === 'forest'
            ? `Emerald fireflies drift between towering oaks as the party marches down the woodland trail toward ${nextScene.title}.`
            : fallbackStyle === 'graveyard'
              ? `A chill wind whispers past weathered headstones as the party treks down the moonlit road to ${nextScene.title}.`
              : `Cinders dance across the darkened stone causeway as the heroes march onward toward ${nextScene.title}.`
    };

    this.clearAllTimers();
    const myCutscene = ++this.cutsceneId;
    this.pendingTravelSceneIdx = nextIdx;
    this.state.phase = 'explore';
    this.state.enemies = [];
    this.clearModals();

    this.broadcastCues([
      { type: 'cutscene.start', title: travelCfg.titleCard || nextScene.title.toUpperCase() },
      { type: 'travel.start', travelStyle: travelCfg.style },
      { type: 'sfx.play', sfx: 'foot_stone' }
    ]);
    this.addLog('Dungeon Master', travelCfg.narration, 'dm');
    this.broadcastState();

    this.runAfterTvSpeech(() => {
      if (this.cutsceneId !== myCutscene) return;
      this.completeSceneArrival(nextIdx);
    }, 650);
  }

  private completeSceneArrival(sceneIdx: number): void {
    this.pendingTravelSceneIdx = null;
    this.state.sceneIndex = sceneIdx;
    this.state.scene = this.activeCartridge.scenes[sceneIdx];
    this.state.phase = 'explore';
    this.state.enemies = [];
    this.clearModals();

    // Reset party to entrance formation, revive downed heroes, & top off mana
    this.state.players.forEach((p, idx) => {
      const pos = getFormationPos(idx, 0, 5.0);
      p.x = pos.x;
      p.z = pos.z;
      p.mana = Math.min(p.maxMana, p.mana + 6);
      if (p.hp <= 0) p.hp = Math.ceil(p.maxHp * 0.5);
    });

    this.broadcastCues([
      { type: 'travel.end' },
      { type: 'cutscene.end' },
      { type: 'sfx.play', sfx: 'foot_stone' }
    ]);
    this.addLog('Dungeon Master', `Entered ${this.state.scene.title}: ${this.state.scene.subtitle}`, 'dm');
    this.autoSave();
    this.broadcastState();
  }

  private startCombat(encounterId?: string): void {
    this.clearAllTimers();
    this.clearModals();
    this.state.phase = 'combat';
    this.state.roundNumber = 1;

    // Pick requested encounter, or scene's combat POI encounter, or fallback first encounter in cartridge
    const sceneCombatPoi = this.state.scene.pois.find((p) => p.encounterId);
    const key = encounterId || sceneCombatPoi?.encounterId || Object.keys(this.activeCartridge.encounters)[0];
    const templates = this.activeCartridge.encounters[key] || Object.values(this.activeCartridge.encounters)[0] || [];
    this.activeEnemyTemplates.clear();
    for (const t of templates) this.activeEnemyTemplates.set(t.id, t);

    const avgLevel =
      this.state.players.length > 0
        ? this.state.players.reduce((sum, p) => sum + (p.level || 1), 0) / this.state.players.length
        : 1;
    const stageTier = this.state.scene.stageTier ?? (this.state.sceneIndex === this.activeCartridge.scenes.length - 1 ? 4 : Math.max(1, this.state.sceneIndex));

    this.state.enemies = CampaignLoader.instantiateEnemies(
      templates,
      Math.max(1, this.state.players.length),
      avgLevel,
      stageTier
    );

    // Line up players in battle formation facing enemies
    this.state.players.forEach((p, idx) => {
      const pos = getFormationPos(idx, 0, 4.2);
      p.x = pos.x;
      p.z = pos.z;
      p.shielded = false;
    });

    // Roll initiative
    const order: GameState['turnOrder'] = [];
    for (const p of this.state.players) {
      if (p.hp <= 0) p.hp = Math.ceil(p.maxHp / 2);
      order.push({ id: p.id, kind: 'player', name: p.name, initiative: rollD20() + 3 });
    }
    for (const e of this.state.enemies) {
      order.push({ id: e.id, kind: 'enemy', name: e.name, initiative: rollD20() + 1 });
    }
    order.sort((a, b) => b.initiative - a.initiative);
    this.state.turnOrder = order;
    this.state.activeTurnIndex = 0;

    this.addLog(
      'Dungeon Master',
      `ROLL FOR INITIATIVE! ${this.state.enemies.map((e) => e.name).join(', ')} surge into battle!`,
      'combat'
    );
    this.broadcastCues([{ type: 'sfx.play', sfx: 'mob_undead_aggro' }]);
    this.broadcastState();

    // Wait for the "ROLL FOR INITIATIVE!" voice to finish before any mob strikes on Round 1!
    const first = this.state.turnOrder[0];
    if (first && (first.kind === 'enemy' || this.state.players.find((p) => p.id === first.id)?.isBot)) {
      this.runAfterTvSpeech(() => this.scheduleNextAutoTurnIfNeeded(200), 450);
    }
  }

  private async handleCombatAction(
    playerId: string,
    abilityId: string,
    targetId?: string,
    customText?: string
  ): Promise<void> {
    if (this.state.phase !== 'combat') return;
    const current = this.state.turnOrder[this.state.activeTurnIndex];
    if (!current || current.kind !== 'player' || current.id !== playerId) return;

    const player = this.state.players.find((p) => p.id === playerId);
    if (!player) return;

    const spec = HERO_CLASSES[player.classId];
    const ability = spec.abilities.find((a) => a.id === abilityId) || spec.abilities[0];

    if (player.mana < ability.manaCost) {
      return;
    }
    player.mana = Math.max(0, player.mana - ability.manaCost);
    player.shielded = false;

    const cues: DirectorCue[] = [];
    const aliveEnemies = this.state.enemies.filter((e) => e.alive);

    // Handle Heal / Buff
    if (ability.kind === 'heal' || ability.kind === 'buff') {
      const targetAlly =
        ability.targetType === 'self'
          ? player
          : this.state.players.find((p) => p.id === targetId) ||
            this.state.players.slice().sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];

      const healed = rollDice(ability.damageDice);
      targetAlly.hp = Math.min(targetAlly.maxHp, targetAlly.hp + healed);
      player.careerStats.healingDone += healed;
      if (ability.kind === 'buff') {
        player.shielded = true;
      }

      this.state.lastRoll = {
        actorId: player.id,
        actorName: player.name,
        label: ability.name,
        d20: 20,
        modifier: 0,
        total: healed,
        isCrit: false,
        isFumble: false,
        success: true,
        targetName: targetAlly.name,
        healed,
        timestamp: Date.now()
      };

      cues.push(
        {
          type: 'actor.attack',
          actorId: player.id,
          targetId: targetAlly.id,
          anim: ability.anim,
          value: `${ability.icon} ${player.name} casts ${ability.name} on ${targetAlly.name}!`,
          color: '#4ade80'
        },
        { type: 'fx.heal', targetId: targetAlly.id },
        { type: 'damage.pop', targetId: targetAlly.id, value: `+${healed} HP`, color: '#4ade80' },
        { type: 'sfx.play', sfx: ability.sfx }
      );
      this.broadcastCues(cues);

      this.state.dmThinking = true;
      this.broadcastState();

      const nextIsEnemy = this.isNextTurnAuto();
      if (!nextIsEnemy) {
        this.advanceTurn();
      }

      this.aiDm.narrateCombat({
        actorName: player.name,
        abilityName: customText ? `${ability.name} (${customText})` : ability.name,
        targetName: targetAlly.name,
        hit: true,
        isCrit: false,
        isFumble: false,
        damage: 0,
        healed,
        killed: false,
        sceneTitle: this.state.scene.title
      }).then((narration) => {
        this.state.dmThinking = false;
        this.addLog('Dungeon Master', narration, 'combat');
        this.broadcastState();
        if (nextIsEnemy) {
          this.runAfterTvSpeech(() => this.advanceTurn(200), 450);
        }
      });
      return;
    }

    // Handle Attack / Spell
    const targets =
      ability.targetType === 'all_enemies'
        ? aliveEnemies
        : [aliveEnemies.find((e) => e.id === targetId) || aliveEnemies[0]].filter(Boolean);

    if (!targets.length) {
      this.checkCombatEnd();
      return;
    }

    const d20 = rollD20();
    const isCrit = d20 === 20;
    const isFumble = d20 === 1;
    if (isCrit) player.careerStats.crits += 1;
    if (isFumble) player.careerStats.fumbles += 1;
    const hitMod = ability.hitBonus + (player.attackBonus || 0);
    const totalRoll = d20 + hitMod;
    const primaryTarget = targets[0];
    const hit = isCrit || (!isFumble && totalRoll >= primaryTarget.ac);

    let totalDamage = 0;
    let anyKilled = false;

    cues.push({
      type: 'actor.attack',
      actorId: player.id,
      targetId: primaryTarget.id,
      anim: ability.anim,
      value: `${ability.icon} ${player.name} prepares ${ability.name}!`,
      color: '#fbbf24'
    });
    cues.push({ type: 'sfx.play', sfx: ability.sfx });

    if (ability.fx === 'fire' || ability.fx === 'frost' || ability.fx === 'arrow') {
      for (const t of targets) {
        cues.push({ type: 'fx.projectile', actorId: player.id, targetId: t.id, fx: ability.fx });
      }
    }

    if (hit) {
      for (const t of targets) {
        const dmg = rollDice(ability.damageDice, isCrit) + (player.bonusDamage || 0);
        totalDamage += dmg;
        t.hp = Math.max(0, t.hp - dmg);
        cues.push({
          type: 'damage.pop',
          targetId: t.id,
          value: isCrit ? `CRIT -${dmg}!` : `-${dmg}`,
          color: isCrit ? '#fbbf24' : '#f87171'
        });

        if (t.hp <= 0) {
          t.alive = false;
          anyKilled = true;
          player.careerStats.kills += 1;
          cues.push({ type: 'actor.death', actorId: t.id });
          cues.push({ type: 'sfx.play', sfx: 'mob_undead_death' });
        } else {
          cues.push({ type: 'actor.hit', actorId: t.id });
          cues.push({ type: 'sfx.play', sfx: ability.fx === 'fire' ? 'impact_fire' : ability.fx === 'frost' ? 'impact_frost' : 'impact_bone' });
        }
      }
      player.careerStats.damageDealt += totalDamage;
    } else {
      cues.push({ type: 'damage.pop', targetId: primaryTarget.id, value: isFumble ? 'FUMBLE!' : 'MISS', color: '#94a3b8' });
      cues.push({ type: 'sfx.play', sfx: 'combat_block' });
    }

    const rollEvent: ActiveRollEvent = {
      actorId: player.id,
      actorName: player.name,
      label: ability.name,
      d20,
      modifier: ability.hitBonus,
      total: totalRoll,
      dc: primaryTarget.ac,
      isCrit,
      isFumble,
      success: hit,
      targetName: targets.length > 1 ? `${targets.length} Enemies` : primaryTarget.name,
      damage: totalDamage,
      timestamp: Date.now()
    };
    this.state.lastRoll = rollEvent;
    this.broadcastCues(cues);

    this.state.dmThinking = true;
    this.broadcastState();

    const combatEnded = this.checkCombatEnd();
    const nextIsEnemy = !combatEnded && this.isNextTurnAuto();

    // If the next turn is a human player, advance IMMEDIATELY so their phone lights up right away!
    // If the next turn is an enemy/bot, let the player's narration finish + breathe before the mob strikes back.
    if (!combatEnded && !nextIsEnemy) {
      this.advanceTurn();
    }

    this.aiDm.narrateCombat({
      actorName: player.name,
      abilityName: customText ? `${ability.name} — "${customText}"` : ability.name,
      targetName: rollEvent.targetName || primaryTarget.name,
      hit,
      isCrit,
      isFumble,
      damage: totalDamage,
      healed: 0,
      killed: anyKilled,
      sceneTitle: this.state.scene.title
    }).then((narration) => {
      this.state.dmThinking = false;
      if (!combatEnded) {
        this.addLog('Dungeon Master', narration, 'combat');
        this.broadcastState();
        if (nextIsEnemy) {
          this.runAfterTvSpeech(() => this.advanceTurn(200), 450);
        }
      }
    });
  }

  private handleUsePotion(playerId: string): void {
    const player = this.state.players.find((p) => p.id === playerId);
    if (!player || player.potions <= 0 || player.hp >= player.maxHp) return;
    player.potions -= 1;
    const heal = rollDice('2d6+6');
    player.hp = Math.min(player.maxHp, player.hp + heal);
    player.mana = Math.min(player.maxMana, player.mana + 5);

    this.addLog('Dungeon Master', `${player.name} gulps a spiced Holiday Potion (+${heal} HP, +5 Mana)!`, 'combat');
    this.broadcastCues([
      { type: 'fx.heal', targetId: player.id },
      { type: 'damage.pop', targetId: player.id, value: `+${heal} HP`, color: '#4ade80' },
      { type: 'sfx.play', sfx: 'heal_impact' }
    ]);
    this.broadcastState();
  }

  private async handleCustomAction(playerId: string, text: string): Promise<void> {
    const clean = text.trim().slice(0, 140);
    if (!clean) return;
    const player = this.state.players.find((p) => p.id === playerId);
    if (!player) return;

    const spec = HERO_CLASSES[player.classId];
    const d20 = rollD20();
    const mod = 3;
    const total = d20 + mod;
    const dc = 11;
    const success = d20 === 20 || (d20 !== 1 && total >= dc);

    this.state.lastRoll = {
      actorId: player.id,
      actorName: player.name,
      label: 'Improvise',
      d20,
      modifier: mod,
      total,
      dc,
      isCrit: d20 === 20,
      isFumble: d20 === 1,
      success,
      timestamp: Date.now()
    };

    this.addLog(player.name, `"${clean}"`, 'player');
    this.state.dmThinking = true;
    this.broadcastState();

    const res = await this.aiDm.narrateCustomAction({
      playerName: player.name,
      className: spec.name,
      actionText: clean,
      sceneTitle: this.state.scene.title,
      rollTotal: total,
      dc,
      success
    });

    if (res.bonusGold > 0) player.gold += res.bonusGold;
    this.state.dmThinking = false;
    this.addLog('Dungeon Master', res.narration, 'dm');
    this.broadcastCues([
      { type: success ? 'actor.cheer' : 'actor.hit', actorId: player.id },
      { type: 'sfx.play', sfx: success ? 'buff_apply' : 'combat_block' }
    ]);
    this.broadcastState();
  }

  private async handlePendingSkillRoll(playerId: string): Promise<void> {
    const check = this.state.pendingSkillCheck;
    if (!check || check.playerId !== playerId) return;
    const player = this.state.players.find((p) => p.id === playerId);
    if (!player) return;

    const spec = HERO_CLASSES[player.classId];
    const mod = Math.floor((spec.stats[check.stat] - 10) / 2);
    const d20 = rollD20();
    const isCrit = d20 === 20;
    const isFumble = d20 === 1;
    const total = d20 + mod;
    const success = isCrit || (!isFumble && total >= check.dc);

    const poi = check.poiId ? this.state.scene.pois.find((p) => p.id === check.poiId) : undefined;
    if (poi) poi.resolved = true;

    this.state.pendingSkillCheck = null;
    this.state.lastRoll = {
      actorId: player.id,
      actorName: player.name,
      label: `${check.stat} Check`,
      d20,
      modifier: mod,
      total,
      dc: check.dc,
      isCrit,
      isFumble,
      success,
      timestamp: Date.now()
    };

    if (success) {
      const gold = poi?.lootGold ?? 45;
      const pots = poi?.lootPotions ?? 1;
      const dmgBoost = poi?.skillBonusDamage ?? 0;
      for (const p of this.state.players) {
        p.gold += gold;
        p.potions += pots;
        if (dmgBoost > 0) p.bonusDamage += dmgBoost;
      }
      const rewardSummary = [
        gold > 0 ? `+${gold} Gold` : '',
        pots > 0 ? `+${pots} Potion` : '',
        dmgBoost > 0 ? `+${dmgBoost} Bonus DMG` : ''
      ].filter(Boolean).join(', ');

      this.addLog(
        'Dungeon Master',
        poi?.skillSuccessText
          ? `${player.name} succeeds (${total} vs DC ${check.dc})! ${poi.skillSuccessText} (${rewardSummary} for everyone!)`
          : `SUCCESS! ${player.name} aces the ${check.stat} check (${total} vs DC ${check.dc})! Everyone gains ${rewardSummary}!`,
        'dm'
      );
      this.broadcastCues([
        { type: 'actor.cheer' },
        { type: 'fx.heal', targetId: player.id },
        { type: 'damage.pop', targetId: player.id, value: `PASS (${total})!`, color: '#4ade80' },
        { type: 'sfx.play', sfx: 'heal_impact' }
      ]);
      this.awardPartyXp(35, 'Skill Check');
      this.autoSave();
      this.broadcastState();
      return;
    }

    // FAILED SKILL CHECK -> Either a Mimic / Trap Ambush OR Trap Damage!
    const failDmg = poi?.skillFailDamage ?? (poi?.skillFailEncounterId ? 0 : 5);
    const cues: DirectorCue[] = [
      { type: 'actor.hit', actorId: player.id },
      { type: 'sfx.play', sfx: poi?.skillFailEncounterId ? 'mob_undead_aggro' : 'player_hurt' }
    ];
    if (failDmg > 0) {
      player.hp = Math.max(1, player.hp - failDmg);
      cues.push({ type: 'damage.pop', targetId: player.id, value: `TRAP -${failDmg}!`, color: '#ef4444' });
    } else {
      cues.push({ type: 'damage.pop', targetId: player.id, value: `FAIL (${total})!`, color: '#f97316' });
    }

    this.addLog(
      'Dungeon Master',
      poi?.skillFailText
        ? `${player.name} rolls ${total} vs DC ${check.dc} — ${poi.skillFailText}`
        : `OH NO! ${player.name} fumbles the ${check.stat} check (${total} vs DC ${check.dc}) and springs a trap for -${failDmg} HP!`,
      'dm'
    );
    this.broadcastCues(cues);
    this.broadcastState();

    if (poi?.skillFailEncounterId) {
      const encId = poi.skillFailEncounterId;
      this.runAfterTvSpeech(() => {
        if (this.state.phase === 'explore') {
          this.startCombat(encId);
        }
      }, 400);
    }
  }

  private handleShopBuy(playerId: string, itemId: string): void {
    const shop = this.state.activeShop;
    if (!shop) return;
    const player = this.state.players.find((p) => p.id === playerId);
    const item = shop.items.find((i) => i.id === itemId);
    if (!player || !item) return;
    if (player.gold < item.cost) return;
    if (!item.repeatable && player.purchasedUpgrades.includes(item.id)) return;

    player.gold -= item.cost;
    let popText = item.name;
    if (item.effect === 'potion') {
      player.potions += 1;
      popText = '+1 🧪 POTION!';
    } else if (item.effect === 'weapon_oil') {
      player.bonusDamage += 3;
      player.purchasedUpgrades.push(item.id);
      popText = '+3 ⚔️ DMG!';
    } else if (item.effect === 'mithril_charm') {
      player.ac += 2;
      player.maxHp += 8;
      player.hp = Math.min(player.maxHp, player.hp + 8);
      player.purchasedUpgrades.push(item.id);
      popText = '+2 🛡️ AC / +8 HP!';
    } else if (item.effect === 'arcane_elixir') {
      player.maxMana += 6;
      player.mana = player.maxMana;
      player.purchasedUpgrades.push(item.id);
      popText = '+6 💧 MAX MANA!';
    }

    this.addLog(shop.keeperName, `${player.name} purchases ${item.name} for ${item.cost} Gold! Wise choice, adventurer!`, 'system');
    this.broadcastCues([
      { type: 'actor.cheer', actorId: player.id },
      { type: 'fx.heal', targetId: player.id },
      { type: 'damage.pop', targetId: player.id, value: popText, color: '#fbbf24' },
      { type: 'sfx.play', sfx: 'buff_apply' }
    ]);
    this.autoSave();
    this.broadcastState();
  }

  private handleDilemmaVote(playerId: string, optionId: string): void {
    const dilemma = this.state.activeDilemma;
    if (!dilemma) return;
    const opt = dilemma.options.find((o) => o.id === optionId);
    if (!opt) return;

    for (const o of dilemma.options) {
      o.votes = o.votes.filter((id) => id !== playerId);
    }
    opt.votes.push(playerId);

    const activeHumans = this.state.players.filter((p) => p.connected && !p.isBot);
    const needed = Math.max(1, Math.ceil((activeHumans.length || this.state.players.length) / 2));
    if (opt.votes.length >= needed) {
      this.resolveDilemma(optionId);
    } else {
      this.broadcastState();
    }
  }

  private resolveDilemma(optionId: string): void {
    const dilemma = this.state.activeDilemma;
    if (!dilemma) return;
    const opt = dilemma.options.find((o) => o.id === optionId);
    if (!opt) return;

    const poi = this.state.scene.pois.find((p) => p.id === dilemma.poiId);
    if (poi) poi.resolved = true;
    this.state.activeDilemma = null;

    const cues: DirectorCue[] = [];
    for (const p of this.state.players) {
      if (opt.goldDelta) p.gold = Math.max(0, p.gold + opt.goldDelta);
      if (opt.hpDelta) {
        if (opt.hpDelta > 0) p.hp = Math.min(p.maxHp, p.hp + opt.hpDelta);
        else p.hp = Math.max(1, p.hp + opt.hpDelta);
      }
      if (opt.manaRestore) p.mana = p.maxMana;
      if (opt.potionDelta) p.potions = Math.max(0, p.potions + opt.potionDelta);
      if (opt.bonusDamageDelta) p.bonusDamage += opt.bonusDamageDelta;
      if (opt.bonusAcDelta) p.ac += opt.bonusAcDelta;
    }

    const isHarmful = (opt.hpDelta || 0) < 0 || !!opt.ambushEncounterId;
    cues.push(
      { type: isHarmful ? 'sfx.play' : 'sfx.play', sfx: isHarmful ? 'mob_undead_aggro' : 'heal_impact' },
      { type: isHarmful ? 'actor.hit' : 'actor.cheer', actorId: this.state.players[0]?.id }
    );
    if (!isHarmful) {
      for (const p of this.state.players) {
        cues.push({ type: 'fx.heal', targetId: p.id });
      }
    }

    this.addLog('Dungeon Master', `${opt.icon} ${opt.label}: ${opt.outcomeText}`, 'dm');
    this.broadcastCues(cues);
    this.autoSave();
    this.broadcastState();

    if (opt.ambushEncounterId) {
      const encId = opt.ambushEncounterId;
      this.runAfterTvSpeech(() => {
        if (this.state.phase === 'explore') {
          this.startCombat(encId);
        }
      }, 450);
    }
  }

  private async handleRiddleAnswer(playerId: string, rawAnswer: string): Promise<void> {
    const riddle = this.state.activeRiddle;
    if (!riddle) return;
    const guess = rawAnswer.trim().slice(0, 120);
    if (!guess) return;

    const player = this.state.players.find((p) => p.id === playerId);
    const playerName = player?.name || 'The Party';
    const poi = this.state.scene.pois.find((p) => p.id === riddle.poiId);

    this.addLog(playerName, `"${guess}"`, 'player');
    this.state.dmThinking = true;
    this.broadcastState();

    const verdict = await this.aiDm.judgeRiddle({
      speaker: riddle.speaker,
      question: riddle.question,
      acceptedAnswers: poi?.riddleAnswers || ['shadow'],
      playerName,
      guess
    });

    this.state.dmThinking = false;
    if (!this.state.activeRiddle || this.state.activeRiddle.poiId !== riddle.poiId) return;

    if (verdict.correct) {
      if (poi) poi.resolved = true;
      this.state.activeRiddle = null;
      const gold = poi?.riddleRewardGold ?? 60;
      const pots = poi?.riddleRewardPotions ?? 1;
      const dmg = poi?.riddleBonusDamage ?? 2;
      if (player) player.careerStats.riddlesSolved += 1;
      for (const p of this.state.players) {
        p.gold += gold;
        p.potions += pots;
        p.bonusDamage += dmg;
      }
      this.addLog(
        riddle.speaker,
        `${verdict.reply} (+${gold} Gold, +${pots} Potion, +50 XP, and +${dmg} Permanent Damage for every hero!)`,
        'dm'
      );
      this.broadcastCues([
        { type: 'actor.cheer' },
        { type: 'sfx.play', sfx: 'heal_impact' },
        ...this.state.players.map((p) => ({ type: 'fx.heal' as const, targetId: p.id }))
      ]);
      this.awardPartyXp(50, 'Riddle Solved');
      this.autoSave();
      this.broadcastState();
      return;
    }

    riddle.attemptsLeft -= 1;
    if (riddle.attemptsLeft > 0) {
      riddle.lastFeedback = `${verdict.reply} Hint: ${riddle.hint}`;
      this.addLog(riddle.speaker, `${verdict.reply} Here is a hint: ${riddle.hint}`, 'dm');
      this.broadcastCues([{ type: 'sfx.play', sfx: 'combat_block' }]);
      this.broadcastState();
    } else {
      if (poi) poi.resolved = true;
      this.state.activeRiddle = null;
      for (const p of this.state.players) {
        p.hp = Math.max(1, p.hp - 4);
      }
      this.addLog(
        riddle.speaker,
        `${verdict.reply} The stone eyes flash with arcane static (-4 HP) before sealing shut!`,
        'dm'
      );
      this.broadcastCues([
        { type: 'sfx.play', sfx: 'impact_frost' },
        ...this.state.players.map((p) => ({ type: 'damage.pop' as const, targetId: p.id, value: '-4 HP', color: '#a855f7' }))
      ]);
      this.broadcastState();
    }
  }

  private checkCombatEnd(): boolean {
    const anyEnemiesAlive = this.state.enemies.some((e) => e.alive);
    if (!anyEnemiesAlive) {
      this.clearAllTimers();
      const isFinalScene = this.state.sceneIndex === this.activeCartridge.scenes.length - 1;
      const stageTier = this.state.scene.stageTier ?? Math.max(1, this.state.sceneIndex);
      const goldReward = isFinalScene ? 100 : 40 + (stageTier - 1) * 15;
      const xpReward = isFinalScene ? 110 : 55 + (stageTier - 1) * 20;

      // Mark the scene's combat POI resolved so the next stage's portal unlocks cleanly!
      const stageCombatPoi = this.state.scene.pois.find((p) => p.kind === 'combat' && !p.resolved);
      if (stageCombatPoi) stageCombatPoi.resolved = true;

      for (const p of this.state.players) {
        p.gold += goldReward;
        p.hp = Math.min(p.maxHp, p.hp + 10);
        p.mana = p.maxMana;
      }
      this.state.phase = 'explore';
      this.state.turnOrder = [];
      this.addLog(
        'Dungeon Master',
        isFinalScene
          ? `THE BOSS HAS FALLEN! (+${goldReward} Gold, +${xpReward} XP) Victory is within reach—claim your final triumph!`
          : `STAGE CLEARED! Every hero gains +${goldReward} Gold, +${xpReward} XP, +10 HP, and full Mana—and the path to the next Act is UNLOCKED!`,
        'dm'
      );
      this.broadcastCues([
        { type: 'actor.cheer' },
        { type: 'sfx.play', sfx: 'heal_impact' }
      ]);
      this.awardPartyXp(xpReward, isFinalScene ? 'Boss Slain' : `Stage ${stageTier} Cleared`);
      this.autoSave();
      this.broadcastState();
      return true;
    }

    const anyPlayersAlive = this.state.players.some((p) => p.hp > 0);
    if (!anyPlayersAlive) {
      // Friendly couch-coop second wind!
      for (const p of this.state.players) {
        p.hp = Math.ceil(p.maxHp * 0.6);
        p.mana = p.maxMana;
      }
      this.addLog(
        'Dungeon Master',
        'A warm holiday miracle surges through the party! Everyone rallies back to their feet with renewed strength!',
        'dm'
      );
      this.broadcastCues([{ type: 'sfx.play', sfx: 'heal_impact' }]);
      this.broadcastState();
    }
    return false;
  }

  private isNextTurnAuto(): boolean {
    if (this.state.phase !== 'combat' || this.state.turnOrder.length === 0) return false;
    let idx = this.state.activeTurnIndex;
    for (let i = 0; i < this.state.turnOrder.length; i++) {
      idx = (idx + 1) % this.state.turnOrder.length;
      const entry = this.state.turnOrder[idx];
      const valid =
        entry.kind === 'player'
          ? (this.state.players.find((p) => p.id === entry.id)?.hp || 0) > 0
          : !!this.state.enemies.find((e) => e.id === entry.id)?.alive;
      if (valid) {
        if (entry.kind === 'enemy') return true;
        const pl = this.state.players.find((p) => p.id === entry.id);
        return !!(pl?.isBot || pl?.autoPlay);
      }
    }
    return false;
  }

  private advanceTurn(autoDelayMs = 2400): void {
    if (this.state.phase !== 'combat' || this.state.turnOrder.length === 0) return;

    let attempts = 0;
    do {
      this.state.activeTurnIndex = (this.state.activeTurnIndex + 1) % this.state.turnOrder.length;
      if (this.state.activeTurnIndex === 0) {
        this.state.roundNumber += 1;
      }
      const curr = this.state.turnOrder[this.state.activeTurnIndex];
      const valid =
        curr.kind === 'player'
          ? (this.state.players.find((p) => p.id === curr.id)?.hp || 0) > 0
          : !!this.state.enemies.find((e) => e.id === curr.id)?.alive;
      if (valid) break;
      attempts++;
    } while (attempts < this.state.turnOrder.length);

    this.broadcastState();
    this.scheduleNextAutoTurnIfNeeded(autoDelayMs);
  }

  private scheduleNextAutoTurnIfNeeded(delayMs = 2400): void {
    if (this.enemyTurnTimer) clearTimeout(this.enemyTurnTimer);
    if (this.state.phase !== 'combat') return;

    const current = this.state.turnOrder[this.state.activeTurnIndex];
    if (!current) return;

    if (current.kind === 'enemy') {
      this.enemyTurnTimer = setTimeout(() => this.executeEnemyTurn(current.id), delayMs);
    } else {
      const player = this.state.players.find((p) => p.id === current.id);
      if (player?.isBot || player?.autoPlay) {
        this.enemyTurnTimer = setTimeout(() => {
          this.executeBotTurn(player.id);
        }, delayMs);
      }
    }
  }

  private async executeBotTurn(playerId: string): Promise<void> {
    if (this.state.phase !== 'combat') return;
    const current = this.state.turnOrder[this.state.activeTurnIndex];
    if (!current || current.kind !== 'player' || current.id !== playerId) return;
    if (this.botTurnInFlight.has(playerId)) return;

    const player = this.state.players.find((p) => p.id === playerId);
    if (!player || player.hp <= 0) return;

    this.botTurnInFlight.add(playerId);
    try {
      if (this.botBrainMode === 'qwen' && this.aiDm.online) {
        this.state.dmThinking = true;
        this.broadcastState();
      }

      const decision = await BotBrain.chooseAction(
        this.botBrainMode,
        this.aiDm.online,
        player,
        this.state.players,
        this.state.enemies,
        this.state.scene.title
      );

      // Verify turn is still active for this player after async Qwen call
      const stillCurrent = this.state.turnOrder[this.state.activeTurnIndex];
      if (this.state.phase !== 'combat' || !stillCurrent || stillCurrent.id !== playerId) return;

      if (decision.usePotionFirst) {
        this.handleUsePotion(playerId);
      }

      if (decision.quip) {
        this.addLog(`${player.name} (${decision.source === 'qwen' ? '🧠 Qwen' : '⚡ Tactical'})`, `"${decision.quip}"`, 'player');
      }

      await this.handleCombatAction(playerId, decision.abilityId, decision.targetId, decision.quip);
    } finally {
      this.botTurnInFlight.delete(playerId);
    }
  }

  private async executeEnemyTurn(enemyId: string): Promise<void> {
    if (this.state.phase !== 'combat') return;
    const enemy = this.state.enemies.find((e) => e.id === enemyId);
    if (!enemy || !enemy.alive) {
      this.advanceTurn();
      return;
    }

    const alivePlayers = this.state.players.filter((p) => p.hp > 0);
    if (!alivePlayers.length) {
      this.checkCombatEnd();
      return;
    }

    const target = alivePlayers[Math.floor(Math.random() * alivePlayers.length)];
    const d20 = rollD20();
    const isCrit = d20 === 20;
    const isFumble = d20 === 1;
    const total = d20 + enemy.attackBonus;
    const targetAc = target.ac + (target.shielded ? 4 : 0);
    const hit = isCrit || (!isFumble && total >= targetAc);

    const tmpl = this.activeEnemyTemplates.get(enemy.id);
    const attackLabel = tmpl?.attackName || (enemy.isBoss ? 'Dark Bolt' : 'Wicked Strike');
    const projFx = tmpl?.projectileFx || (enemy.isBoss ? 'frost' : 'none');

    let dmg = 0;
    const cues: DirectorCue[] = [
      {
        type: 'actor.attack',
        actorId: enemy.id,
        targetId: target.id,
        anim: projFx !== 'none' ? 'Spellcast_Shoot' : '1H_Melee_Attack_Chop',
        value: `${enemy.isBoss ? '👑' : '👹'} ${enemy.name} unleashes ${attackLabel}!`,
        color: '#ef4444'
      },
      { type: 'sfx.play', sfx: 'mob_undead_attack' }
    ];

    if (projFx !== 'none') {
      cues.push({ type: 'fx.projectile', actorId: enemy.id, targetId: target.id, fx: projFx });
    }

    if (hit) {
      dmg = rollDice(enemy.damageDice, isCrit);
      target.hp = Math.max(0, target.hp - dmg);
      cues.push(
        { type: target.hp <= 0 ? 'actor.death' : 'actor.hit', actorId: target.id },
        { type: 'damage.pop', targetId: target.id, value: target.hp <= 0 ? `DOWNED -${dmg}!` : `-${dmg}`, color: '#ef4444' },
        { type: 'sfx.play', sfx: 'player_hurt' }
      );
    } else {
      cues.push(
        { type: 'damage.pop', targetId: target.id, value: 'BLOCKED!', color: '#38bdf8' },
        { type: 'sfx.play', sfx: 'combat_parry' }
      );
    }

    this.state.lastRoll = {
      actorId: enemy.id,
      actorName: enemy.name,
      label: attackLabel,
      d20,
      modifier: enemy.attackBonus,
      total,
      dc: targetAc,
      isCrit,
      isFumble,
      success: hit,
      targetName: target.name,
      damage: dmg,
      timestamp: Date.now()
    };

    this.broadcastCues(cues);
    this.broadcastState();

    const combatEnded = this.checkCombatEnd();
    const nextIsAuto = !combatEnded && this.isNextTurnAuto();

    // If next is a human player, let them start picking right away; if another mob is next, let this mob finish narrating!
    if (!combatEnded && !nextIsAuto) {
      this.advanceTurn();
    }

    this.aiDm.narrateCombat({
      actorName: enemy.name,
      abilityName: attackLabel,
      targetName: target.name,
      hit,
      isCrit,
      isFumble,
      damage: dmg,
      healed: 0,
      killed: target.hp <= 0,
      sceneTitle: this.state.scene.title
    }).then((narration) => {
      if (!combatEnded) {
        this.addLog('Dungeon Master', narration, 'combat');
        this.broadcastState();
        if (nextIsAuto) {
          this.runAfterTvSpeech(() => this.advanceTurn(200), 450);
        }
      }
    });
  }

  private awardPartyXp(amount: number, _reason: string): void {
    const leveledNames: string[] = [];
    const cues: DirectorCue[] = [];
    for (const p of this.state.players) {
      const res = applyXpToPlayer(p, amount);
      if (res.leveledUp) {
        leveledNames.push(`${p.name} (Lv.${res.newLevel})`);
        cues.push(
          { type: 'actor.cheer', actorId: p.id },
          { type: 'fx.heal', targetId: p.id },
          { type: 'damage.pop', targetId: p.id, value: `⭐ LEVEL ${res.newLevel}!`, color: '#fbbf24' }
        );
      }
    }
    if (leveledNames.length > 0) {
      cues.push({ type: 'sfx.play', sfx: 'heal_impact' });
      this.broadcastCues(cues);
      this.addLog(
        'Dungeon Master',
        `⭐ LEVEL UP! ${leveledNames.join(', ')} grew stronger (+6 Max HP, +3 Max Mana, +1 Hit, +1 DMG, & Full Heal)!`,
        'system'
      );
    }
    this.state.savedHeroes = this.persistence.upsertPlayersToRoster(this.state.players);
  }

  private autoSave(): void {
    if (this.state.phase === 'lobby' || this.state.players.length === 0) return;
    this.state.savedHeroes = this.persistence.upsertPlayersToRoster(this.state.players);
    this.state.savedSessions = this.persistence.saveSession({
      id: 'autosave',
      name: `Auto-Save • ${this.activeCartridge.title}`,
      isAutosave: true,
      updatedAt: Date.now(),
      campaignId: this.activeCartridge.id,
      campaignTitle: this.activeCartridge.title,
      adventureLength: this.adventureLength,
      phase: this.state.phase === 'victory' ? 'victory' : 'explore',
      sceneIndex: this.state.sceneIndex,
      cartridge: this.activeCartridge,
      players: this.state.players,
      narrationLog: this.state.narrationLog.slice(0, 15)
    });
  }

  private saveNamedSession(customName?: string): void {
    const label = (customName || '').trim() || `${this.activeCartridge.title} (${this.state.scene.title})`;
    const id = `save_${Date.now().toString(36)}`;
    this.state.savedHeroes = this.persistence.upsertPlayersToRoster(this.state.players);
    this.state.savedSessions = this.persistence.saveSession({
      id,
      name: label,
      isAutosave: false,
      updatedAt: Date.now(),
      campaignId: this.activeCartridge.id,
      campaignTitle: this.activeCartridge.title,
      adventureLength: this.adventureLength,
      phase: this.state.phase === 'victory' ? 'victory' : 'explore',
      sceneIndex: this.state.sceneIndex,
      cartridge: this.activeCartridge,
      players: this.state.players,
      narrationLog: this.state.narrationLog.slice(0, 15)
    });
    this.addLog('Dungeon Master', `💾 Saved Adventure: "${label}"! Resume anytime from the Lobby.`, 'system');
    this.broadcastCues([{ type: 'sfx.play', sfx: 'buff_apply' }]);
    this.broadcastState();
  }

  private async resumeSavedSession(sessionId: string): Promise<void> {
    const saved = this.persistence.loadSession(sessionId);
    if (!saved) {
      this.addLog('Dungeon Master', 'Could not find that saved adventure slot.', 'system');
      this.broadcastState();
      return;
    }

    this.clearAllTimers();
    this.clearModals();
    this.pendingTravelSceneIdx = null;
    const myCutscene = ++this.cutsceneId;

    this.adventureLength = saved.adventureLength || 'medium';
    this.activeCartridge = saved.cartridge;
    this.state.activeCampaignId = saved.campaignId;
    this.state.activeCampaign = this.loader.getSummary(saved.campaignId);
    this.state.adventureLength = this.adventureLength;
    this.state.sceneIndex = Math.min(saved.sceneIndex, this.activeCartridge.scenes.length - 1);
    this.state.totalScenes = this.activeCartridge.scenes.length;
    this.state.scene = this.activeCartridge.scenes[this.state.sceneIndex];
    this.state.phase = 'explore';
    this.state.enemies = [];
    this.state.turnOrder = [];
    this.state.victoryAwards = [];
    this.state.victoryEpilogue = undefined;

    // Restore players cleanly in formation; absent humans remain controllable as AI Bots until they tap Reclaim on phone!
    this.state.players = (saved.players || []).map((p, idx) => {
      const pos = getFormationPos(idx, 0, 4.8);
      return {
        ...p,
        bonusDamage: p.bonusDamage ?? 0,
        attackBonus: p.attackBonus ?? 0,
        purchasedUpgrades: p.purchasedUpgrades ?? [],
        level: p.level ?? 1,
        xp: p.xp ?? 0,
        xpToNext: p.xpToNext ?? xpRequiredForNextLevel(p.level ?? 1),
        titles: p.titles ?? [],
        careerStats: p.careerStats ?? emptyCareerStats(),
        x: pos.x,
        z: pos.z
      };
    });
    this.state.narrationLog = saved.narrationLog?.length ? [...saved.narrationLog] : this.state.narrationLog;

    // Dramatic "PREVIOUSLY ON PARTYCAST..." Qwen Voiced Recap Cutscene!
    this.broadcastCues([
      { type: 'cutscene.start', title: `PREVIOUSLY ON ${this.activeCartridge.title.toUpperCase()}` },
      {
        type: 'camera.orbit',
        lookX: 0,
        lookY: 1.75,
        lookZ: 4.8,
        y: 3.1,
        radius: 5.0,
        startAngle: Math.PI - 0.72,
        endAngle: Math.PI + 0.72,
        duration: 8.5
      },
      { type: 'actor.cheer' },
      { type: 'sfx.play', sfx: 'buff_apply' }
    ]);

    this.state.dmThinking = true;
    this.broadcastState();

    const highlights = (saved.narrationLog || [])
      .filter((e) => e.kind === 'dm' || e.kind === 'combat')
      .slice(0, 6)
      .map((e) => e.text);

    const recap = await this.aiDm.generateRecap({
      campaignTitle: this.activeCartridge.title,
      sceneTitle: this.state.scene.title,
      heroNames: this.state.players.map((p) => p.name),
      recentHighlights: highlights
    });

    if (this.cutsceneId !== myCutscene) return;
    this.state.dmThinking = false;
    this.addLog('Dungeon Master', recap, 'dm');
    this.broadcastState();

    this.runAfterTvSpeech(() => {
      if (this.cutsceneId !== myCutscene) return;
      this.broadcastCues([{ type: 'cutscene.end' }]);
      this.broadcastState();
    }, 550);
  }

  private async triggerVictory(): Promise<void> {
    this.clearAllTimers();
    this.clearModals();
    this.state.phase = 'victory';

    // Campaign-specific permanent Hero Title!
    const cid = this.activeCartridge.id.toLowerCase();
    const earnedTitle = cid.includes('winterkeep')
      ? 'Hero of Winterkeep'
      : cid.includes('obsidian')
        ? 'Obsidian Conqueror'
        : cid.includes('goblin')
          ? 'Goblinbane'
          : cid.includes('tavern') || cid.includes('crypt')
            ? 'Crypt Banisher'
            : `Champion of ${this.activeCartridge.title}`;

    for (const p of this.state.players) {
      p.careerStats.adventuresCompleted += 1;
      if (!p.titles.includes(earnedTitle)) {
        p.titles.push(earnedTitle);
      }
    }

    // Grant Victory XP (triggers celebratory level-up if earned!)
    this.awardPartyXp(120, 'Campaign Victory');

    // Compute End-of-Campaign Awards!
    const awards: CampaignAward[] = [];
    const players = this.state.players;
    if (players.length > 0) {
      const topDmg = players.slice().sort((a, b) => b.careerStats.damageDealt - a.careerStats.damageDealt)[0];
      if (topDmg && topDmg.careerStats.damageDealt > 0) {
        awards.push({
          icon: '⚔️',
          title: 'Heavy Hitter',
          winnerName: topDmg.name,
          detail: `${topDmg.careerStats.damageDealt} total damage dealt`
        });
      }
      const topKills = players.slice().sort((a, b) => b.careerStats.kills - a.careerStats.kills)[0];
      if (topKills && topKills.careerStats.kills > 0) {
        awards.push({
          icon: '💀',
          title: 'Monster Slayer',
          winnerName: topKills.name,
          detail: `${topKills.careerStats.kills} foes vanquished`
        });
      }
      const topHeal = players.slice().sort((a, b) => b.careerStats.healingDone - a.careerStats.healingDone)[0];
      if (topHeal && topHeal.careerStats.healingDone > 0) {
        awards.push({
          icon: '💚',
          title: 'Party Lifesaver',
          winnerName: topHeal.name,
          detail: `${topHeal.careerStats.healingDone} HP restored`
        });
      }
      const topCrits = players.slice().sort((a, b) => b.careerStats.crits - a.careerStats.crits)[0];
      if (topCrits && topCrits.careerStats.crits > 0) {
        awards.push({
          icon: '🎯',
          title: 'Natural 20 Legend',
          winnerName: topCrits.name,
          detail: `${topCrits.careerStats.crits} Critical Hit${topCrits.careerStats.crits === 1 ? '' : 's'}`
        });
      }
      const topRiddle = players.slice().sort((a, b) => b.careerStats.riddlesSolved - a.careerStats.riddlesSolved)[0];
      if (topRiddle && topRiddle.careerStats.riddlesSolved > 0) {
        awards.push({
          icon: '🗿',
          title: 'Oracle Sage',
          winnerName: topRiddle.name,
          detail: `${topRiddle.careerStats.riddlesSolved} riddle${topRiddle.careerStats.riddlesSolved === 1 ? '' : 's'} solved`
        });
      }
      if (awards.length < 2) {
        const richest = players.slice().sort((a, b) => b.gold - a.gold)[0];
        if (richest) {
          awards.push({
            icon: '🪙',
            title: 'Treasure Magnet',
            winnerName: richest.name,
            detail: `${richest.gold} Gold in pouch`
          });
        }
      }
    }

    this.state.victoryAwards = awards.slice(0, 4);
    this.addLog('Dungeon Master', this.activeCartridge.victoryText, 'dm');
    this.broadcastCues([
      { type: 'actor.cheer' },
      { type: 'sfx.play', sfx: 'heal_impact' }
    ]);
    this.broadcastState();

    // Generate Qwen Epilogue & write to Hall of Legends Chronicle!
    const epilogue = await this.aiDm.generateVictoryEpilogue({
      campaignTitle: this.activeCartridge.title,
      heroNames: players.map((p) => p.name),
      awardLines: this.state.victoryAwards.map((a) => `${a.winnerName}: ${a.title} (${a.detail})`)
    });
    this.state.victoryEpilogue = epilogue;
    this.state.savedHeroes = this.persistence.upsertPlayersToRoster(this.state.players);
    this.state.chronicle = this.persistence.appendChronicle({
      id: `chr_${Date.now().toString(36)}`,
      completedAt: Date.now(),
      campaignId: this.activeCartridge.id,
      campaignTitle: this.activeCartridge.title,
      adventureLength: this.adventureLength,
      heroNames: players.map((p) => p.name),
      epilogue,
      awards: this.state.victoryAwards
    });
    this.broadcastState();
  }

  private resetGame(): void {
    this.stopSpectatorMode(true);
    if (this.state.phase === 'explore' || this.state.phase === 'combat') {
      this.autoSave();
    }
    this.cutsceneId++;
    this.cutsceneActive = false;
    this.pendingTravelSceneIdx = null;
    this.clearAllTimers();
    const { joinUrl, qrDataUrl, activeCampaignId } = this.state;
    const existingPlayers = this.state.players;
    this.state = this.createInitialState(joinUrl, qrDataUrl, activeCampaignId);
    // Keep party heroes and their earned levels/gear ready in the lobby for the next quest!
    existingPlayers.forEach((p, idx) => {
      const pos = getFormationPos(idx);
      p.hp = p.maxHp;
      p.mana = p.maxMana;
      p.shielded = false;
      p.secretWhisper = undefined;
      p.x = pos.x;
      p.z = pos.z;
    });
    this.state.players = existingPlayers;
    this.broadcastCues([{ type: 'cutscene.end' }]);
    this.broadcastState();
  }
}

async function main() {
  const lanIp = getLanIp();
  const joinUrl = `http://${lanIp}:${PORT}/play`;
  const qrDataUrl = await QRCode.toDataURL(joinUrl, {
    width: 260,
    margin: 2,
    color: { dark: '#0f172a', light: '#ffffff' }
  });

  const loader = new CampaignLoader(CAMPAIGNS_DIR);
  const persistence = new PersistenceManager(ROOT_DIR);
  const game = new PartyCastGame(loader, persistence, joinUrl, qrDataUrl);

  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use(express.static(PUBLIC_DIR));
  app.use(express.static(DIST_DIR));

  app.get('/api/campaigns', (_req, res) => {
    res.json({ campaigns: loader.reload() });
  });

  app.post('/api/campaigns/upload', (req, res) => {
    try {
      const filename = String(req.body?.filename || `custom_${Date.now()}.json`);
      const content = typeof req.body?.content === 'string' ? req.body.content : JSON.stringify(req.body?.content);
      const summary = loader.saveUploadedCartridge(filename, content);
      game.reloadCampaigns(summary.id);
      res.json({ ok: true, campaign: summary });
    } catch (err: any) {
      res.status(400).json({ ok: false, error: err?.message || 'Invalid campaign JSON' });
    }
  });

  app.post('/api/campaigns/generate', async (req, res) => {
    try {
      const idea = String(req.body?.prompt || '').trim();
      if (!idea) {
        res.status(400).json({ ok: false, error: 'Please enter an adventure idea!' });
        return;
      }
      const rawVibe = String(req.body?.vibe || 'heroic');
      const vibe = (['heroic', 'funny', 'spooky', 'holiday'].includes(rawVibe) ? rawVibe : 'heroic') as
        | 'heroic'
        | 'funny'
        | 'spooky'
        | 'holiday';

      const { cartridge, filename, usedQwen } = await AdventureForge.generateAndSave(CAMPAIGNS_DIR, idea, vibe);
      game.reloadCampaigns(cartridge.id);
      res.json({
        ok: true,
        usedQwen,
        filename,
        campaign: loader.getSummary(cartridge.id)
      });
    } catch (err: any) {
      console.error('[AdventureForge Error]', err);
      res.status(500).json({ ok: false, error: err?.message || 'Failed to forge adventure' });
    }
  });

  app.delete('/api/campaigns/:id', (req, res) => {
    const id = String(req.params.id || '');
    const ok = loader.deleteCartridge(id);
    if (!ok) {
      res.status(400).json({ ok: false, error: 'Cannot delete built-in or unknown campaign' });
      return;
    }
    const nextSummary = loader.listSummaries()[0];
    game.reloadCampaigns(nextSummary?.id);
    res.json({ ok: true });
  });

  const ttsCacheDir = path.join(os.tmpdir(), 'partycast_tts_cache');
  fs.mkdirSync(ttsCacheDir, { recursive: true });
  const kokoroTts = new KokoroOfflineTTS(ttsCacheDir);

  app.post('/api/tts', async (req, res) => {
    try {
      const rawText = String(req.body?.text || '').trim().slice(0, 420);
      if (!rawText) {
        res.status(400).json({ error: 'Empty text' });
        return;
      }

      // Clean emoji/symbols & apply phonetic overrides so the neural narrator pronounces every family name warmly!
      const spokenText = rawText
        .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
        .replace(/\bMihwa\b/gi, 'Mee-wah')
        .replace(/\s+/g, ' ')
        .trim();

      const speaker = String(req.body?.speaker || '').toLowerCase();
      let presetKey = String(req.body?.preset || 'sage');
      if (speaker.includes('malakor') || speaker.includes('vaelor') || speaker.includes('lich') || speaker.includes('lord') || speaker.includes('boss') || speaker.includes('snarltooth') || speaker.includes('krag') || speaker.includes('warchief') || speaker.includes('baron') || speaker.includes('phantom') || speaker.includes('demon') || speaker.includes('oracle') || speaker.includes('statue') || speaker.includes('sphinx')) {
        presetKey = 'villain';
      } else if (speaker.includes('gareth')) {
        presetKey = 'hero_knight';
      } else if (speaker.includes('lyra')) {
        presetKey = 'hero_mage';
      } else if (speaker.includes('clara')) {
        presetKey = 'hero_paladin';
      } else if (speaker.includes('bjorn')) {
        presetKey = 'hero_barbarian';
      } else if (speaker.includes('bard')) {
        presetKey = 'hero_bard';
      } else if (speaker.includes('barnaby') || speaker.includes('torin') || speaker.includes('barkeep') || speaker.includes('rowan') || speaker.includes('maren') || speaker.includes('innkeeper') || speaker.includes('merchant') || speaker.includes('peddler') || speaker.includes('quartermaster')) {
        presetKey = 'innkeeper';
      }

      // 1. Prefer 100% local offline Kokoro-82M neural TTS (works on cruises / air-gapped Wi-Fi!)
      const kokoroWav = await kokoroTts.synthesizeToWav(spokenText, presetKey);
      if (kokoroWav) {
        res.setHeader('Content-Type', 'audio/wav');
        res.setHeader('X-TTS-Engine', 'kokoro-82m-offline');
        res.sendFile(kokoroWav);
        return;
      }

      // 2. Seamless fallback to edge-tts while Kokoro warms up on first boot
      const preset = VOICE_PRESETS[presetKey] || VOICE_PRESETS.sage;
      const hash = crypto.createHash('md5').update(`${preset.voice}|${preset.pitch}|${preset.rate}|${spokenText}`).digest('hex');
      const outPath = path.join(ttsCacheDir, `${hash}.mp3`);

      if (!fs.existsSync(outPath)) {
        await execFileAsync(
          EDGE_TTS_BIN,
          [
            `--voice=${preset.voice}`,
            `--pitch=${preset.pitch}`,
            `--rate=${preset.rate}`,
            `--text=${spokenText}`,
            `--write-media=${outPath}`
          ],
          { timeout: 15000 }
        );
      }

      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('X-TTS-Engine', 'edge-tts');
      res.sendFile(outPath);
    } catch (err: any) {
      console.error('[TTS Error]', err?.message || err);
      res.status(500).json({ error: 'TTS generation failed' });
    }
  });

  app.get(['/', '/tv'], (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'tv.html'));
  });

  app.get('/play', (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'play.html'));
  });

  app.get('/dev', (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'dev.html'));
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', joinUrl });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    game.addClient(ws);
    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as ClientMessage;
        await game.handleMessage(ws, msg);
      } catch (err) {
        console.error('[PartyCast WS Error]', err);
      }
    });
    ws.on('close', () => {
      game.removeClient(ws);
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`\n🎲 PartyCast Server Online!`);
    console.log(`   📺 Full-Screen TV DM:   http://localhost:${PORT}/tv`);
    console.log(`   📱 Phone PWA Client:    ${joinUrl}`);
    console.log(`   🧪 5-Phone Simulator:   http://localhost:${PORT}/dev\n`);
  });
}

main();
