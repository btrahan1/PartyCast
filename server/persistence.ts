import fs from 'fs';
import path from 'path';
import type {
  AdventureLength,
  CampaignCartridge,
  ChronicleEntry,
  GamePhase,
  NarrationEntry,
  PlayerState,
  SavedHeroProfile,
  SavedSessionSummary
} from '../src/shared/types';

export interface SavedSessionFile {
  id: string;
  name: string;
  isAutosave?: boolean;
  updatedAt: number;
  campaignId: string;
  campaignTitle: string;
  adventureLength: AdventureLength;
  phase: GamePhase;
  sceneIndex: number;
  cartridge: CampaignCartridge;
  players: PlayerState[];
  narrationLog: NarrationEntry[];
}

export class PersistenceManager {
  private savesDir: string;
  private sessionsDir: string;
  private heroesPath: string;
  private chroniclePath: string;

  constructor(rootDir: string) {
    this.savesDir = path.join(rootDir, 'saves');
    this.sessionsDir = path.join(this.savesDir, 'sessions');
    this.heroesPath = path.join(this.savesDir, 'heroes.json');
    this.chroniclePath = path.join(this.savesDir, 'chronicle.json');

    fs.mkdirSync(this.sessionsDir, { recursive: true });
  }

  // ---- PERSISTENT HERO ROSTER ----
  public loadHeroes(): SavedHeroProfile[] {
    try {
      if (!fs.existsSync(this.heroesPath)) return [];
      const raw = fs.readFileSync(this.heroesPath, 'utf-8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private writeHeroes(heroes: SavedHeroProfile[]): void {
    fs.writeFileSync(this.heroesPath, JSON.stringify(heroes, null, 2), 'utf-8');
  }

  public upsertPlayersToRoster(players: PlayerState[]): SavedHeroProfile[] {
    const heroes = this.loadHeroes();
    const byId = new Map(heroes.map((h) => [h.heroId, h]));

    for (const p of players) {
      if (p.isBot) continue; // Only persist real/simulated player heroes in the Tavern Ledger!
      const heroId = p.heroId || `hero_${p.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${p.classId}`;
      p.heroId = heroId;

      const profile: SavedHeroProfile = {
        heroId,
        name: p.name,
        classId: p.classId,
        level: p.level,
        xp: p.xp,
        xpToNext: p.xpToNext,
        maxHp: p.maxHp,
        maxMana: p.maxMana,
        ac: p.ac,
        bonusDamage: p.bonusDamage,
        attackBonus: p.attackBonus,
        gold: p.gold,
        potions: p.potions,
        purchasedUpgrades: Array.from(new Set(p.purchasedUpgrades || [])),
        titles: Array.from(new Set(p.titles || [])),
        careerStats: { ...p.careerStats },
        lastPlayedAt: Date.now()
      };
      byId.set(heroId, profile);
    }

    const updated = Array.from(byId.values()).sort((a, b) => b.lastPlayedAt - a.lastPlayedAt);
    this.writeHeroes(updated);
    return updated;
  }

  public deleteHero(heroId: string): SavedHeroProfile[] {
    const filtered = this.loadHeroes().filter((h) => h.heroId !== heroId);
    this.writeHeroes(filtered);
    return filtered;
  }

  // ---- SAVED ADVENTURE SESSIONS ----
  public listSessions(): SavedSessionSummary[] {
    try {
      const files = fs.readdirSync(this.sessionsDir).filter((f) => f.endsWith('.json'));
      const out: SavedSessionSummary[] = [];
      for (const f of files) {
        try {
          const data = JSON.parse(fs.readFileSync(path.join(this.sessionsDir, f), 'utf-8')) as SavedSessionFile;
          out.push({
            id: data.id,
            name: data.name,
            campaignId: data.campaignId,
            campaignTitle: data.campaignTitle,
            adventureLength: data.adventureLength || 'medium',
            sceneIndex: data.sceneIndex,
            totalScenes: data.cartridge?.scenes?.length || 3,
            sceneTitle: data.cartridge?.scenes?.[data.sceneIndex]?.title || 'Adventure',
            heroNames: (data.players || []).map((p) => p.name),
            updatedAt: data.updatedAt,
            isAutosave: !!data.isAutosave
          });
        } catch {
          // ignore malformed file
        }
      }
      return out.sort((a, b) => b.updatedAt - a.updatedAt);
    } catch {
      return [];
    }
  }

  public saveSession(data: SavedSessionFile): SavedSessionSummary[] {
    const safeId = data.id.replace(/[^a-zA-Z0-9_-]/g, '_');
    const outPath = path.join(this.sessionsDir, `${safeId}.json`);
    fs.writeFileSync(outPath, JSON.stringify({ ...data, id: safeId }, null, 2), 'utf-8');
    return this.listSessions();
  }

  public loadSession(sessionId: string): SavedSessionFile | null {
    const safeId = sessionId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const filePath = path.join(this.sessionsDir, `${safeId}.json`);
    if (!fs.existsSync(filePath)) return null;
    try {
      return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as SavedSessionFile;
    } catch {
      return null;
    }
  }

  public deleteSession(sessionId: string): SavedSessionSummary[] {
    const safeId = sessionId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const filePath = path.join(this.sessionsDir, `${safeId}.json`);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    return this.listSessions();
  }

  // ---- HALL OF LEGENDS CHRONICLE ----
  public loadChronicle(): ChronicleEntry[] {
    try {
      if (!fs.existsSync(this.chroniclePath)) return [];
      const raw = fs.readFileSync(this.chroniclePath, 'utf-8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  public appendChronicle(entry: ChronicleEntry): ChronicleEntry[] {
    const list = this.loadChronicle();
    list.unshift(entry);
    if (list.length > 40) list.length = 40;
    fs.writeFileSync(this.chroniclePath, JSON.stringify(list, null, 2), 'utf-8');
    return list;
  }
}
