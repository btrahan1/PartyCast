const LOCAL_QWEN_HEALTH = 'http://127.0.0.1:8081/health';
const LOCAL_QWEN_MODELS = 'http://127.0.0.1:8081/v1/models';
const LOCAL_QWEN_CHAT = 'http://127.0.0.1:8081/v1/chat/completions';

export class AIDungeonMaster {
  public online = false;
  public provider: 'local' | 'webllm' = 'local';
  public activeModelId = 'qwen3.8-27b-q4';
  public modelName = 'Local: qwen3.8-27b-q4';
  public availableLocalModels: string[] = [];
  public webllmInvoker: ((systemPrompt: string, userPrompt: string, maxTokens: number) => Promise<string | null>) | null = null;

  constructor() {
    this.checkHealth();
    setInterval(() => this.checkHealth(), 10000);
  }

  public setModel(provider: 'local' | 'webllm', modelId: string): void {
    this.provider = provider;
    this.activeModelId = modelId;
    if (provider === 'webllm') {
      const short = modelId.replace(/-Instruct|-it|-q4f16_1|-q4f32_1|-MLC/gi, '');
      this.modelName = `WebGPU: ${short}`;
      this.online = true;
    } else {
      this.modelName = `Local: ${modelId}`;
      void this.checkHealth();
    }
  }

  public async checkHealth(): Promise<boolean> {
    try {
      const res = await fetch(LOCAL_QWEN_HEALTH, { signal: AbortSignal.timeout(1500) });
      const localOk = res.ok;
      if (localOk) {
        try {
          const mRes = await fetch(LOCAL_QWEN_MODELS, { signal: AbortSignal.timeout(1500) });
          if (mRes.ok) {
            const mData: any = await mRes.json();
            const ids: string[] = (mData?.data || []).map((m: any) => String(m.id || '')).filter(Boolean);
            if (ids.length > 0) this.availableLocalModels = ids;
          }
        } catch {
          // ignore models list hiccup
        }
      }
      this.online = this.provider === 'webllm' ? true : localOk;
      return this.online;
    } catch {
      this.online = this.provider === 'webllm';
      return this.online;
    }
  }

  private cleanLlmOutput(raw: string): string | null {
    let clean = raw
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/<think>[\s\S]*$/gi, '')
      .trim();
    clean = clean.replace(/^["']|["']$/g, '').trim();
    return clean || null;
  }

  private async queryQwen(systemPrompt: string, userPrompt: string, maxTokens = 60): Promise<string | null> {
    if (this.provider === 'webllm' && this.webllmInvoker) {
      try {
        const text = await this.webllmInvoker(systemPrompt, userPrompt, maxTokens);
        if (!text) return null;
        return this.cleanLlmOutput(text);
      } catch {
        return null;
      }
    }

    if (!this.online) return null;
    try {
      const res = await fetch(LOCAL_QWEN_CHAT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(18000),
        body: JSON.stringify({
          model: this.activeModelId || 'qwen3.8-27b-q4',
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
          ],
          // Disable hidden <think> monologue so Qwen outputs vivid narration immediately!
          chat_template_kwargs: { enable_thinking: false },
          temperature: 0.75,
          max_tokens: maxTokens
        })
      });
      if (!res.ok) return null;
      const data: any = await res.json();
      const text: string = data?.choices?.[0]?.message?.content || '';
      return this.cleanLlmOutput(text);
    } catch {
      return null;
    }
  }

  public async narrateCombat(params: {
    actorName: string;
    abilityName: string;
    targetName: string;
    hit: boolean;
    isCrit: boolean;
    isFumble: boolean;
    damage: number;
    healed: number;
    killed: boolean;
    sceneTitle: string;
  }): Promise<string> {
    const fallback = this.fallbackCombatNarration(params);
    if (!this.online) return fallback;

    const system = `You are a charismatic, witty, warm Dungeons & Dragons Dungeon Master running a fun Christmas family game night on a living room TV.
Write EXACTLY 1 punchy, dramatic sentence (max 28 words) narrating the action. No markdown, no quotes, no meta commentary.`;

    const prompt = params.healed > 0
      ? `In ${params.sceneTitle}, ${params.actorName} uses ${params.abilityName} on ${params.targetName}, restoring ${params.healed} HP.`
      : `In ${params.sceneTitle}, ${params.actorName} uses ${params.abilityName} on ${params.targetName}. Result: ${
          params.isCrit ? 'NATURAL 20 CRITICAL HIT' : params.isFumble ? 'NATURAL 1 HILARIOUS FUMBLE' : params.hit ? 'HIT' : 'MISS'
        }, damage=${params.damage}, targetDefeated=${params.killed}.`;

    const ai = await this.queryQwen(system, prompt, 55);
    return ai || fallback;
  }

  public async narrateCustomAction(params: {
    playerName: string;
    className: string;
    actionText: string;
    sceneTitle: string;
    rollTotal: number;
    dc: number;
    success: boolean;
  }): Promise<{ narration: string; bonusGold: number; bonusHeal: number }> {
    const fallback = params.success
      ? `${params.playerName} pulls off "${params.actionText}" with heroic flair (Rolled ${params.rollTotal} vs DC ${params.dc})! The party cheers as fortune smiles upon you.`
      : `${params.playerName} attempts "${params.actionText}" (Rolled ${params.rollTotal} vs DC ${params.dc}), stumbling dramatically to the amusement of the entire room!`;

    if (!this.online) {
      return { narration: fallback, bonusGold: params.success ? 15 : 0, bonusHeal: 0 };
    }

    const system = `You are a witty, hilarious D&D Dungeon Master hosting a family game night.
Narrate the outcome of the player's creative action in 1-2 short, vivid sentences (max 38 words). Be playful, reward clever ideas when they succeed, and make failures funny but fair. Plain text only.`;

    const prompt = `Scene: ${params.sceneTitle}. Player: ${params.playerName} (${params.className}). Action: "${params.actionText}". Dice roll: ${params.rollTotal} against DC ${params.dc} -> ${params.success ? 'SUCCESS' : 'FAILURE'}.`;

    const ai = await this.queryQwen(system, prompt, 85);
    return {
      narration: ai || fallback,
      bonusGold: params.success ? 15 : 0,
      bonusHeal: 0
    };
  }

  public async judgeRiddle(params: {
    speaker: string;
    question: string;
    acceptedAnswers: string[];
    playerName: string;
    guess: string;
  }): Promise<{ correct: boolean; reply: string }> {
    const cleanGuess = params.guess.toLowerCase().trim();
    const keywordMatch = params.acceptedAnswers.some((ans) => {
      const k = ans.toLowerCase().trim();
      return k.length > 0 && (cleanGuess === k || cleanGuess.includes(k) || k.includes(cleanGuess));
    });

    if (!this.online) {
      return keywordMatch
        ? {
            correct: true,
            reply: `"Well spoken, ${params.playerName}!" rumbles ${params.speaker}. "Your wit rings true—claim my ancient blessing!"`
          }
        : {
            correct: false,
            reply: `"Not quite, ${params.playerName}..." murmurs ${params.speaker}. "Think carefully and try again!"`
          };
    }

    const system = `You are ${params.speaker}, an ancient mystical talking stone statue in a fun D&D family game night.
Judge whether the player's riddle answer is right (be fair and generous with synonyms, plural forms, or clearly equivalent phrasing).
Respond ONLY with valid JSON on one line: {"correct": true/false, "reply": "1 vivid dramatic in-character sentence (max 24 words)"}`;

    const prompt = `Riddle: "${params.question}"
Canonical answers: ${params.acceptedAnswers.join(', ')}
Player ${params.playerName} answered: "${params.guess}"`;

    const raw = await this.queryQwen(system, prompt, 80);
    if (raw) {
      try {
        const match = raw.match(/\{[\s\S]*\}/);
        if (match) {
          const parsed = JSON.parse(match[0]);
          if (typeof parsed.correct === 'boolean' && typeof parsed.reply === 'string') {
            return {
              correct: parsed.correct || keywordMatch,
              reply: parsed.reply.trim()
            };
          }
        }
      } catch {
        // fallback below
      }
    }

    return keywordMatch
      ? {
          correct: true,
          reply: `"Wisdom shines in you, ${params.playerName}!" booms ${params.speaker}. "The ancient blessing is yours!"`
        }
      : {
          correct: false,
          reply: `"The stones remain unmoved, ${params.playerName}..." echoes ${params.speaker}. "Look closer at the riddle!"`
        };
  }

  public async generateRecap(params: {
    campaignTitle: string;
    sceneTitle: string;
    heroNames: string[];
    recentHighlights: string[];
  }): Promise<string> {
    const heroes = params.heroNames.length ? params.heroNames.join(', ') : 'our brave heroes';
    const fallback = `Previously on PartyCast... ${heroes} braved the perils of ${params.campaignTitle} and now stand ready in ${params.sceneTitle}!`;
    if (!this.online) return fallback;

    const system = `You are a theatrical Dungeon Master narrator opening a returning TV episode ("Previously on PartyCast...").
Write EXACTLY 2 punchy, dramatic sentences (max 42 words total) summarizing what the heroes did so far and setting up their return. Start with "Previously on PartyCast..." Plain text only.`;

    const prompt = `Campaign: ${params.campaignTitle}
Current Location: ${params.sceneTitle}
Heroes: ${heroes}
Recent Events:
${params.recentHighlights.slice(0, 6).map((h) => `- ${h}`).join('\n')}`;

    const ai = await this.queryQwen(system, prompt, 95);
    return ai || fallback;
  }

  public async generateVictoryEpilogue(params: {
    campaignTitle: string;
    heroNames: string[];
    awardLines: string[];
  }): Promise<string> {
    const heroes = params.heroNames.length ? params.heroNames.join(', ') : 'the heroes';
    const fallback = `Bards across the realm shall sing of ${heroes}, whose triumph in ${params.campaignTitle} will be remembered for generations!`;
    if (!this.online) return fallback;

    const system = `You are a warm, celebratory bard and Dungeon Master closing out a family Dungeons & Dragons triumph.
Write EXACTLY 2 joyful, memorable sentences (max 45 words total) praising the heroes by name and weaving in one of their standout feats. Plain text only.`;

    const prompt = `Campaign Conquered: ${params.campaignTitle}
Heroes: ${heroes}
Standout Feats: ${params.awardLines.join('; ')}`;

    const ai = await this.queryQwen(system, prompt, 100);
    return ai || fallback;
  }

  private fallbackCombatNarration(p: {
    actorName: string;
    abilityName: string;
    targetName: string;
    hit: boolean;
    isCrit: boolean;
    isFumble: boolean;
    damage: number;
    healed: number;
    killed: boolean;
  }): string {
    if (p.healed > 0) {
      return `${p.actorName} channels ${p.abilityName}, bathing ${p.targetName} in warm golden light for +${p.healed} HP!`;
    }
    if (p.isCrit) {
      return p.killed
        ? `NATURAL 20! ${p.actorName}'s ${p.abilityName} obliterates ${p.targetName} for a colossal ${p.damage} damage!`
        : `CRITICAL 20! ${p.actorName} lands a thunderous ${p.abilityName} on ${p.targetName} for ${p.damage} damage!`;
    }
    if (p.isFumble) {
      return `NATURAL 1! ${p.actorName} swings ${p.abilityName} wildly, nearly tossing their weapon into the punch bowl!`;
    }
    if (!p.hit) {
      return `${p.actorName}'s ${p.abilityName} glances harmlessly off ${p.targetName}'s guard!`;
    }
    if (p.killed) {
      return `${p.actorName} finishes off ${p.targetName} with a decisive ${p.abilityName} for ${p.damage} damage!`;
    }
    return `${p.actorName} strikes ${p.targetName} with ${p.abilityName} for ${p.damage} damage!`;
  }
}
