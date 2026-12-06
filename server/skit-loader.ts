import fs from 'fs';
import path from 'path';
import type { SkitCartridge, SkitSummary } from '../src/shared/skit-types';

// Loads and validates skit JSON cartridges from the skits/ directory.
// Mirrors CampaignLoader: invalid files are skipped with a console warning, never fatal.
export class SkitLoader {
  private dir: string;
  private skits = new Map<string, { skit: SkitCartridge; filename: string }>();

  constructor(skitsDir: string) {
    this.dir = skitsDir;
    fs.mkdirSync(this.dir, { recursive: true });
    this.reload();
  }

  public reload(): SkitSummary[] {
    this.skits.clear();
    const files = fs
      .readdirSync(this.dir)
      .filter((f) => f.toLowerCase().endsWith('.json'))
      .sort();

    for (const filename of files) {
      const fullPath = path.join(this.dir, filename);
      try {
        const raw = fs.readFileSync(fullPath, 'utf-8');
        const parsed = JSON.parse(raw) as SkitCartridge;
        const err = this.validate(parsed);
        if (err) {
          console.warn(`[SkitLoader] Skipping invalid skit ${filename}: ${err}`);
          continue;
        }
        this.skits.set(parsed.id, { skit: parsed, filename });
      } catch (err: any) {
        console.warn(`[SkitLoader] Failed reading ${filename}:`, err?.message || err);
      }
    }

    console.log(`[SkitLoader] Loaded ${this.skits.size} skit cartridge(s) from ${this.dir}`);
    return this.listSummaries();
  }

  private validate(skit: any): string | null {
    if (!skit || typeof skit !== 'object') return 'not an object';
    if (!skit.id || typeof skit.id !== 'string') return 'missing id';
    if (!skit.menuLabel || typeof skit.menuLabel !== 'string') return 'missing menuLabel';
    if (!skit.title || typeof skit.title !== 'string') return 'missing title';
    if (!Array.isArray(skit.cast)) return 'missing cast array';
    if (!Array.isArray(skit.beats) || skit.beats.length === 0) return 'missing/empty beats array';
    for (let i = 0; i < skit.beats.length; i++) {
      const beat = skit.beats[i];
      if (!beat || typeof beat !== 'object') return `beat ${i} is not an object`;
      if (beat.narration && (!beat.narration.speaker || !beat.narration.text)) {
        return `beat ${i} narration missing speaker/text`;
      }
    }
    return null;
  }

  public listSummaries(): SkitSummary[] {
    return Array.from(this.skits.values()).map(({ skit }) => ({
      id: skit.id,
      menuLabel: skit.menuLabel,
      title: skit.title,
      description: skit.description || ''
    }));
  }

  public getClone(skitId: string): SkitCartridge | null {
    const entry = this.skits.get(skitId);
    if (!entry) return null;
    return JSON.parse(JSON.stringify(entry.skit)) as SkitCartridge;
  }

  public has(skitId: string): boolean {
    return this.skits.has(skitId);
  }
}