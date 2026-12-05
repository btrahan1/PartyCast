import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

// Kokoro-82M (Apache 2.0) — 100% local, offline, commercial-safe neural TTS!
const KOKORO_MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';

export const KOKORO_VOICE_MAP: Record<string, { voice: string; speed: number }> = {
  sage: { voice: 'bm_george', speed: 0.94 },
  baritone: { voice: 'am_onyx', speed: 0.92 },
  british: { voice: 'bm_fable', speed: 0.96 },
  villain: { voice: 'am_fenrir', speed: 0.88 },
  innkeeper: { voice: 'bm_lewis', speed: 1.02 },
  hero_knight: { voice: 'bm_daniel', speed: 0.98 },
  hero_mage: { voice: 'af_heart', speed: 1.02 },
  hero_bard: { voice: 'am_puck', speed: 1.05 },
  hero_barbarian: { voice: 'am_adam', speed: 0.94 },
  hero_paladin: { voice: 'bf_emma', speed: 1.0 }
};

export class KokoroOfflineTTS {
  private tts: any = null;
  private initPromise: Promise<boolean> | null = null;
  private ready = false;
  private failed = false;
  private synthQueue: Promise<void> = Promise.resolve();
  private cacheDir: string;

  constructor(cacheDir: string) {
    this.cacheDir = cacheDir;
    fs.mkdirSync(this.cacheDir, { recursive: true });
    // Warm up Kokoro in the background at server boot (downloads ~92MB q8 ONNX once, then 100% offline!)
    void this.ensureInitialized();
  }

  public isReady(): boolean {
    return this.ready && !!this.tts;
  }

  public ensureInitialized(): Promise<boolean> {
    if (this.ready && this.tts) return Promise.resolve(true);
    if (this.failed) return Promise.resolve(false);
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      try {
        console.log('[Kokoro TTS] Loading local offline Kokoro-82M neural voice engine (fp32 AVX-512)...');
        const { KokoroTTS } = await import('kokoro-js');
        this.tts = await KokoroTTS.from_pretrained(KOKORO_MODEL_ID, {
          dtype: 'fp32',
          device: 'cpu'
        });
        this.ready = true;
        console.log('[Kokoro TTS] Offline Kokoro-82M (fp32) READY! (100% local, zero cloud)');
        return true;
      } catch (err: any) {
        this.failed = true;
        console.warn('[Kokoro TTS] Offline engine unavailable (will fall back to edge-tts):', err?.message || err);
        return false;
      }
    })();

    return this.initPromise;
  }

  /**
   * Synthesizes spokenText to a cached .wav file on disk using Kokoro-82M.
   * Returns the absolute path to the .wav file, or null if Kokoro is still warming up / unavailable.
   */
  public async synthesizeToWav(spokenText: string, presetKey: string): Promise<string | null> {
    if (!this.ready || !this.tts) {
      return null;
    }

    const cfg = KOKORO_VOICE_MAP[presetKey] || KOKORO_VOICE_MAP.sage;
    const hash = crypto
      .createHash('md5')
      .update(`kokoro_fp32_v2|${cfg.voice}|${cfg.speed}|${spokenText}`)
      .digest('hex');
    const outPath = path.join(this.cacheDir, `${hash}.wav`);

    if (fs.existsSync(outPath)) {
      return outPath;
    }

    return new Promise<string | null>((resolve) => {
      this.synthQueue = this.synthQueue.then(async () => {
        try {
          if (fs.existsSync(outPath)) {
            resolve(outPath);
            return;
          }
          const audio = await this.tts.generate(spokenText, {
            voice: cfg.voice as any,
            speed: cfg.speed
          });
          await audio.save(outPath);
          resolve(outPath);
        } catch (err: any) {
          console.warn('[Kokoro TTS] Synthesis error:', err?.message || err);
          resolve(null);
        }
      });
    });
  }
}
