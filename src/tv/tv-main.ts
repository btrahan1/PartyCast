import { HERO_CLASSES } from '../shared/classes';
import type { ClientMessage, GameState, ServerMessage } from '../shared/types';
import type { SkitSummary } from '../shared/skit-types';
import { TVStage } from './tv-stage';
import { TVSoundscape, type MusicMood } from './tv-audio';
import { TurnPortraitStage } from './turn-portrait';
import { DmReactionPopup } from './dm-reaction';

class TVApp {
  private ws!: WebSocket;
  private stage: TVStage;
  private soundscape = new TVSoundscape();
  private inTravelMontage = false;
  private lastState: GameState | null = null;
  private lastRollTimestamp = 0;
  private lastSpokenId = '';
  private rollHideTimer: number | null = null;
  private forceShowQr = false;
  private voicePreset = 'sage';
  private activeAudio: HTMLAudioElement | null = null;
  private ttsAbort: AbortController | null = null;
  private voiceQueue: Array<{ id: string; text: string; speaker: string }> = [];
  private isSpeaking = false;
  private lastSkitIds = '';

  // DOM
  private tvAppEl = document.getElementById('tv-app')!;
  private cinemaSubText = document.getElementById('cinema-sub-text')!;
  private cinemaTitleText = document.getElementById('cinema-title-text')!;
  private musicOverrideMood: MusicMood | null = null;
  private sceneTitle = document.getElementById('tv-scene-title')!;
  private sceneSubtitle = document.getElementById('tv-scene-subtitle')!;
  private aiBadge = document.getElementById('tv-ai-badge')!;
  private botBrainBtn = document.getElementById('btn-tv-bot-brain') as HTMLButtonElement;
  private musicBtn = document.getElementById('btn-tv-music') as HTMLButtonElement;
  private currentBotBrain: 'tactical' | 'qwen' = 'tactical';
  private voiceSelect = document.getElementById('tv-voice-select') as HTMLSelectElement;
  private dmAvatar = document.querySelector('.dm-avatar') as HTMLElement;
  private initBar = document.getElementById('tv-initiative-bar')!;
  private lobbyOverlay = document.getElementById('lobby-overlay')!;
  private lobbySavesWrap = document.getElementById('lobby-saves-wrap')!;
  private lobbySavesList = document.getElementById('lobby-saves-list')!;
  private victoryOverlay = document.getElementById('victory-overlay')!;
  private victoryTitle = document.getElementById('victory-title')!;
  private victoryText = document.getElementById('victory-text')!;
  private victoryEpilogue = document.getElementById('victory-epilogue')!;
  private victoryAwards = document.getElementById('victory-awards')!;
  private chronicleOverlay = document.getElementById('chronicle-overlay')!;
  private chronicleHeroes = document.getElementById('chronicle-heroes')!;
  private chronicleEntries = document.getElementById('chronicle-entries')!;
  private partyOverlay = document.getElementById('party-overlay')!;
  private partyModalSub = document.getElementById('party-modal-sub')!;
  private partySheetsGrid = document.getElementById('party-sheets-grid')!;
  private forgeOverlay = document.getElementById('forge-overlay')!;
  private forgeInput = document.getElementById('forge-prompt-input') as HTMLTextAreaElement;
  private forgeStatus = document.getElementById('forge-status')!;
  private forgeSubmitBtn = document.getElementById('btn-forge-submit') as HTMLButtonElement;
  private selectedForgeVibe: 'heroic' | 'funny' | 'spooky' | 'holiday' = 'heroic';
  private eventPanel = document.getElementById('tv-event-panel')!;
  private lastEventPanelKey = '';
  private lastAwardSig = '';
  private qrImg = document.getElementById('lobby-qr-img') as HTMLImageElement;
  private joinUrlEl = document.getElementById('lobby-join-url')!;
  private campaignShelfEl = document.getElementById('lobby-campaign-shelf')!;
  private campaignBadgeEl = document.getElementById('lobby-campaign-badge')!;
  private campaignTitleEl = document.getElementById('lobby-campaign-title')!;
  private campaignDescEl = document.getElementById('lobby-campaign-desc')!;
  private lastCampaignId = '';
  private rosterEl = document.getElementById('lobby-roster')!;
  private countEl = document.getElementById('lobby-player-count')!;
  private dmSpeaker = document.getElementById('dm-speaker')!;
  private dmNarration = document.getElementById('dm-narration')!;
  private dmThinking = document.getElementById('dm-thinking')!;
  private rollCallout = document.getElementById('roll-callout')!;
  private rollDieNum = document.getElementById('roll-die-num')!;
  private rollHeadline = document.getElementById('roll-headline')!;
  private rollDetail = document.getElementById('roll-detail')!;
  private battleActionBanner = document.getElementById('battle-action-banner');
  private battleBannerTimer: number | null = null;
  private activeTurnCard = document.getElementById('active-turn-card');
  private atcAvatar = document.getElementById('atc-avatar');
  private atcKicker = document.getElementById('atc-kicker');
  private atcName = document.getElementById('atc-name');
  private atcSub = document.getElementById('atc-sub');
  private atcHpFill = document.getElementById('atc-hp-fill');
  private atcMpWrap = document.getElementById('atc-mp-wrap');
  private atcMpFill = document.getElementById('atc-mp-fill');
  private atcPrompt = document.getElementById('atc-prompt');
  private lastActiveTurnKey = '';
  private turnPortrait: TurnPortraitStage | null = null;
  private dmReaction: DmReactionPopup | null = null;
  private llmSelect = document.getElementById('lobby-llm-select') as HTMLSelectElement | null;
  private llmLocalGroup = document.getElementById('llm-group-local') as HTMLOptGroupElement | null;
  private llmStatusEl = document.getElementById('lobby-llm-status');
  private llmProgressWrap = document.getElementById('lobby-llm-progress-wrap');
  private llmProgressBar = document.getElementById('lobby-llm-progress-bar');
  private lastLocalModelsKey = '';
  private webllmModule: any = null;
  private webgpuEngine: any = null;
  private webgpuLoadedModel = '';
  private webgpuLoading = false;
  private webgpuQueue: Promise<void> = Promise.resolve();
  private webgpuCallCount = 0;

  constructor() {
    const resetCamBtn = document.getElementById('btn-tv-reset-cam');
    this.stage = new TVStage(
      document.getElementById('stage-canvas')!,
      document.getElementById('stage-overlays')!,
      () => this.isSpeaking,
      (isManual) => {
        if (resetCamBtn) resetCamBtn.style.display = isManual ? 'inline-flex' : 'none';
      },
      (poiId) => {
        this.send({ type: 'host.trigger_poi', poiId });
      }
    );
    if (this.atcAvatar) {
      this.turnPortrait = new TurnPortraitStage(this.atcAvatar);
    }
    const dmReactionEl = document.getElementById('dm-reaction-popup');
    if (dmReactionEl) {
      this.dmReaction = new DmReactionPopup(dmReactionEl);
    }
    this.setupAutoHideTopbar();
    resetCamBtn?.addEventListener('click', () => this.stage.resetCamera());
    window.addEventListener('keydown', (e) => {
      if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') return;
      const k = e.key.toLowerCase();
      if (k === 'r') {
        this.stage.resetCamera();
      } else if (k === 'p') {
        this.partyOverlay.classList.toggle('hidden');
      } else if (k === 'm') {
        this.soundscape.toggle();
        this.updateMusicButton();
      } else if (e.key === 'Escape') {
        this.partyOverlay.classList.add('hidden');
        this.chronicleOverlay.classList.add('hidden');
        this.forgeOverlay.classList.add('hidden');
      }
    });
    this.bindUI();
    this.connect();
  }

  private setupAutoHideTopbar(): void {
    const topbar = document.getElementById('tv-topbar');
    if (!topbar) return;

    let hideTimer: number | null = null;
    let pointerOverBar = false;

    const scheduleHide = (delayMs = 2000) => {
      if (hideTimer) window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => {
        const activeTag = document.activeElement?.tagName;
        if (pointerOverBar || (activeTag === 'SELECT' && topbar.contains(document.activeElement))) {
          return;
        }
        topbar.classList.remove('controls-visible');
      }, delayMs);
    };

    const showBar = (delayMs = 2200) => {
      topbar.classList.add('controls-visible');
      scheduleHide(delayMs);
    };

    // Show briefly on load so the host sees controls exist, then tuck away cleanly!
    showBar(3500);

    topbar.addEventListener('mouseenter', () => {
      pointerOverBar = true;
      topbar.classList.add('controls-visible');
      if (hideTimer) window.clearTimeout(hideTimer);
    });
    topbar.addEventListener('mouseleave', () => {
      pointerOverBar = false;
      scheduleHide(1400);
    });
    topbar.addEventListener('focusout', () => {
      if (!pointerOverBar) scheduleHide(1200);
    });

    window.addEventListener('mousemove', (e) => {
      if (e.clientY <= 86) {
        showBar(2200);
      }
    });
  }

  private bindUI(): void {
    this.botBrainBtn?.addEventListener('click', () => {
      const next = this.currentBotBrain === 'tactical' ? 'qwen' : 'tactical';
      this.send({ type: 'host.set_bot_brain', mode: next });
    });

    this.updateMusicButton();
    this.musicBtn?.addEventListener('click', () => {
      this.soundscape.toggle();
      this.updateMusicButton();
    });

    this.voiceSelect?.addEventListener('change', () => {
      this.voicePreset = this.voiceSelect.value;
      if (this.voicePreset === 'off') {
        this.stopVoice(true);
      } else {
        this.stopVoice(true);
        this.enqueueNarration(
          'test_voice_switch',
          'Gather round the fire, brave heroes. Your tale begins tonight.',
          'Dungeon Master'
        );
      }
    });

    document.getElementById('btn-tv-test-voice')?.addEventListener('click', () => {
      if (this.voicePreset === 'off') {
        this.voicePreset = 'sage';
        if (this.voiceSelect) this.voiceSelect.value = 'sage';
      }
      this.stopVoice(true);
      this.enqueueNarration(
        'test_voice_audition',
        'Snow falls gently over Winterkeep, as the hearth blazes bright and fate awaits the roll of the twenty-sided die.',
        'Dungeon Master'
      );
    });

    document.getElementById('btn-lobby-start')?.addEventListener('click', () => {
      this.forceShowQr = false;
      this.send({ type: 'host.start_adventure' });
    });
    document.getElementById('btn-lobby-clear-party')?.addEventListener('click', () => {
      this.send({ type: 'host.clear_party' });
    });
    document.getElementById('btn-lobby-cutscene')?.addEventListener('click', () => {
      this.forceShowQr = false;
      this.send({ type: 'host.play_cutscene' });
    });
    document.getElementById('btn-tv-cutscene')?.addEventListener('click', () => {
      this.forceShowQr = false;
      this.send({ type: 'host.play_cutscene' });
    });
    document.getElementById('btn-lobby-spectator')?.addEventListener('click', () => {
      this.forceShowQr = false;
      this.partyOverlay.classList.add('hidden');
      this.chronicleOverlay.classList.add('hidden');
      this.send({ type: 'host.start_spectator' });
    });
    document.getElementById('btn-tv-spectator')?.addEventListener('click', () => {
      this.forceShowQr = false;
      if (this.lastState?.spectatorMode) {
        this.send({ type: 'host.stop_spectator' });
      } else {
        this.partyOverlay.classList.add('hidden');
        this.chronicleOverlay.classList.add('hidden');
        this.send({ type: 'host.start_spectator' });
      }
    });
    this.llmSelect?.addEventListener('change', () => {
      const val = this.llmSelect?.value || '';
      void this.handleLlmSelectionChange(val);
    });
    const launchPromo = (promoId: string) => {
      this.forceShowQr = false;
      this.partyOverlay.classList.add('hidden');
      this.chronicleOverlay.classList.add('hidden');
      this.send({ type: 'host.play_promo', promoId });
    };
    const bindPromoSelect = (elId: string) => {
      const sel = document.getElementById(elId) as HTMLSelectElement | null;
      sel?.addEventListener('change', () => {
        const val = sel.value;
        if (val) {
          launchPromo(val);
        }
        sel.value = ''; // Reset back to "📺 Promos & Skits ▾" so you can replay anytime!
      });
    };
    bindPromoSelect('tv-promo-select');
    bindPromoSelect('lobby-promo-select');
    document.getElementById('btn-skip-cutscene')?.addEventListener('click', () => {
      this.stopVoice(true);
      this.tvAppEl.classList.remove('in-cutscene');
      this.send({ type: 'host.skip_cutscene' });
    });
    document.getElementById('btn-lobby-fill')?.addEventListener('click', () => {
      this.send({ type: 'host.quick_fill_bots', count: 4 });
    });
    document.getElementById('btn-reload-cartridges')?.addEventListener('click', () => {
      this.send({ type: 'host.reload_campaigns' });
    });
    document.getElementById('btn-shelf-left')?.addEventListener('click', () => {
      this.campaignShelfEl.scrollBy({ left: -450, behavior: 'smooth' });
    });
    document.getElementById('btn-shelf-right')?.addEventListener('click', () => {
      this.campaignShelfEl.scrollBy({ left: 450, behavior: 'smooth' });
    });

    // Adventure on the Fly — AI Campaign Forge Modal
    document.getElementById('btn-open-forge')?.addEventListener('click', () => {
      this.forgeStatus.classList.add('hidden');
      this.forgeOverlay.classList.remove('hidden');
      this.forgeInput?.focus();
    });
    document.getElementById('btn-forge-close')?.addEventListener('click', () => {
      this.forgeOverlay.classList.add('hidden');
    });
    this.forgeOverlay.addEventListener('click', (e) => {
      if (e.target === this.forgeOverlay) this.forgeOverlay.classList.add('hidden');
    });
    document.querySelectorAll('.forge-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idea = (btn as HTMLElement).dataset.idea || '';
        if (this.forgeInput) this.forgeInput.value = idea;
      });
    });
    document.querySelectorAll('.forge-vibe-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const vibe = (btn as HTMLElement).dataset.vibe as 'heroic' | 'funny' | 'spooky' | 'holiday';
        if (!vibe) return;
        this.selectedForgeVibe = vibe;
        document.querySelectorAll('.forge-vibe-pill').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });
    this.forgeSubmitBtn?.addEventListener('click', async () => {
      const prompt = this.forgeInput?.value.trim();
      if (!prompt) {
        this.forgeInput?.focus();
        return;
      }
      this.forgeSubmitBtn.disabled = true;
      this.forgeSubmitBtn.textContent = '⏳ Forging 3D World...';
      this.forgeStatus.textContent = '✨ Qwen 27B is crafting your custom 3D world, villain, monsters, riddles & cutscenes... (~15–25 seconds)';
      this.forgeStatus.classList.remove('hidden');
      try {
        const res = await fetch('/api/campaigns/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt, vibe: this.selectedForgeVibe })
        });
        const data = await res.json();
        if (!data.ok) {
          this.forgeStatus.textContent = `❌ ${data.error || 'Generation failed'}`;
        } else {
          this.forgeOverlay.classList.add('hidden');
          if (this.forgeInput) this.forgeInput.value = '';
        }
      } catch (err: any) {
        this.forgeStatus.textContent = `❌ Failed: ${err?.message || err}`;
      } finally {
        this.forgeSubmitBtn.disabled = false;
        this.forgeSubmitBtn.textContent = '✨ Forge 3D Adventure!';
      }
    });
    const uploadInput = document.getElementById('input-upload-cartridge') as HTMLInputElement;
    document.getElementById('btn-upload-cartridge')?.addEventListener('click', () => {
      uploadInput?.click();
    });
    uploadInput?.addEventListener('change', async () => {
      const file = uploadInput.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const res = await fetch('/api/campaigns/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filename: file.name, content: text })
        });
        const data = await res.json();
        if (!data.ok) alert(`Cartridge error: ${data.error}`);
      } catch (err: any) {
        alert(`Upload failed: ${err?.message || err}`);
      } finally {
        uploadInput.value = '';
      }
    });
    document.getElementById('btn-tv-qr')?.addEventListener('click', () => {
      this.forceShowQr = !this.forceShowQr;
      this.lobbyOverlay.classList.toggle('hidden', !this.forceShowQr);
      const closeBtn = document.getElementById('btn-lobby-close-qr');
      if (closeBtn) closeBtn.classList.toggle('hidden', !this.forceShowQr || this.lastState?.phase === 'lobby');
    });
    document.getElementById('btn-lobby-close-qr')?.addEventListener('click', () => {
      this.forceShowQr = false;
      this.lobbyOverlay.classList.add('hidden');
    });
    document.getElementById('btn-tv-save')?.addEventListener('click', () => {
      const name = window.prompt('Name this Saved Adventure slot (or leave blank for default):', '');
      if (name === null) return; // cancelled
      this.send({ type: 'host.save_session', name });
    });
    document.getElementById('btn-tv-chronicle')?.addEventListener('click', () => {
      this.partyOverlay.classList.add('hidden');
      this.chronicleOverlay.classList.toggle('hidden');
    });
    document.getElementById('btn-chronicle-close')?.addEventListener('click', () => {
      this.chronicleOverlay.classList.add('hidden');
    });
    document.getElementById('btn-tv-party')?.addEventListener('click', () => {
      this.chronicleOverlay.classList.add('hidden');
      this.partyOverlay.classList.toggle('hidden');
    });
    document.getElementById('btn-party-close')?.addEventListener('click', () => {
      this.partyOverlay.classList.add('hidden');
    });
    // Clicking dark backdrop closes Party or Legends modal
    this.partyOverlay.addEventListener('click', (e) => {
      if (e.target === this.partyOverlay) this.partyOverlay.classList.add('hidden');
    });
    this.chronicleOverlay.addEventListener('click', (e) => {
      if (e.target === this.chronicleOverlay) this.chronicleOverlay.classList.add('hidden');
    });
    document.querySelectorAll('.length-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const len = (btn as HTMLElement).dataset.len as 'short' | 'medium' | 'long';
        if (len) this.send({ type: 'host.set_adventure_length', length: len });
      });
    });
    document.getElementById('btn-tv-ambush')?.addEventListener('click', () => {
      this.forceShowQr = false;
      this.send({ type: 'host.trigger_ambush' });
    });
    document.getElementById('btn-tv-next')?.addEventListener('click', () => {
      this.forceShowQr = false;
      this.send({ type: 'host.next_scene' });
    });
    document.getElementById('btn-tv-reset')?.addEventListener('click', () => {
      this.forceShowQr = false;
      this.send({ type: 'host.reset_game' });
    });
    document.getElementById('btn-victory-replay')?.addEventListener('click', () => {
      this.send({ type: 'host.reset_game' });
    });
    document.getElementById('btn-tv-fullscreen')?.addEventListener('click', () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
      } else {
        document.exitFullscreen().catch(() => {});
      }
    });
  }

  private connect(): void {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    this.ws = new WebSocket(`${proto}//${location.host}/ws`);
    this.ws.onopen = () => {
      this.send({ type: 'register', role: 'tv' });
    };
    this.ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data) as ServerMessage;
      if (msg.type === 'state') {
        this.renderState(msg.state);
      } else if (msg.type === 'llm.request') {
        void this.handleWebLlmRequest(msg.reqId, msg.systemPrompt, msg.userPrompt, msg.maxTokens);
      } else if (msg.type === 'cues') {
        for (const cue of msg.cues) {
          if (cue.type === 'cutscene.start') {
            this.tvAppEl.classList.add('in-cutscene');
            if (this.cinemaSubText) this.cinemaSubText.textContent = cue.value || 'PARTYCAST PRESENTS';
            if (cue.title) this.cinemaTitleText.textContent = cue.title;
          } else if (cue.type === 'cutscene.title') {
            if (this.cinemaSubText && cue.value) this.cinemaSubText.textContent = cue.value;
            if (cue.title) this.cinemaTitleText.textContent = cue.title;
          } else if (cue.type === 'cutscene.end') {
            this.tvAppEl.classList.remove('in-cutscene');
            this.inTravelMontage = false;
            this.musicOverrideMood = null;
            if (this.lastState) this.updateMusicMood(this.lastState);
          } else if (cue.type === 'music.mood' && cue.value) {
            this.musicOverrideMood = cue.value as MusicMood;
            this.soundscape.setMood(this.musicOverrideMood);
            this.updateMusicButton();
          } else if (cue.type === 'actor.attack' && cue.value && this.battleActionBanner) {
            this.battleActionBanner.textContent = cue.value;
            this.battleActionBanner.classList.remove('hidden', 'enemy', 'heal');
            if (cue.color === '#ef4444') this.battleActionBanner.classList.add('enemy');
            else if (cue.color === '#4ade80') this.battleActionBanner.classList.add('heal');
            // Re-trigger snappy pop animation
            void this.battleActionBanner.offsetWidth;
            if (this.battleBannerTimer) window.clearTimeout(this.battleBannerTimer);
            this.battleBannerTimer = window.setTimeout(() => {
              this.battleActionBanner?.classList.add('hidden');
            }, 2300);
          } else if (cue.type === 'travel.start') {
            this.inTravelMontage = true;
            this.soundscape.setMood(this.musicOverrideMood || 'travel');
            this.updateMusicButton();
          } else if (cue.type === 'travel.end') {
            this.inTravelMontage = false;
            if (this.lastState) this.updateMusicMood(this.lastState);
          }
        }
        this.stage.executeCues(msg.cues);
      }
    };
    this.ws.onclose = () => {
      setTimeout(() => this.connect(), 1500);
    };
  }

  private async handleLlmSelectionChange(value: string): Promise<void> {
    if (!value) return;
    if (value.startsWith('local:')) {
      const modelId = value.slice('local:'.length);
      this.llmProgressWrap?.classList.add('hidden');
      this.send({ type: 'host.set_llm_model', provider: 'local', modelId });
      return;
    }
    if (value.startsWith('webllm:')) {
      const modelId = value.slice('webllm:'.length);
      if (!(navigator as any).gpu) {
        if (this.llmStatusEl) {
          this.llmStatusEl.textContent = '⚠️ WebGPU not available in this browser — use Chrome/Edge!';
          this.llmStatusEl.style.color = '#f87171';
        }
        return;
      }
      if (this.webgpuEngine && this.webgpuLoadedModel === modelId) {
        this.send({ type: 'host.set_llm_model', provider: 'webllm', modelId });
        return;
      }
      this.webgpuLoading = true;
      this.llmProgressWrap?.classList.remove('hidden');
      if (this.llmProgressBar) this.llmProgressBar.style.width = '5%';
      if (this.llmStatusEl) {
        this.llmStatusEl.textContent = `⏳ Loading WebGPU engine (${modelId})...`;
        this.llmStatusEl.style.color = '#38bdf8';
      }
      try {
        if (!this.webllmModule) {
          const webllmUrl = '/js/webllm.js';
          this.webllmModule = await import(/* @vite-ignore */ webllmUrl);
        }
        const { CreateMLCEngine } = this.webllmModule;
        this.webgpuEngine = await CreateMLCEngine(modelId, {
          initProgressCallback: (report: { progress?: number; text?: string }) => {
            const pct = Math.max(5, Math.min(100, Math.round((report.progress || 0) * 100)));
            if (this.llmProgressBar) this.llmProgressBar.style.width = `${pct}%`;
            if (this.llmStatusEl) {
              this.llmStatusEl.textContent = report.text || `⏳ Downloading model... ${pct}%`;
            }
          }
        });
        this.webgpuLoadedModel = modelId;
        this.llmProgressWrap?.classList.add('hidden');
        if (this.llmStatusEl) {
          this.llmStatusEl.textContent = `🌐 WebGPU Loaded & Ready!`;
          this.llmStatusEl.style.color = '#4ade80';
        }
        this.send({ type: 'host.set_llm_model', provider: 'webllm', modelId });
      } catch (err: any) {
        this.llmProgressWrap?.classList.add('hidden');
        if (this.llmStatusEl) {
          this.llmStatusEl.textContent = `⚠️ WebGPU load failed: ${err?.message || 'Try a smaller model'}`;
          this.llmStatusEl.style.color = '#f87171';
        }
      } finally {
        this.webgpuLoading = false;
      }
    }
  }

  private handleWebLlmRequest(
    reqId: string,
    systemPrompt: string,
    userPrompt: string,
    maxTokens: number
  ): void {
    // Serialize WebGPU calls so MLCEngine never rejects overlapping requests!
    this.webgpuQueue = this.webgpuQueue.then(async () => {
      if (!this.webgpuEngine) {
        this.send({ type: 'tv.llm_response', reqId, content: null, error: 'WebGPU engine not loaded' });
        return;
      }
      try {
        // Gemma rejects role:'system'; Qwen3/3.5 uses /no_think + enable_thinking:false to skip <think> blocks!
        const isGemma = /gemma/i.test(this.webgpuLoadedModel);
        const isQwen3 = /qwen3/i.test(this.webgpuLoadedModel);
        const finalUserPrompt = isQwen3 ? `${userPrompt}\n/no_think` : userPrompt;
        const messages = isGemma
          ? [{ role: 'user', content: `${systemPrompt}\n\n${finalUserPrompt}` }]
          : [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: finalUserPrompt }
            ];
        const reply = await this.webgpuEngine.chat.completions.create({
          messages,
          max_tokens: maxTokens,
          temperature: 0.75,
          ...(isQwen3 ? { extra_body: { enable_thinking: false } } : {})
        });
        const content = reply?.choices?.[0]?.message?.content || null;
        if (content) {
          this.webgpuCallCount++;
          if (this.aiBadge) {
            this.aiBadge.textContent = `🌐 WebGPU (${this.webgpuCallCount} AI)`;
          }
        }
        this.send({ type: 'tv.llm_response', reqId, content });
      } catch (err: any) {
        console.warn('[PartyCast WebGPU LLM error]', err);
        this.send({ type: 'tv.llm_response', reqId, content: null, error: String(err?.message || err) });
      }
    });
  }

  private send(msg: ClientMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  // Rebuild the "Promos & Skits" dropdowns from the server's data-driven skit list.
  // Only touches the DOM when the skit roster actually changes.
  private populateSkitMenus(skits: SkitSummary[]): void {
    const ids = skits.map((s) => s.id).join(',');
    if (ids === this.lastSkitIds) return;
    this.lastSkitIds = ids;
    for (const elId of ['tv-promo-select', 'lobby-promo-select']) {
      const sel = document.getElementById(elId) as HTMLSelectElement | null;
      if (!sel) continue;
      // Keep the first default option ("📺 Promos & Skits ▾") and drop the rest.
      while (sel.options.length > 1) sel.remove(1);
      for (const skit of skits) {
        const opt = document.createElement('option');
        opt.value = skit.id;
        opt.textContent = skit.menuLabel;
        sel.appendChild(opt);
      }
    }
  }

  private renderState(state: GameState): void {
    this.lastState = state;
    this.stage.syncState(state);
    this.updateMusicMood(state);
    this.populateSkitMenus(state.availableSkits || []);

    this.sceneTitle.textContent = state.scene.title;
    this.sceneSubtitle.textContent = state.scene.subtitle;

    this.aiBadge.textContent = state.aiOnline ? `🟢 ${state.aiModelName}` : '⚡ Smart DM Active';
    this.aiBadge.classList.toggle('online', state.aiOnline);

    if (state.botBrainMode) {
      this.currentBotBrain = state.botBrainMode;
      if (this.botBrainBtn) {
        const isQwen = state.botBrainMode === 'qwen';
        this.botBrainBtn.textContent = isQwen ? '🧠 Bot: Qwen AI' : '⚡ Bot: Tactical';
        this.botBrainBtn.classList.toggle('tv-btn-purple', isQwen);
      }
    }

    this.qrImg.src = state.qrDataUrl;
    this.joinUrlEl.textContent = state.joinUrl;

    // Campaign Cartridge Shelf & Metadata
    if (state.activeCampaign) {
      this.campaignBadgeEl.textContent = state.activeCampaign.badge;
      this.campaignTitleEl.textContent = state.activeCampaign.title;
      this.campaignDescEl.textContent = state.activeCampaign.description;

      // Auto-select the cartridge's recommended narrator voice when switching campaigns!
      if (state.activeCampaignId !== this.lastCampaignId) {
        this.lastCampaignId = state.activeCampaignId;
        if (this.voicePreset !== 'off' && state.activeCampaign.recommendedVoice) {
          this.voicePreset = state.activeCampaign.recommendedVoice;
          if (this.voiceSelect) this.voiceSelect.value = this.voicePreset;
        }
      }
    }

    if (state.availableCampaigns?.length) {
      const prevScroll = this.campaignShelfEl.scrollLeft;
      this.campaignShelfEl.innerHTML = state.availableCampaigns
        .map((c) => {
          const canDelete = !/^0[1-4]-/.test(c.filename || '');
          return `
          <div class="cartridge-pill ${c.id === state.activeCampaignId ? 'active' : ''}" data-cid="${c.id}" role="button" tabindex="0">
            ${canDelete ? `<button type="button" class="cart-del-btn" data-del-cid="${c.id}" title="Delete Custom Adventure">✕</button>` : ''}
            <div class="cart-badge">${c.badge}</div>
            <div class="cart-title">${c.title}</div>
            <div class="cart-meta">${c.actCount} Acts • ${c.recommendedVoice === 'british' ? '🏰 British Lore' : '🎙️ Deep Sage'}</div>
          </div>
        `;
        })
        .join('');
      this.campaignShelfEl.scrollLeft = prevScroll;

      this.campaignShelfEl.querySelectorAll('.cartridge-pill').forEach((btn) => {
        btn.addEventListener('click', () => {
          const cid = (btn as HTMLElement).dataset.cid;
          if (cid && cid !== state.activeCampaignId) {
            this.send({ type: 'host.select_campaign', campaignId: cid });
          }
        });
      });

      this.campaignShelfEl.querySelectorAll('.cart-del-btn').forEach((delBtn) => {
        delBtn.addEventListener('click', async (e) => {
          e.stopPropagation();
          const cid = (delBtn as HTMLElement).dataset.delCid;
          if (!cid) return;
          if (!window.confirm('Delete this custom adventure cartridge?')) return;
          await fetch(`/api/campaigns/${encodeURIComponent(cid)}`, { method: 'DELETE' });
        });
      });
    }

    // Adventure Length Pills highlight
    document.querySelectorAll('.length-pill').forEach((btn) => {
      const len = (btn as HTMLElement).dataset.len;
      btn.classList.toggle('active', len === state.adventureLength);
    });

    // Saved Adventures (Resume Slots)
    if (state.savedSessions?.length) {
      this.lobbySavesWrap.classList.remove('hidden');
      this.lobbySavesList.innerHTML = state.savedSessions
        .map((s) => {
          const when = new Date(s.updatedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
          return `
            <div class="save-row">
              <div class="save-info">
                <div class="save-name">${s.isAutosave ? '⚡ ' : '💾 '}${s.name}</div>
                <div class="save-meta">Act ${s.sceneIndex + 1}/${s.totalScenes} • ${s.adventureLength.toUpperCase()} • ${s.heroNames.join(', ') || 'Party'} • ${when}</div>
              </div>
              <div class="save-actions">
                <button type="button" class="tv-btn tv-btn-gold btn-resume-save" data-sid="${s.id}">▶ Resume</button>
                <button type="button" class="shelf-tool-btn btn-del-save" data-sid="${s.id}" title="Delete Save">🗑️</button>
              </div>
            </div>
          `;
        })
        .join('');

      this.lobbySavesList.querySelectorAll('.btn-resume-save').forEach((b) => {
        b.addEventListener('click', () => {
          const sid = (b as HTMLElement).dataset.sid;
          if (sid) {
            this.forceShowQr = false;
            this.send({ type: 'host.resume_session', sessionId: sid });
          }
        });
      });
      this.lobbySavesList.querySelectorAll('.btn-del-save').forEach((b) => {
        b.addEventListener('click', () => {
          const sid = (b as HTMLElement).dataset.sid;
          if (sid) this.send({ type: 'host.delete_session', sessionId: sid });
        });
      });
    } else {
      this.lobbySavesWrap.classList.add('hidden');
    }

    // Top-Left Active Turn Spotlight Card (crystal-clear indicator of whose turn it is!)
    if (this.activeTurnCard) {
      if (state.phase === 'combat' && state.turnOrder.length > 0 && !this.tvAppEl.classList.contains('in-cutscene')) {
        const curr = state.turnOrder[state.activeTurnIndex];
        const turnKey = curr ? `${state.roundNumber}:${state.activeTurnIndex}:${curr.id}` : '';
        if (curr?.kind === 'player') {
          const p = state.players.find((pl) => pl.id === curr.id);
          if (p) {
            const spec = HERO_CLASSES[p.classId];
            this.activeTurnCard.classList.remove('hidden', 'enemy-turn');
            this.activeTurnCard.style.borderColor = spec.accentColor;
            if (this.atcAvatar) {
              this.atcAvatar.style.borderColor = spec.accentColor;
            }
            this.turnPortrait?.setActive(true);
            void this.turnPortrait?.showSubject({
              key: `hero:${p.classId}`,
              modelUrl: spec.modelUrl,
              weaponUrl: spec.weaponUrl,
              shieldUrl: spec.shieldUrl,
              accentColor: spec.accentColor
            });
            if (this.atcKicker) this.atcKicker.textContent = `⚡ HERO TURN • ROUND ${state.roundNumber}`;
            if (this.atcName) this.atcName.textContent = `${spec.icon} ${p.name}`;
            if (this.atcSub) this.atcSub.textContent = `${spec.name} • Lv.${p.level || 1} • ❤️ ${p.hp}/${p.maxHp}`;
            if (this.atcHpFill) this.atcHpFill.style.width = `${Math.max(0, Math.min(100, (p.hp / Math.max(1, p.maxHp)) * 100))}%`;
            if (this.atcMpWrap) this.atcMpWrap.style.display = 'block';
            if (this.atcMpFill) this.atcMpFill.style.width = `${Math.max(0, Math.min(100, (p.mana / Math.max(1, p.maxMana)) * 100))}%`;
            if (this.atcPrompt) {
              this.atcPrompt.textContent = p.isBot || p.autoPlay
                ? '🤖 AI Companion acting...'
                : '📱 Choose your move on your phone!';
            }
            if (turnKey !== this.lastActiveTurnKey) {
              this.lastActiveTurnKey = turnKey;
              this.activeTurnCard.style.animation = 'none';
              void this.activeTurnCard.offsetWidth;
              this.activeTurnCard.style.animation = '';
            }
          }
        } else if (curr?.kind === 'enemy') {
          const e = state.enemies.find((en) => en.id === curr.id);
          if (e) {
            this.activeTurnCard.classList.remove('hidden');
            this.activeTurnCard.classList.add('enemy-turn');
            this.activeTurnCard.style.borderColor = '';
            if (this.atcAvatar) {
              this.atcAvatar.style.borderColor = '';
            }
            this.turnPortrait?.setActive(true);
            void this.turnPortrait?.showSubject({
              key: `enemy:${e.modelUrl}`,
              modelUrl: e.modelUrl,
              weaponUrl: e.weaponUrl,
              shieldUrl: e.shieldUrl,
              accentColor: e.isBoss ? '#c084fc' : '#ef4444'
            });
            if (this.atcKicker) this.atcKicker.textContent = e.isBoss ? `👑 BOSS TURN • ROUND ${state.roundNumber}` : `👹 ENEMY TURN • ROUND ${state.roundNumber}`;
            if (this.atcName) this.atcName.textContent = `${e.isBoss ? '👑 ' : '👹 '}${e.name}`;
            if (this.atcSub) this.atcSub.textContent = `AC ${e.ac} • ❤️ ${e.hp}/${e.maxHp}`;
            if (this.atcHpFill) this.atcHpFill.style.width = `${Math.max(0, Math.min(100, (e.hp / Math.max(1, e.maxHp)) * 100))}%`;
            if (this.atcMpWrap) this.atcMpWrap.style.display = 'none';
            if (this.atcPrompt) this.atcPrompt.textContent = '⚔️ Incoming monster attack!';
            if (turnKey !== this.lastActiveTurnKey) {
              this.lastActiveTurnKey = turnKey;
              this.activeTurnCard.style.animation = 'none';
              void this.activeTurnCard.offsetWidth;
              this.activeTurnCard.style.animation = '';
            }
          }
        }
      } else {
        this.activeTurnCard.classList.add('hidden');
        this.turnPortrait?.setActive(false);
        this.lastActiveTurnKey = '';
      }
    }

    // Update Spectator / Movie Mode HUD button
    const specBtn = document.getElementById('btn-tv-spectator');
    if (specBtn) {
      if (state.spectatorMode) {
        specBtn.textContent = '🍿 MOVIE · ⏹ Stop';
        specBtn.style.background = 'linear-gradient(135deg, #0284c7, #4f46e5)';
        specBtn.style.borderColor = '#fde047';
        specBtn.style.color = '#ffffff';
      } else {
        specBtn.textContent = '🍿 Movie Mode';
        specBtn.style.background = '';
        specBtn.style.borderColor = '#38bdf8';
        specBtn.style.color = '#bae6fd';
      }
    }

    // Sync Start Screen AI DM Brain dropdown with live Local Router models & active provider
    if (this.llmLocalGroup && state.availableLocalModels?.length) {
      const key = state.availableLocalModels.join('|');
      if (key !== this.lastLocalModelsKey) {
        this.lastLocalModelsKey = key;
        this.llmLocalGroup.innerHTML = state.availableLocalModels
          .map((id) => `<option value="local:${id}">⚡ ${id}</option>`)
          .join('');
      }
    }
    if (this.llmSelect && !this.webgpuLoading) {
      const desired = `${state.llmProvider || 'local'}:${state.activeLlmModelId || 'qwen4-35b-a3b'}`;
      if (Array.from(this.llmSelect.options).some((o) => o.value === desired)) {
        this.llmSelect.value = desired;
      }
      if (this.llmStatusEl) {
        if (state.llmProvider === 'webllm') {
          this.llmStatusEl.textContent = this.webgpuEngine && this.webgpuLoadedModel === state.activeLlmModelId
            ? `🌐 WebGPU Ready (${state.aiModelName})`
            : `🌐 WebGPU Selected — ready to load`;
          this.llmStatusEl.style.color = '#38bdf8';
        } else {
          this.llmStatusEl.textContent = state.aiOnline
            ? `⚡ Local Server Online (${state.activeLlmModelId})`
            : `⚠️ Local Server (:8081) Offline — try a WebGPU model!`;
          this.llmStatusEl.style.color = state.aiOnline ? '#4ade80' : '#fbbf24';
        }
      }
    }

    // Hall of Legends & Persistent Hero Roster Modal contents
    this.chronicleHeroes.innerHTML = state.savedHeroes?.length
      ? state.savedHeroes
          .map((h) => {
            const spec = HERO_CLASSES[h.classId];
            const titles = h.titles?.length ? `🏅 ${h.titles.join(' • ')}` : 'New Adventurer';
            return `
              <div class="chronicle-item">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                  <h4>${spec.icon} ${h.name} <span style="color:#38bdf8;">Lv.${h.level}</span></h4>
                  <span style="font-size:0.74rem; color:#fbbf24;">🪙 ${h.gold}g • +${h.bonusDamage} DMG</span>
                </div>
                <div class="chronicle-meta">${spec.name} • ❤️ ${h.maxHp} HP • 🛡️ AC ${h.ac} • 💀 ${h.careerStats?.kills || 0} Kills • 🏆 ${h.careerStats?.adventuresCompleted || 0} Quests</div>
                <p style="color:#c4b5fd;">${titles}</p>
              </div>
            `;
          })
          .join('')
      : `<div class="roster-empty">No saved heroes yet — join on a phone to start your Tavern Ledger!</div>`;

    this.chronicleEntries.innerHTML = state.chronicle?.length
      ? state.chronicle
          .map((c) => {
            const when = new Date(c.completedAt).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
            return `
              <div class="chronicle-item">
                <h4>🏆 ${c.campaignTitle}</h4>
                <div class="chronicle-meta">${when} • ${c.adventureLength.toUpperCase()} • ${c.heroNames.join(', ')}</div>
                <p style="font-style:italic; color:#fde68a; margin-bottom:6px;">"${c.epilogue}"</p>
                <div style="font-size:0.72rem; color:#94a3b8;">
                  ${c.awards.map((a) => `${a.icon} <strong>${a.winnerName}</strong> (${a.title})`).join(' • ')}
                </div>
              </div>
            `;
          })
          .join('')
      : `<div class="roster-empty">Complete an adventure to record your family's first legend!</div>`;

    // Lobby / Victory Overlays
    const showLobby = state.phase === 'lobby' || this.forceShowQr;
    this.lobbyOverlay.classList.toggle('hidden', !showLobby);
    const closeQrBtn = document.getElementById('btn-lobby-close-qr');
    if (closeQrBtn) closeQrBtn.classList.toggle('hidden', state.phase === 'lobby' || !this.forceShowQr);
    this.victoryOverlay.classList.toggle('hidden', state.phase !== 'victory');
    if (state.phase !== 'victory') {
      this.lastAwardSig = '';
    }
    if (state.phase === 'victory') {
      if (this.victoryTitle) {
        this.victoryTitle.textContent = `${state.activeCampaign?.title?.toUpperCase() || 'QUEST'} — VICTORY!`;
      }
      this.victoryText.textContent = state.dmNarration;
      if (state.victoryEpilogue) {
        this.victoryEpilogue.textContent = `"${state.victoryEpilogue}"`;
        this.victoryEpilogue.classList.remove('hidden');
      } else {
        this.victoryEpilogue.classList.add('hidden');
      }
      const awards = state.victoryAwards || [];
      // Only play the staged awards-ceremony reveal once per victory (state
      // broadcasts re-render this overlay constantly — don't re-trigger it).
      const sig = awards.map((a) => `${a.title}|${a.winnerName}`).join(';');
      const ceremony = sig !== this.lastAwardSig && awards.length > 0;
      this.lastAwardSig = sig;
      this.victoryAwards.innerHTML = awards.length
        ? `
          <div class="awards-head ${ceremony ? 'reveal' : ''}">🏆 Awards Ceremony 🏆</div>
          ${awards
            .map(
              (a, i) => `
              <div class="award-tile ${ceremony ? 'reveal' : ''}" ${ceremony ? `style="animation-delay:${(0.4 + i * 0.55).toFixed(2)}s"` : ''}>
                <div class="award-ico">${a.icon}</div>
                <div>
                  <div class="award-title">${a.title}</div>
                  <div class="award-winner">${a.winnerName}</div>
                  <div class="award-detail">${a.detail}</div>
                </div>
              </div>
            `
            )
            .join('')}
        `
        : '';
    }

    this.renderEventPanel(state);
    this.renderPartySheets(state);

    // Roster
    this.countEl.textContent = `${state.players.length} Hero${state.players.length === 1 ? '' : 'es'} Joined`;
    if (state.players.length === 0) {
      this.rosterEl.innerHTML = `<div class="roster-empty">Waiting for family to scan the QR code...</div>`;
    } else {
      this.rosterEl.innerHTML = state.players
        .map((p) => {
          const spec = HERO_CLASSES[p.classId];
          return `
            <div class="roster-card" style="border-color:${spec.accentColor}66;">
              <div class="roster-icon">${spec.icon}</div>
              <div>
                <div class="roster-name">${p.name} <span style="color:#fbbf24; font-size:0.75rem;">Lv.${p.level || 1}</span> ${p.isBot ? '🤖' : ''}</div>
                <div class="roster-cls">${spec.name} • ${p.hp} HP • 🪙 ${p.gold}g</div>
              </div>
            </div>
          `;
        })
        .join('');
    }

    // Initiative bar
    if (state.phase === 'combat' && state.turnOrder.length) {
      this.initBar.style.display = 'flex';
      this.initBar.innerHTML = state.turnOrder
        .map((entry, idx) => {
          const active = idx === state.activeTurnIndex;
          return `<div class="init-chip ${entry.kind} ${active ? 'active' : ''}">${active ? '▶ ' : ''}${entry.name}</div>`;
        })
        .join('');
    } else {
      this.initBar.style.display = 'none';
    }

    // DM Narration
    this.dmSpeaker.textContent = state.dmSpeaker;
    this.dmNarration.textContent = state.dmNarration;
    this.dmThinking.classList.toggle('hidden', !state.dmThinking);

    // Speak new narration lines aloud with the deep neural Dungeon Master voice!
    const latestEntry = state.narrationLog[0];
    if (latestEntry && latestEntry.id !== this.lastSpokenId) {
      const isInitialLoad = this.lastSpokenId === '';
      this.lastSpokenId = latestEntry.id;
      if (!isInitialLoad && latestEntry.kind !== 'player') {
        if (this.voicePreset === 'off') {
          this.send({ type: 'tv.audio_state', busy: false, narrationId: latestEntry.id });
        } else {
          this.enqueueNarration(latestEntry.id, latestEntry.text, latestEntry.speaker);
        }
      }
    }

    // Dice roll callout
    if (state.lastRoll && state.lastRoll.timestamp !== this.lastRollTimestamp) {
      this.lastRollTimestamp = state.lastRoll.timestamp;
      const r = state.lastRoll;
      if (!r.healed && r.d20 >= 1 && r.d20 <= 20) {
        this.stage.rollD20(r.d20, { isCrit: r.isCrit, isFumble: r.isFumble, success: r.success });
      }

      // DM Reaction Popup: the wizened wizard cackles at natural 1-2s and praises natural 19-20s!
      if (!r.healed && (r.d20 <= 2 || r.d20 >= 19) && !this.tvAppEl.classList.contains('in-cutscene')) {
        const isHeroRoll = state.players.some((p) => p.id === r.actorId);
        if (isHeroRoll) {
          const kind = r.d20 >= 19 ? 'praise' : 'mock';
          const line = this.dmReaction?.show(kind, r.actorName) || '';
          if (line) {
            // Speak the quip through the shared DM voice queue (ducking music automatically)
            this.enqueueNarration(`dmreact_${r.timestamp}`, line, 'Dungeon Master');
          }
        }
      }
      this.rollDieNum.textContent = r.healed ? `+${r.healed}` : String(r.d20);
      const isCheck = r.label.toLowerCase().includes('check') || r.label.toLowerCase().includes('improvise');
      this.rollHeadline.textContent = r.healed
        ? `${r.actorName} casts ${r.label}!`
        : r.isCrit
          ? isCheck
            ? 'NATURAL 20! FLAWLESS SUCCESS!'
            : 'NATURAL 20! CRITICAL HIT!'
          : r.isFumble
            ? 'NATURAL 1! FUMBLE!'
            : r.success
              ? `${r.label} ${isCheck ? 'PASSES' : 'HITS'}! (${r.total} vs ${r.dc ?? 12})`
              : `${r.label} ${isCheck ? 'FAILS' : 'MISSES'} (${r.total} vs ${r.dc ?? 12})`;
      this.rollDetail.textContent = r.healed
        ? `${r.targetName} restored +${r.healed} HP`
        : r.damage
          ? `${r.actorName} deals ${r.damage} damage to ${r.targetName}!`
          : `${r.actorName} rolled d20(${r.d20}) + ${r.modifier}`;

      this.rollCallout.classList.remove('hidden');
      if (this.rollHideTimer) window.clearTimeout(this.rollHideTimer);
      this.rollHideTimer = window.setTimeout(() => {
        this.rollCallout.classList.add('hidden');
      }, 4200);
    }
  }

  private renderPartySheets(state: GameState): void {
    const totalGold = state.players.reduce((s, p) => s + p.gold, 0);
    const totalPots = state.players.reduce((s, p) => s + p.potions, 0);
    this.partyModalSub.textContent = state.players.length
      ? `${state.players.length} Hero${state.players.length === 1 ? '' : 'es'} Active • Party Treasury: 🪙 ${totalGold}g • 🧪 ${totalPots} Potions • Act ${state.sceneIndex + 1}/${state.totalScenes || 3}`
      : 'No heroes have joined yet — scan the QR code or add Test Bots from the Lobby!';

    if (!state.players.length) {
      this.partySheetsGrid.innerHTML = `<div class="roster-empty">No active party members yet! Scan the QR code on phones to join.</div>`;
      return;
    }

    const upgradeLabels: Record<string, string> = {
      shop_oil: '⚔️ Runed Oil (+3 DMG)',
      shop_charm: '🛡️ Mithril Charm (+2 AC / +8 HP)',
      shop_elixir: '🔮 Starlight Elixir (+6 MP)'
    };

    this.partySheetsGrid.innerHTML = state.players
      .map((p) => {
        const spec = HERO_CLASSES[p.classId];
        const hpPct = Math.max(0, Math.min(100, (p.hp / Math.max(1, p.maxHp)) * 100));
        const mpPct = Math.max(0, Math.min(100, (p.mana / Math.max(1, p.maxMana)) * 100));
        const xp = p.xp || 0;
        const xpNext = p.xpToNext || 100;
        const xpPct = Math.max(0, Math.min(100, (xp / Math.max(1, xpNext)) * 100));
        const effAc = p.ac + (p.shielded ? 4 : 0);
        const stats = spec.stats;
        const fmtMod = (v: number) => {
          const m = Math.floor((v - 10) / 2);
          return m >= 0 ? `+${m}` : `${m}`;
        };
        const upgrades = (p.purchasedUpgrades || []).map((id) => upgradeLabels[id] || id);
        const cs = p.careerStats || { kills: 0, damageDealt: 0, healingDone: 0, crits: 0, fumbles: 0, riddlesSolved: 0, adventuresCompleted: 0 };

        return `
          <div class="hero-sheet-card ${p.hp <= 0 ? 'downed' : ''}" style="border-color:${p.hp <= 0 ? '#ef4444' : `${spec.accentColor}88`};">
            <div class="hs-head">
              <div class="hs-id">
                <span class="hs-icon">${spec.icon}</span>
                <div>
                  <div class="hs-name">${p.name} ${p.isBot ? '🤖' : ''}${p.hp <= 0 ? ' 💀' : ''}</div>
                  <div class="hs-sub">${spec.name} • ${spec.tagline}</div>
                </div>
              </div>
              <span class="hs-lv">⭐ Lv.${p.level || 1}</span>
            </div>

            ${p.titles?.length ? `<div class="hs-titles">🏅 ${p.titles.join(' • ')}</div>` : ''}

            <div class="hs-bars">
              <div class="hs-bar-row">
                <div class="hs-bar-lbl"><span>❤️ HP</span><span>${p.hp} / ${p.maxHp}</span></div>
                <div class="hs-track"><div class="hs-fill hp" style="width:${hpPct}%"></div></div>
              </div>
              <div class="hs-bar-row">
                <div class="hs-bar-lbl"><span>💧 MANA</span><span>${p.mana} / ${p.maxMana}</span></div>
                <div class="hs-track"><div class="hs-fill mp" style="width:${mpPct}%"></div></div>
              </div>
              <div class="hs-bar-row">
                <div class="hs-bar-lbl"><span>⭐ XP</span><span>${xp} / ${xpNext}</span></div>
                <div class="hs-track"><div class="hs-fill xp" style="width:${xpPct}%"></div></div>
              </div>
            </div>

            <div class="hs-quick-pills">
              <span class="hs-pill">🛡️ AC ${effAc}${p.shielded ? ' (+4)' : ''}</span>
              <span class="hs-pill gold">🪙 ${p.gold}g</span>
              <span class="hs-pill">🧪 ${p.potions}</span>
              ${(p.attackBonus || 0) > 0 ? `<span class="hs-pill boost">🎯 +${p.attackBonus} Hit</span>` : ''}
              ${(p.bonusDamage || 0) > 0 ? `<span class="hs-pill boost">⚔️ +${p.bonusDamage} DMG</span>` : ''}
            </div>

            <div>
              <div class="hs-sec-title">Ability Scores</div>
              <div class="hs-stats-grid">
                ${(['STR', 'DEX', 'INT', 'WIS', 'CHA'] as const)
                  .map(
                    (k) => `
                    <div class="hs-stat-box">
                      <div class="hs-stat-k">${k}</div>
                      <div class="hs-stat-v">${stats[k]}</div>
                      <div class="hs-stat-m">${fmtMod(stats[k])}</div>
                    </div>
                  `
                  )
                  .join('')}
              </div>
            </div>

            ${
              upgrades.length
                ? `<div>
                     <div class="hs-sec-title">Gear & Upgrades</div>
                     <div class="hs-quick-pills">${upgrades.map((u) => `<span class="hs-pill boost">${u}</span>`).join('')}</div>
                   </div>`
                : ''
            }

            <div>
              <div class="hs-sec-title">Prepared Abilities</div>
              <div class="hs-abilities">
                ${spec.abilities
                  .map(
                    (a) => `
                    <div class="hs-ab">
                      <span class="hs-ab-name">${a.icon} ${a.name}</span>
                      <span class="hs-ab-meta">${a.damageDice}${p.bonusDamage > 0 && a.kind !== 'heal' && a.kind !== 'buff' ? `+${p.bonusDamage}` : ''} • ${a.manaCost ? `💧${a.manaCost}` : 'FREE'}</span>
                    </div>
                  `
                  )
                  .join('')}
              </div>
            </div>

            <div class="hs-footer">
              <span>💀 ${cs.kills} Kills</span>
              <span>⚔️ ${cs.damageDealt} DMG</span>
              <span>💚 ${cs.healingDone} Heal</span>
              <span>🎯 ${cs.crits} Crits</span>
            </div>
          </div>
        `;
      })
      .join('');
  }

  private renderEventPanel(state: GameState): void {
    if (state.phase !== 'explore') {
      this.eventPanel.classList.add('hidden');
      this.lastEventPanelKey = '';
      return;
    }

    if (state.pendingSkillCheck) {
      const sc = state.pendingSkillCheck;
      const key = `sc:${sc.id}`;
      if (this.lastEventPanelKey === key) return;
      this.lastEventPanelKey = key;
      this.eventPanel.className = 'tv-event-panel';
      this.eventPanel.innerHTML = `
        <div class="tv-event-head">
          <span class="tv-event-badge">🎲 SKILL CHECK — ${sc.stat} vs DC ${sc.dc}</span>
          <button type="button" id="tv-ev-close" class="shelf-tool-btn">✖ Dismiss</button>
        </div>
        <div class="tv-event-title">${sc.playerName}: ${sc.title || 'Challenge'}</div>
        <div class="tv-event-desc">${sc.reason}</div>
        <div class="tv-event-actions">
          <button type="button" id="tv-ev-roll" class="tv-btn tv-btn-gold">🎲 Roll Now for ${sc.playerName}</button>
        </div>
      `;
      document.getElementById('tv-ev-roll')?.addEventListener('click', () => this.send({ type: 'host.resolve_skill_check' }));
      document.getElementById('tv-ev-close')?.addEventListener('click', () => this.send({ type: 'host.close_modal' }));
      return;
    }

    if (state.activeShop) {
      const shop = state.activeShop;
      const key = `shop:${shop.poiId}`;
      if (this.lastEventPanelKey === key) return;
      this.lastEventPanelKey = key;
      this.eventPanel.className = 'tv-event-panel shop';
      this.eventPanel.innerHTML = `
        <div class="tv-event-head">
          <span class="tv-event-badge">🛒 CAMP SHOP OPEN ON ALL PHONES</span>
          <button type="button" id="tv-ev-close" class="tv-btn tv-btn-gold">✅ Close Shop</button>
        </div>
        <div class="tv-event-title">${shop.title}</div>
        <div class="tv-event-desc">${shop.greeting}</div>
        <div class="tv-event-shop-pills">
          ${shop.items.map((it) => `<span class="tv-shop-chip">${it.icon} ${it.name} — 🪙 ${it.cost}g</span>`).join('')}
        </div>
      `;
      document.getElementById('tv-ev-close')?.addEventListener('click', () => this.send({ type: 'host.close_modal' }));
      return;
    }

    if (state.activeDilemma) {
      const d = state.activeDilemma;
      const voteSig = d.options.map((o) => `${o.id}:${o.votes.length}`).join(',');
      const key = `dil:${d.poiId}:${voteSig}`;
      if (this.lastEventPanelKey === key) return;
      this.lastEventPanelKey = key;
      this.eventPanel.className = 'tv-event-panel dilemma';
      this.eventPanel.innerHTML = `
        <div class="tv-event-head">
          <span class="tv-event-badge">⚖️ PARTY CROSSROADS — VOTE ON PHONES OR CLICK BELOW</span>
          <button type="button" id="tv-ev-close" class="shelf-tool-btn">✖ Later</button>
        </div>
        <div class="tv-event-title">${d.title}</div>
        <div class="tv-event-desc">${d.prompt}</div>
        <div class="tv-event-grid">
          ${d.options.map((o) => `
            <button type="button" class="tv-event-choice" data-opt="${o.id}">
              <div class="tv-event-choice-top">
                <span>${o.icon} ${o.label}</span>
                <span style="color:#fbbf24;">${o.votes.length ? `${o.votes.length} ✓` : 'Choose'}</span>
              </div>
              <div class="tv-event-choice-desc">${o.description}</div>
            </button>
          `).join('')}
        </div>
      `;
      this.eventPanel.querySelectorAll('.tv-event-choice').forEach((btn) => {
        btn.addEventListener('click', () => {
          const optId = (btn as HTMLElement).dataset.opt;
          if (optId) this.send({ type: 'host.resolve_dilemma', optionId: optId });
        });
      });
      document.getElementById('tv-ev-close')?.addEventListener('click', () => this.send({ type: 'host.close_modal' }));
      return;
    }

    if (state.activeRiddle) {
      const r = state.activeRiddle;
      const key = `rid:${r.poiId}:${r.attemptsLeft}:${r.lastFeedback || ''}`;
      if (this.lastEventPanelKey === key) return;
      this.lastEventPanelKey = key;
      this.eventPanel.className = 'tv-event-panel riddle';
      this.eventPanel.innerHTML = `
        <div class="tv-event-head">
          <span class="tv-event-badge">🗿 ANCIENT RIDDLE — ${r.attemptsLeft} ${r.attemptsLeft === 1 ? 'TRY' : 'TRIES'} LEFT</span>
          <button type="button" id="tv-ev-close" class="shelf-tool-btn">✖ Walk Away</button>
        </div>
        <div class="tv-event-title">${r.speaker}</div>
        <div class="tv-event-riddle-q">"${r.question}"</div>
        ${r.lastFeedback ? `<div class="tv-event-hint">💡 ${r.lastFeedback}</div>` : ''}
        <form id="tv-riddle-form" class="tv-event-form">
          <input id="tv-riddle-input" type="text" maxlength="100" placeholder="Type answer from the room (or answer on any phone)..." autocomplete="off" />
          <button type="submit" class="tv-btn tv-btn-gold">🗿 Speak Answer</button>
        </form>
      `;
      const form = document.getElementById('tv-riddle-form') as HTMLFormElement | null;
      const inp = document.getElementById('tv-riddle-input') as HTMLInputElement | null;
      form?.addEventListener('submit', (e) => {
        e.preventDefault();
        const ans = inp?.value.trim();
        if (!ans) return;
        if (inp) inp.value = '';
        this.send({ type: 'host.riddle_answer', answer: ans });
      });
      document.getElementById('tv-ev-close')?.addEventListener('click', () => this.send({ type: 'host.close_modal' }));
      return;
    }

    this.eventPanel.classList.add('hidden');
    this.lastEventPanelKey = '';
  }

  private updateMusicMood(state: GameState): void {
    if (this.musicOverrideMood) {
      this.soundscape.setMood(this.musicOverrideMood);
      this.updateMusicButton();
      return;
    }
    let mood: MusicMood = 'tavern';
    if (this.inTravelMontage) {
      mood = 'travel';
    } else if (state.phase === 'victory') {
      mood = 'victory';
    } else if (state.phase === 'combat') {
      mood = state.enemies.some((e) => e.alive && e.isBoss) ? 'boss' : 'combat';
    } else if (state.scene.biome === 'forest' || state.scene.biome === 'autumn' || state.scene.biome === 'candy') {
      mood = 'forest';
    } else if (state.scene.biome === 'crypt' || state.scene.biome === 'courtyard' || state.scene.biome === 'mine' || state.scene.biome === 'treasure') {
      mood = 'crypt';
    } else {
      mood = 'tavern';
    }
    this.soundscape.setMood(mood);
    this.updateMusicButton();
  }

  private updateMusicButton(): void {
    if (!this.musicBtn) return;
    const on = this.soundscape.isEnabled();
    this.musicBtn.textContent = on ? '🎵 Music: ON' : '🔇 Music: OFF';
    this.musicBtn.title = on
      ? `Background Music ON — ${this.soundscape.getMoodLabel()} (Press M to mute)`
      : 'Background Music OFF (Press M to enable)';
    this.musicBtn.classList.toggle('tv-btn-purple', on);
  }

  private stopVoice(clearQueue = false): void {
    if (clearQueue) {
      this.voiceQueue = [];
    }
    if (this.ttsAbort) {
      this.ttsAbort.abort();
      this.ttsAbort = null;
    }
    if (this.activeAudio) {
      this.activeAudio.pause();
      this.activeAudio = null;
    }
    if (window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    const wasBusy = this.isSpeaking;
    this.isSpeaking = false;
    this.soundscape.setDucking(false);
    this.dmAvatar?.classList.remove('speaking');
    if (wasBusy) {
      this.send({ type: 'tv.audio_state', busy: false });
    }
  }

  private enqueueNarration(id: string, text: string, speaker: string): void {
    if (this.voicePreset === 'off' || !text.trim()) {
      this.send({ type: 'tv.audio_state', busy: false, narrationId: id });
      return;
    }
    if (this.voiceQueue.length >= 2) {
      this.voiceQueue.shift();
    }
    this.voiceQueue.push({ id, text, speaker });
    if (!this.isSpeaking) {
      this.processVoiceQueue();
    }
  }

  private splitIntoVoiceChunks(text: string): string[] {
    const clean = text.trim();
    if (!clean) return [];
    const raw = clean.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
    if (raw.length <= 1) return [clean];
    // Merge very short fragments (< 24 chars) with the next chunk so pacing stays natural
    const chunks: string[] = [];
    for (const part of raw) {
      if (chunks.length > 0 && chunks[chunks.length - 1].length < 24) {
        chunks[chunks.length - 1] += ' ' + part;
      } else {
        chunks.push(part);
      }
    }
    return chunks;
  }

  private async fetchTtsBlob(text: string, speaker: string, signal: AbortSignal): Promise<Blob> {
    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        text,
        speaker,
        preset: this.voicePreset
      })
    });
    if (!res.ok) throw new Error(`TTS HTTP ${res.status}`);
    return res.blob();
  }

  private async processVoiceQueue(): Promise<void> {
    if (this.isSpeaking || this.voiceQueue.length === 0 || this.voicePreset === 'off') return;
    const next = this.voiceQueue.shift()!;
    this.isSpeaking = true;
    this.soundscape.setDucking(true);
    this.send({ type: 'tv.audio_state', busy: true, narrationId: next.id });

    const abort = new AbortController();
    this.ttsAbort = abort;

    try {
      const chunks = this.splitIntoVoiceChunks(next.text);
      let nextBlobPromise: Promise<Blob> | null = this.fetchTtsBlob(chunks[0], next.speaker, abort.signal);

      for (let i = 0; i < chunks.length; i++) {
        if (abort.signal.aborted) break;
        const blob = await nextBlobPromise!;
        if (abort.signal.aborted) break;

        // Prefetch the next sentence WHILE this sentence is playing!
        nextBlobPromise = i + 1 < chunks.length
          ? this.fetchTtsBlob(chunks[i + 1], next.speaker, abort.signal)
          : null;

        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audio.volume = 1.0;
        this.activeAudio = audio;
        this.dmAvatar?.classList.add('speaking');

        await new Promise<void>((resolve) => {
          audio.onended = () => {
            URL.revokeObjectURL(url);
            if (this.activeAudio === audio) this.activeAudio = null;
            resolve();
          };
          audio.onerror = () => {
            URL.revokeObjectURL(url);
            if (this.activeAudio === audio) this.activeAudio = null;
            resolve();
          };
          audio.play().catch(() => {
            URL.revokeObjectURL(url);
            if (this.activeAudio === audio) this.activeAudio = null;
            resolve();
          });
        });
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError' && window.speechSynthesis) {
        await new Promise<void>((resolve) => {
          const utter = new SpeechSynthesisUtterance(next.text);
          utter.pitch = 0.72;
          utter.rate = 0.92;
          this.dmAvatar?.classList.add('speaking');
          utter.onend = () => resolve();
          utter.onerror = () => resolve();
          window.speechSynthesis.speak(utter);
        });
      }
    } finally {
      this.isSpeaking = false;
      this.dmAvatar?.classList.remove('speaking');
      if (this.voiceQueue.length > 0 && this.voicePreset !== 'off') {
        this.processVoiceQueue();
      } else {
        this.soundscape.setDucking(false);
        this.send({ type: 'tv.audio_state', busy: false, narrationId: next.id });
      }
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new TVApp();
});
