import { CLASS_LIST, HERO_CLASSES } from '../shared/classes';
import type { ClientMessage, GameState, HeroClassId, PlayerState, ServerMessage } from '../shared/types';
import { HeroPreviewStage } from './hero-preview';

class PhonePartyApp {
  private ws!: WebSocket;
  private previewStage: HeroPreviewStage | null = null;
  private playerId: string;
  private selectedClass: HeroClassId = 'knight';
  private selectedAbilityId: string = '';
  private selectedTargetId: string = '';
  private latestState: GameState | null = null;
  private wasMyTurn = false;
  private isSimulator: boolean;
  private autoBot = false;
  private autoBotFiredKey = '';
  private lastRiddleRenderKey = '';
  private queuedAction: {
    abilityId: string;
    abilityName: string;
    targetId?: string;
    targetName?: string;
  } | null = null;
  private queueNotice = '';
  private lastQueuedFireKey = '';

  // DOM
  private viewJoin = document.getElementById('view-join')!;
  private viewSheet = document.getElementById('view-sheet')!;
  private returningWrap = document.getElementById('returning-heroes-wrap')!;
  private returningList = document.getElementById('returning-heroes-list')!;
  private nameInput = document.getElementById('input-hero-name') as HTMLInputElement;
  private classGrid = document.getElementById('class-grid')!;
  private previewNameEl = document.getElementById('preview-cls-name')!;
  private previewTaglineEl = document.getElementById('preview-cls-tagline')!;
  private sheetIcon = document.getElementById('sheet-icon')!;
  private sheetName = document.getElementById('sheet-name')!;
  private sheetClass = document.getElementById('sheet-class')!;
  private sheetGold = document.getElementById('sheet-gold')!;
  private sheetPotions = document.getElementById('sheet-potions')!;
  private sheetHpText = document.getElementById('sheet-hp-text')!;
  private sheetHpFill = document.getElementById('sheet-hp-fill')!;
  private sheetManaText = document.getElementById('sheet-mana-text')!;
  private sheetManaFill = document.getElementById('sheet-mana-fill')!;
  private sheetLevelBadge = document.getElementById('sheet-level-badge')!;
  private sheetTitles = document.getElementById('sheet-titles')!;
  private sheetXpText = document.getElementById('sheet-xp-text')!;
  private sheetXpFill = document.getElementById('sheet-xp-fill')!;
  private whisperBanner = document.getElementById('whisper-banner')!;
  private whisperText = document.getElementById('whisper-text')!;
  private sheetBody = document.getElementById('sheet-body')!;
  private customForm = document.getElementById('custom-action-form') as HTMLFormElement;
  private customInput = document.getElementById('input-custom-action') as HTMLInputElement;

  constructor() {
    const params = new URLSearchParams(window.location.search);
    const simSlot = params.get('sim');
    this.isSimulator = !!simSlot;

    if (simSlot) {
      this.playerId = `sim_phone_${simSlot}`;
      const simNames = ['Dad (Gareth)', 'Mom (Lyra)', 'Jake (Vex)', 'Emma (Clara)', 'Sam (Bjorn)'];
      const simClasses: HeroClassId[] = ['knight', 'mage', 'rogue', 'paladin', 'barbarian'];
      const idx = Math.max(0, (parseInt(simSlot, 10) || 1) - 1);
      this.nameInput.value = simNames[idx % simNames.length];
      this.selectedClass = simClasses[idx % simClasses.length];
    } else {
      let stored = sessionStorage.getItem('partycast_pid') || localStorage.getItem('partycast_pid');
      if (!stored) {
        stored = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        sessionStorage.setItem('partycast_pid', stored);
        localStorage.setItem('partycast_pid', stored);
      }
      this.playerId = stored;
      const savedName = localStorage.getItem('partycast_name');
      if (savedName) this.nameInput.value = savedName;
    }

    // Listen for Dev Simulator postMessage commands (Quick Join / AutoBot)
    window.addEventListener('message', (ev) => {
      if (ev.data?.type === 'sim.auto_join') {
        this.joinParty();
      } else if (ev.data?.type === 'sim.set_autobot') {
        this.autoBot = !!ev.data.enabled;
        this.maybeRunAutoBot();
      }
    });

    const previewCanvas = document.getElementById('hero-preview-canvas');
    if (previewCanvas) {
      this.previewStage = new HeroPreviewStage(previewCanvas);
    }

    this.renderClassCards();
    this.updateClassPreview();
    this.bindEvents();
    this.connect();
  }

  private updateClassPreview(): void {
    const spec = HERO_CLASSES[this.selectedClass];
    if (!spec) return;
    if (this.previewNameEl) this.previewNameEl.textContent = `${spec.icon} ${spec.name}`;
    if (this.previewTaglineEl) this.previewTaglineEl.textContent = spec.tagline;
    this.previewStage?.showClass(spec);
  }

  private renderClassCards(): void {
    this.classGrid.innerHTML = CLASS_LIST.map((cls) => `
      <button type="button" class="class-card ${cls.id === this.selectedClass ? 'selected' : ''}" data-cls="${cls.id}">
        <div class="cls-top">
          <span class="cls-icon">${cls.icon}</span>
          <span class="cls-name">${cls.name}</span>
        </div>
        <div class="cls-stats">❤️ ${cls.baseHp} HP • 💧 ${cls.baseMana} MP • 🛡️ AC ${cls.ac}</div>
      </button>
    `).join('');

    this.classGrid.querySelectorAll('.class-card').forEach((card) => {
      card.addEventListener('click', () => {
        this.selectedClass = (card as HTMLElement).dataset.cls as HeroClassId;
        this.renderClassCards();
        this.updateClassPreview();
      });
    });
  }

  private bindEvents(): void {
    document.getElementById('btn-join-party')?.addEventListener('click', () => {
      this.joinParty();
    });

    document.getElementById('btn-drink-potion')?.addEventListener('click', () => {
      this.send({ type: 'player.use_potion', playerId: this.playerId });
    });

    document.getElementById('btn-toggle-autoplay')?.addEventListener('click', () => {
      const me = this.latestState?.players.find((p) => p.id === this.playerId);
      const nextEnabled = !me?.autoPlay;
      if (nextEnabled) {
        this.queuedAction = null;
        this.queueNotice = '';
      }
      this.send({ type: 'player.set_autoplay', playerId: this.playerId, enabled: nextEnabled });
    });

    document.getElementById('btn-leave-party')?.addEventListener('click', () => {
      this.queuedAction = null;
      this.queueNotice = '';
      this.send({ type: 'player.leave', playerId: this.playerId });
    });

    this.customForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = this.customInput.value.trim();
      if (!text) return;
      this.customInput.value = '';
      this.send({ type: 'player.custom_action', playerId: this.playerId, text });
    });
  }

  private joinParty(): void {
    const name = this.nameInput.value.trim() || HERO_CLASSES[this.selectedClass].name;
    if (!this.isSimulator) {
      localStorage.setItem('partycast_name', name);
    }
    this.send({
      type: 'player.join',
      playerId: this.playerId,
      name,
      classId: this.selectedClass
    });
  }

  private connect(): void {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    this.ws = new WebSocket(`${proto}//${location.host}/ws`);
    this.ws.onopen = () => {
      this.send({ type: 'register', role: 'player', playerId: this.playerId });
    };
    this.ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data) as ServerMessage;
      if (msg.type === 'state') {
        this.latestState = msg.state;
        this.renderState(msg.state);
      }
    };
    this.ws.onclose = () => {
      setTimeout(() => this.connect(), 1500);
    };
  }

  private send(msg: ClientMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  private renderState(state: GameState): void {
    const me = state.players.find((p) => p.id === this.playerId);

    if (!me) {
      this.viewJoin.classList.remove('hidden');
      this.viewSheet.classList.add('hidden');
      this.previewStage?.setActive(true);
      this.renderReturningHeroes(state);
      return;
    }

    this.viewJoin.classList.add('hidden');
    this.viewSheet.classList.remove('hidden');
    this.previewStage?.setActive(false);

    const spec = HERO_CLASSES[me.classId];
    this.sheetIcon.textContent = spec.icon;
    this.sheetName.textContent = me.name;
    const dmgTag = me.bonusDamage > 0 ? ` • +${me.bonusDamage} DMG` : '';
    const hitTag = me.attackBonus > 0 ? ` • +${me.attackBonus} HIT` : '';
    this.sheetClass.textContent = `${spec.name} • AC ${me.ac + (me.shielded ? 4 : 0)}${hitTag}${dmgTag}`;
    this.sheetGold.textContent = String(me.gold);
    this.sheetPotions.textContent = String(me.potions);

    this.sheetHpText.textContent = `${me.hp}/${me.maxHp}`;
    this.sheetHpFill.style.width = `${Math.max(0, Math.min(100, (me.hp / me.maxHp) * 100))}%`;
    this.sheetManaText.textContent = `${me.mana}/${me.maxMana}`;
    this.sheetManaFill.style.width = `${Math.max(0, Math.min(100, (me.mana / me.maxMana) * 100))}%`;

    const xp = me.xp || 0;
    const xpNext = me.xpToNext || 100;
    this.sheetLevelBadge.textContent = `⭐ Lv.${me.level || 1}`;
    this.sheetTitles.textContent = me.titles?.length ? `🏅 ${me.titles[me.titles.length - 1]}` : '';
    this.sheetXpText.textContent = `${xp} / ${xpNext} XP`;
    this.sheetXpFill.style.width = `${Math.max(0, Math.min(100, (xp / xpNext) * 100))}%`;

    if (me.secretWhisper) {
      this.whisperBanner.classList.remove('hidden');
      this.whisperText.textContent = me.secretWhisper;
    } else {
      this.whisperBanner.classList.add('hidden');
    }

    // Sync per-character Auto-Play header button
    const autoBtn = document.getElementById('btn-toggle-autoplay') as HTMLButtonElement | null;
    if (autoBtn) {
      if (me.autoPlay) {
        autoBtn.textContent = '🤖 AUTO';
        autoBtn.style.background = 'linear-gradient(135deg, #0284c7, #4f46e5)';
        autoBtn.style.borderColor = '#fde047';
        autoBtn.style.color = '#ffffff';
      } else {
        autoBtn.textContent = '🤖 Auto';
        autoBtn.style.background = '';
        autoBtn.style.borderColor = '';
        autoBtn.style.color = '';
      }
    }

    if (state.phase !== 'combat') {
      this.queuedAction = null;
      this.queueNotice = '';
      this.lastQueuedFireKey = '';
    }

    // Ensure valid selected ability
    if (!spec.abilities.some((a) => a.id === this.selectedAbilityId)) {
      this.selectedAbilityId = spec.abilities[0].id;
    }

    if (state.phase === 'lobby') {
      this.wasMyTurn = false;
      this.sheetBody.innerHTML = `
        <div class="status-banner">
          <h2>🔥 You're at the Table!</h2>
          <p>Look up at the TV screen—your ${spec.name} is standing by the hearth! Waiting for the host to start the adventure.</p>
        </div>
        <div class="section-title">Your Prepared Abilities</div>
        ${spec.abilities.map((a) => `
          <div class="ability-card">
            <div>
              <div class="ab-name">${a.icon} ${a.name}</div>
              <div class="ab-desc">${a.description}</div>
            </div>
            <div class="ab-cost">${a.manaCost ? `💧 ${a.manaCost}` : 'FREE'}</div>
          </div>
        `).join('')}
      `;
      return;
    }

    if (state.phase === 'victory') {
      this.wasMyTurn = false;
      this.sheetBody.innerHTML = `
        <div class="status-banner my-turn">
          <h2>🏆 ${state.activeCampaign?.title?.toUpperCase() || 'QUEST COMPLETE'}!</h2>
          <p>Congratulations ${me.name} (Lv.${me.level || 1})! Your levels, 🪙 ${me.gold} Gold, and gear are saved for the next adventure!</p>
        </div>
        ${state.victoryAwards?.length ? `
          <div class="section-title">Party MVP Awards</div>
          ${state.victoryAwards.map((a) => `
            <div class="ability-card">
              <div>
                <div class="ab-name">${a.icon} ${a.title} — ${a.winnerName}</div>
                <div class="ab-desc">${a.detail}</div>
              </div>
            </div>
          `).join('')}
        ` : ''}
      `;
      return;
    }

    if (state.phase === 'explore') {
      this.wasMyTurn = false;
      this.renderExplore(state, me);
      this.maybeRunAutoBot();
      return;
    }

    if (state.phase === 'combat') {
      this.renderCombat(state, me);
      this.maybeRunAutoBot();
    }
  }

  private renderReturningHeroes(state: GameState): void {
    // Combine any heroes currently in a resumed session + saved Tavern Ledger heroes!
    const items: Array<{ heroId: string; name: string; classId: HeroClassId; level: number; gold: number; tag: string }> = [];
    const seen = new Set<string>();

    for (const p of state.players) {
      if (p.isBot) continue;
      const key = p.heroId || p.id;
      seen.add(key);
      items.push({
        heroId: key,
        name: p.name,
        classId: p.classId,
        level: p.level || 1,
        gold: p.gold,
        tag: 'In Party • Tap to Reclaim'
      });
    }

    for (const h of state.savedHeroes || []) {
      if (seen.has(h.heroId)) continue;
      seen.add(h.heroId);
      items.push({
        heroId: h.heroId,
        name: h.name,
        classId: h.classId,
        level: h.level || 1,
        gold: h.gold,
        tag: h.titles?.[0] ? `🏅 ${h.titles[0]}` : 'Saved Hero'
      });
    }

    if (!items.length) {
      this.returningWrap.classList.add('hidden');
      return;
    }

    this.returningWrap.classList.remove('hidden');
    this.returningList.innerHTML = items
      .map((item) => {
        const spec = HERO_CLASSES[item.classId];
        return `
          <button type="button" class="returning-card" data-hid="${item.heroId}">
            <div style="display:flex; align-items:center; gap:9px;">
              <span style="font-size:1.4rem;">${spec.icon}</span>
              <div>
                <div style="font-weight:900; font-size:0.88rem;">${item.name} <span style="color:#fbbf24;">Lv.${item.level}</span></div>
                <div style="font-size:0.7rem; color:#cbd5e1;">${spec.name} • 🪙 ${item.gold}g • ${item.tag}</div>
              </div>
            </div>
            <span class="poi-vote-pill">Claim</span>
          </button>
        `;
      })
      .join('');

    this.returningList.querySelectorAll('.returning-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hid = (btn as HTMLElement).dataset.hid;
        if (hid) this.send({ type: 'player.claim_hero', playerId: this.playerId, heroId: hid });
      });
    });
  }

  private renderExplore(state: GameState, me: PlayerState): void {
    // 1. Active Skill Check spotlight!
    if (state.pendingSkillCheck) {
      this.lastRiddleRenderKey = '';
      const sc = state.pendingSkillCheck;
      const spec = HERO_CLASSES[me.classId];
      const mod = Math.floor((spec.stats[sc.stat] - 10) / 2);
      const isMe = sc.playerId === me.id;
      if (isMe) {
        if (navigator.vibrate) navigator.vibrate([120, 50, 120]);
        this.sheetBody.innerHTML = `
          <div class="status-banner my-turn">
            <h2>🎲 YOUR MOMENT, ${me.name.toUpperCase()}!</h2>
            <p>${sc.reason}</p>
          </div>
          <div class="status-banner">
            <div style="font-size:0.78rem; color:#38bdf8; font-weight:900;">REQUIRED CHECK</div>
            <div style="font-size:1.35rem; font-weight:900; color:#fde68a; margin:6px 0;">
              ${sc.stat} (${mod >= 0 ? `+${mod}` : mod}) vs DC ${sc.dc}
            </div>
            <p>Tap below to roll the d20 on the big screen!</p>
          </div>
          <button type="button" id="btn-skill-roll" class="btn-big-gold">
            🎲 ROLL d20 — ${sc.stat} CHECK!
          </button>
        `;
        document.getElementById('btn-skill-roll')?.addEventListener('click', () => {
          this.send({ type: 'player.skill_roll', playerId: this.playerId });
        });
      } else {
        this.sheetBody.innerHTML = `
          <div class="status-banner">
            <h2>🎲 Watch the TV!</h2>
            <p><strong>${sc.playerName}</strong> is attempting a <strong>${sc.stat} Check (DC ${sc.dc})</strong>!</p>
            <p style="margin-top:6px;">${sc.reason}</p>
          </div>
        `;
      }
      return;
    }

    // 2. Spendable Gold Shop!
    if (state.activeShop) {
      this.lastRiddleRenderKey = '';
      const shop = state.activeShop;
      this.sheetBody.innerHTML = `
        <div class="status-banner" style="border-color:#22c55e;">
          <h2 style="color:#86efac;">🛒 ${shop.title}</h2>
          <p>${shop.greeting}</p>
          <p style="margin-top:6px; color:#fbbf24; font-weight:900;">Your Pouch: 🪙 ${me.gold} Gold</p>
        </div>
        <div class="section-title">Gear & Upgrades</div>
        ${shop.items.map((item) => {
          const owned = !item.repeatable && me.purchasedUpgrades?.includes(item.id);
          const canAfford = me.gold >= item.cost;
          return `
            <div class="shop-item-card ${owned ? 'owned' : ''}">
              <div>
                <div class="ab-name">${item.icon} ${item.name}</div>
                <div class="ab-desc">${item.description}</div>
              </div>
              <button type="button" class="shop-buy-btn" data-item="${item.id}" ${owned || !canAfford ? 'disabled' : ''}>
                ${owned ? '✓ OWNED' : `🪙 ${item.cost}g`}
              </button>
            </div>
          `;
        }).join('')}
        <button type="button" id="btn-shop-close" class="btn-secondary-phone">✅ Leave Shop & Continue</button>
      `;
      this.sheetBody.querySelectorAll('.shop-buy-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const itemId = (btn as HTMLElement).dataset.item;
          if (itemId) this.send({ type: 'player.shop_buy', playerId: this.playerId, itemId });
        });
      });
      document.getElementById('btn-shop-close')?.addEventListener('click', () => {
        this.send({ type: 'player.shop_close', playerId: this.playerId });
      });
      return;
    }

    // 3. Branching Party Dilemma!
    if (state.activeDilemma) {
      this.lastRiddleRenderKey = '';
      const d = state.activeDilemma;
      this.sheetBody.innerHTML = `
        <div class="status-banner my-turn">
          <h2>⚖️ ${d.title}</h2>
          <p>${d.prompt}</p>
        </div>
        <div class="section-title">Cast Your Vote</div>
        ${d.options.map((opt) => {
          const voted = opt.votes.includes(me.id);
          return `
            <button type="button" class="poi-card ${voted ? 'voted' : ''}" data-opt="${opt.id}">
              <div class="poi-left">
                <span class="poi-ico">${opt.icon}</span>
                <div>
                  <div class="poi-name">${opt.label}</div>
                  <div class="poi-desc">${opt.description}</div>
                </div>
              </div>
              <span class="poi-vote-pill">${opt.votes.length ? `${opt.votes.length} ✓` : 'Vote'}</span>
            </button>
          `;
        }).join('')}
      `;
      this.sheetBody.querySelectorAll('.poi-card').forEach((btn) => {
        btn.addEventListener('click', () => {
          const optId = (btn as HTMLElement).dataset.opt;
          if (optId) this.send({ type: 'player.dilemma_vote', playerId: this.playerId, optionId: optId });
        });
      });
      return;
    }

    // 4. Talking Statue Riddle (preserve user typing across broadcasts!)
    if (state.activeRiddle) {
      const r = state.activeRiddle;
      const rKey = `${r.poiId}:${r.attemptsLeft}:${r.lastFeedback || ''}`;
      if (this.lastRiddleRenderKey === rKey) return;
      this.lastRiddleRenderKey = rKey;
      this.sheetBody.innerHTML = `
        <div class="status-banner" style="border-color:#38bdf8;">
          <h2 style="color:#7dd3fc;">🗿 ${r.speaker}</h2>
          <p>${r.attemptsLeft} ${r.attemptsLeft === 1 ? 'attempt' : 'attempts'} remaining — Qwen AI judges your answer!</p>
        </div>
        <div class="riddle-box">"${r.question}"</div>
        ${r.lastFeedback ? `<div class="whisper-banner" style="margin:0;"><div class="whisper-title">💡 ORACLE'S HINT</div><div>${r.lastFeedback}</div></div>` : ''}
        <form id="phone-riddle-form" class="riddle-form">
          <input id="phone-riddle-input" type="text" maxlength="100" placeholder="Type your answer..." autocomplete="off" />
          <button type="submit" class="btn-big-gold" style="margin-top:0;">🗿 Speak Answer</button>
        </form>
      `;
      const form = document.getElementById('phone-riddle-form') as HTMLFormElement | null;
      const inp = document.getElementById('phone-riddle-input') as HTMLInputElement | null;
      form?.addEventListener('submit', (e) => {
        e.preventDefault();
        const ans = inp?.value.trim();
        if (!ans) return;
        if (inp) inp.value = '';
        this.send({ type: 'player.riddle_answer', playerId: this.playerId, answer: ans });
      });
      return;
    }

    this.lastRiddleRenderKey = '';
    const cardsHtml = state.scene.pois.map((poi) => {
      const voted = poi.votes.includes(me.id);
      return `
        <button type="button" class="poi-card ${voted ? 'voted' : ''} ${poi.resolved ? 'resolved' : ''}" data-poi="${poi.id}">
          <div class="poi-left">
            <span class="poi-ico">${poi.icon}</span>
            <div>
              <div class="poi-name">${poi.label}</div>
              <div class="poi-desc">${poi.description}</div>
            </div>
          </div>
          <span class="poi-vote-pill">${poi.votes.length ? `${poi.votes.length} ✓` : 'Vote'}</span>
        </button>
      `;
    }).join('');

    this.sheetBody.innerHTML = `
      <div class="status-banner">
        <h2>🗺️ ${state.scene.title}</h2>
        <p>Discuss with the room and tap a Point of Interest to explore!</p>
      </div>
      <div class="section-title">Points of Interest (Tap to Vote)</div>
      ${cardsHtml}
    `;

    this.sheetBody.querySelectorAll('.poi-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        const poiId = (btn as HTMLElement).dataset.poi;
        if (poiId) this.send({ type: 'player.vote_poi', playerId: this.playerId, poiId });
      });
    });
  }

  private renderCombat(state: GameState, me: PlayerState): void {
    const current = state.turnOrder[state.activeTurnIndex];
    const isMyTurn = current?.kind === 'player' && current.id === me.id;
    const spec = HERO_CLASSES[me.classId];
    const aliveEnemies = state.enemies.filter((e) => e.alive);

    // If per-character Auto-Play is ON, AI controls combat turns automatically!
    if (me.autoPlay) {
      this.queuedAction = null;
      this.queueNotice = '';
      this.wasMyTurn = isMyTurn;
      this.sheetBody.innerHTML = `
        <div class="status-banner" style="border-color:#38bdf8; background:rgba(14,165,233,0.16);">
          <h2 style="color:#7dd3fc;">🤖 AUTO-PLAY ACTIVE</h2>
          <p>AI is controlling <strong>${me.name}</strong>! Round ${state.roundNumber} — acting: <strong>${current?.name || 'Combatant'}</strong>.</p>
          <button type="button" id="btn-disable-autoplay" class="btn-secondary-phone" style="margin-top:10px;">🎮 Take Back Manual Control</button>
        </div>
        <div class="section-title">Active Enemies</div>
        ${aliveEnemies.map((e) => `
          <div class="ability-card">
            <div>
              <div class="ab-name">${e.isBoss ? '👑 ' : '💀 '}${e.name}</div>
              <div class="ab-desc">AC ${e.ac}</div>
            </div>
            <div class="ab-cost" style="color:#f87171;">❤️ ${e.hp}/${e.maxHp}</div>
          </div>
        `).join('')}
      `;
      document.getElementById('btn-disable-autoplay')?.addEventListener('click', () => {
        this.send({ type: 'player.set_autoplay', playerId: this.playerId, enabled: false });
      });
      return;
    }

    // Live-validate any pre-queued action: if target was defeated before our turn, cancel cleanly!
    if (this.queuedAction) {
      const q = this.queuedAction;
      const qAb = spec.abilities.find((a) => a.id === q.abilityId);
      const targetStillValid =
        !qAb
          ? false
          : me.mana < qAb.manaCost
            ? false
            : qAb.targetType === 'enemy'
              ? aliveEnemies.some((e) => e.id === q.targetId)
              : qAb.targetType === 'ally'
                ? state.players.some((p) => p.id === q.targetId)
                : true;

      if (!targetStillValid) {
        this.queueNotice =
          qAb && me.mana < qAb.manaCost
            ? `⚠️ Not enough Mana for ${q.abilityName} — switched back to manual select!`
            : `⚠️ ${q.targetName || 'Target'} is no longer available — switched back to manual select!`;
        this.queuedAction = null;
      }
    }

    // If it just became my turn AND we have a valid pre-queued action, fire it automatically!
    if (isMyTurn && me.hp > 0 && this.queuedAction) {
      const turnKey = `${state.roundNumber}:${state.activeTurnIndex}:${me.id}`;
      if (this.lastQueuedFireKey !== turnKey) {
        this.lastQueuedFireKey = turnKey;
        const q = this.queuedAction;
        this.queuedAction = null;
        this.queueNotice = '';
        this.wasMyTurn = true;
        this.send({
          type: 'player.combat_action',
          playerId: this.playerId,
          abilityId: q.abilityId,
          targetId: q.targetId
        });
        this.sheetBody.innerHTML = `
          <div class="status-banner my-turn">
            <h2>⚡ FIRING QUEUED ACTION!</h2>
            <p><strong>${q.abilityName}</strong>${q.targetName ? ` → <strong>${q.targetName}</strong>` : ''}</p>
          </div>
        `;
        return;
      }
    }

    if (isMyTurn && !this.wasMyTurn) {
      if (navigator.vibrate) navigator.vibrate([120, 60, 120]);
    }
    this.wasMyTurn = isMyTurn;

    // Downed hero screen while waiting for a heal or potion
    if (!isMyTurn && me.hp <= 0) {
      this.queuedAction = null;
      this.sheetBody.innerHTML = `
        <div class="status-banner" style="border-color:#ef4444; background:rgba(239,68,68,0.16);">
          <h2 style="color:#fca5a5;">💀 YOU ARE DOWNED!</h2>
          <p>Ask an ally for a heal—or tap your 🧪 Potion at the top right to get back in the fight!</p>
        </div>
        <div class="section-title">Active Enemies</div>
        ${aliveEnemies.map((e) => `
          <div class="ability-card">
            <div>
              <div class="ab-name">${e.isBoss ? '👑 ' : '💀 '}${e.name}</div>
              <div class="ab-desc">AC ${e.ac}</div>
            </div>
            <div class="ab-cost" style="color:#f87171;">❤️ ${e.hp}/${e.maxHp}</div>
          </div>
        `).join('')}
      `;
      return;
    }

    // Shared Ability + Target Picker (used both for LIVE TURN and PRE-QUEUE while waiting!)
    const selectedAb = spec.abilities.find((a) => a.id === this.selectedAbilityId) || spec.abilities[0];
    if (me.mana < selectedAb.manaCost) {
      this.selectedAbilityId = spec.abilities[0].id;
    }
    const activeAb = spec.abilities.find((a) => a.id === this.selectedAbilityId) || spec.abilities[0];

    let targetPickerHtml = '';
    let resolvedTargetName = '';

    if (activeAb.targetType === 'enemy') {
      if (!aliveEnemies.some((e) => e.id === this.selectedTargetId)) {
        this.selectedTargetId = aliveEnemies[0]?.id || '';
      }
      resolvedTargetName = aliveEnemies.find((e) => e.id === this.selectedTargetId)?.name || '';
      targetPickerHtml = `
        <div class="section-title">2. Pick Target</div>
        <div class="target-row">
          ${aliveEnemies.map((e) => `
            <button type="button" class="target-pill ${e.id === this.selectedTargetId ? 'selected' : ''}" data-target="${e.id}">
              ${e.isBoss ? '👑 ' : ''}${e.name}<br/><span style="font-size:0.68rem;color:#fca5a5;">${e.hp}/${e.maxHp} HP</span>
            </button>
          `).join('')}
        </div>
      `;
    } else if (activeAb.targetType === 'ally') {
      if (!state.players.some((p) => p.id === this.selectedTargetId)) {
        this.selectedTargetId = state.players.slice().sort((a, b) => a.hp - b.hp)[0]?.id || me.id;
      }
      resolvedTargetName = state.players.find((p) => p.id === this.selectedTargetId)?.name || '';
      targetPickerHtml = `
        <div class="section-title">2. Pick Ally to Heal</div>
        <div class="target-row">
          ${state.players.map((p) => `
            <button type="button" class="target-pill ally ${p.id === this.selectedTargetId ? 'selected' : ''}" data-target="${p.id}">
              ${p.name}<br/><span style="font-size:0.68rem;color:#86efac;">${p.hp}/${p.maxHp} HP</span>
            </button>
          `).join('')}
        </div>
      `;
    }

    const noticeHtml = this.queueNotice
      ? `<div class="status-banner" style="border-color:#fbbf24; background:rgba(251,191,36,0.14); padding:10px 12px;">
           <p style="color:#fde68a; font-weight:700;">${this.queueNotice}</p>
         </div>`
      : '';

    const topBannerHtml = isMyTurn
      ? `<div class="status-banner my-turn">
           <h2>⚡ IT'S YOUR TURN, ${me.name.toUpperCase()}!</h2>
           <p>Pick your attack or spell, then roll the d20!</p>
         </div>`
      : this.queuedAction
        ? `<div class="status-banner" style="border-color:#38bdf8; background:rgba(14,165,233,0.18);">
             <h2 style="color:#7dd3fc;">⚡ ACTION PRE-QUEUED!</h2>
             <p><strong>${this.queuedAction.abilityName}</strong>${this.queuedAction.targetName ? ` → <strong>${this.queuedAction.targetName}</strong>` : ''} will fire automatically on your turn!</p>
             <p style="font-size:0.74rem; color:#94a3b8; margin-top:4px;">Round ${state.roundNumber} • Acting now: <strong>${current?.name || 'Combatant'}</strong></p>
             <button type="button" id="btn-cancel-queue" class="btn-secondary-phone" style="margin-top:8px;">✖ Cancel Queued Action</button>
           </div>`
        : `<div class="status-banner">
             <h2>⚔️ Round ${state.roundNumber} — Plan Your Next Move!</h2>
             <p>Acting now: <strong>${current?.name || 'Combatant'}</strong> — Pre-queue your spell & target below!</p>
           </div>`;

    const actionButtonHtml = isMyTurn
      ? `<button type="button" id="btn-roll-d20" class="btn-big-gold" style="margin-top:6px;">
           🎲 ROLL d20 — ${activeAb.name.toUpperCase()}!
         </button>`
      : `<button type="button" id="btn-queue-action" class="btn-big-gold" style="margin-top:6px; background:linear-gradient(135deg,#0284c7,#4f46e5); color:#fff;">
           ⚡ PRE-QUEUE: ${activeAb.name.toUpperCase()}${resolvedTargetName ? ` → ${resolvedTargetName.toUpperCase()}` : ''}
         </button>`;

    this.sheetBody.innerHTML = `
      ${topBannerHtml}
      ${noticeHtml}
      <div class="section-title">1. Choose Ability</div>
      ${spec.abilities.map((a) => `
        <button type="button" class="ability-card ${a.id === activeAb.id ? 'selected' : ''} ${me.mana < a.manaCost ? 'disabled' : ''}" data-ab="${a.id}">
          <div>
            <div class="ab-name">${a.icon} ${a.name}</div>
            <div class="ab-desc">${a.description}</div>
          </div>
          <div class="ab-cost">${a.manaCost ? `💧 ${a.manaCost} MP` : 'FREE'}</div>
        </button>
      `).join('')}
      ${targetPickerHtml}
      ${actionButtonHtml}
    `;

    this.sheetBody.querySelectorAll('.ability-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedAbilityId = (btn as HTMLElement).dataset.ab || activeAb.id;
        this.queueNotice = '';
        this.renderCombat(state, me);
      });
    });

    this.sheetBody.querySelectorAll('.target-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedTargetId = (btn as HTMLElement).dataset.target || '';
        this.queueNotice = '';
        this.renderCombat(state, me);
      });
    });

    document.getElementById('btn-roll-d20')?.addEventListener('click', () => {
      this.queuedAction = null;
      this.queueNotice = '';
      this.send({
        type: 'player.combat_action',
        playerId: this.playerId,
        abilityId: activeAb.id,
        targetId: this.selectedTargetId || undefined
      });
    });

    document.getElementById('btn-queue-action')?.addEventListener('click', () => {
      this.queueNotice = '';
      this.queuedAction = {
        abilityId: activeAb.id,
        abilityName: `${activeAb.icon} ${activeAb.name}`,
        targetId: activeAb.targetType === 'enemy' || activeAb.targetType === 'ally' ? this.selectedTargetId : undefined,
        targetName: resolvedTargetName || undefined
      };
      this.renderCombat(state, me);
    });

    document.getElementById('btn-cancel-queue')?.addEventListener('click', () => {
      this.queuedAction = null;
      this.queueNotice = '';
      this.renderCombat(state, me);
    });
  }

  private maybeRunAutoBot(): void {
    if (!this.autoBot || !this.latestState) return;
    const state = this.latestState;
    const me = state.players.find((p) => p.id === this.playerId);
    if (!me) return;

    if (state.phase === 'explore' && state.pendingSkillCheck?.playerId === me.id) {
      const scKey = `sc:${state.pendingSkillCheck.id}`;
      if (this.autoBotFiredKey !== scKey) {
        this.autoBotFiredKey = scKey;
        setTimeout(() => {
          if (!this.autoBot) return;
          this.send({ type: 'player.skill_roll', playerId: this.playerId });
        }, 1200);
      }
      return;
    }

    if (state.phase === 'combat') {
      const current = state.turnOrder[state.activeTurnIndex];
      if (current?.kind === 'player' && current.id === me.id) {
        const turnKey = `${state.roundNumber}:${state.activeTurnIndex}:${me.id}`;
        if (this.autoBotFiredKey === turnKey) return;
        this.autoBotFiredKey = turnKey;
        setTimeout(() => {
          if (!this.autoBot) return;
          // Delegate to the server's Smart Tactical AI or Qwen 27B Companion Brain!
          this.send({ type: 'player.bot_turn', playerId: this.playerId });
        }, 900);
      }
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new PhonePartyApp();
});
