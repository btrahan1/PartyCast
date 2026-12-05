import { HERO_CLASSES } from '../src/shared/classes';
import type { BotBrainMode, EnemyState, PlayerState } from '../src/shared/types';

const LOCAL_QWEN_CHAT = 'http://127.0.0.1:8081/v1/chat/completions';

export interface BotDecision {
  abilityId: string;
  targetId?: string;
  usePotionFirst?: boolean;
  quip?: string;
  source: 'tactical' | 'qwen';
}

export class BotBrain {
  /**
   * Instant 0ms Smart Tactical AI tailored to each hero class & battlefield state.
   */
  public static chooseTactical(
    player: PlayerState,
    allies: PlayerState[],
    enemies: EnemyState[]
  ): BotDecision {
    const spec = HERO_CLASSES[player.classId];
    const aliveEnemies = enemies.filter((e) => e.alive);
    const usable = spec.abilities.filter((a) => player.mana >= a.manaCost);
    const usePotionFirst = player.hp / player.maxHp < 0.38 && player.potions > 0;

    // 1. Heal a critically wounded ally if this class can heal
    const healAbility = usable.find((a) => a.kind === 'heal');
    if (healAbility) {
      const mostInjured = allies
        .filter((a) => a.hp > 0)
        .slice()
        .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      if (mostInjured && mostInjured.hp / mostInjured.maxHp < 0.62) {
        return {
          abilityId: healAbility.id,
          targetId: mostInjured.id,
          usePotionFirst,
          quip: `Hang in there, ${mostInjured.name}—healing light coming your way!`,
          source: 'tactical'
        };
      }
    }

    // 2. Self-buff if hero is taking heavy fire (< 50% HP) and not already shielded
    const buffAbility = usable.find((a) => a.kind === 'buff');
    if (buffAbility && !player.shielded && player.hp / player.maxHp < 0.5) {
      return {
        abilityId: buffAbility.id,
        targetId: player.id,
        usePotionFirst,
        quip: 'Holding the line—come and get me!',
        source: 'tactical'
      };
    }

    // 3. Multi-target AoE when 2+ enemies are standing
    const aoeAbility = usable.find((a) => a.targetType === 'all_enemies' && a.manaCost > 0);
    if (aoeAbility && aliveEnemies.length >= 2) {
      return {
        abilityId: aoeAbility.id,
        targetId: aliveEnemies[0]?.id,
        usePotionFirst,
        source: 'tactical'
      };
    }

    // 4. Smart single-target selection: finish off low-HP enemies first, else focus Boss / biggest threat
    const finishable = aliveEnemies.find((e) => e.hp <= 14);
    const boss = aliveEnemies.find((e) => e.isBoss);
    const target =
      finishable ||
      (player.classId === 'rogue' || player.classId === 'ranger'
        ? aliveEnemies.slice().sort((a, b) => a.hp - b.hp)[0]
        : boss || aliveEnemies[0]);

    // Pick strongest affordable single-target nuke vs bosses or tough foes, else basic free attack
    const strongSingle = usable.find((a) => a.targetType === 'enemy' && a.manaCost > 0);
    const basicAttack = usable.find((a) => a.targetType === 'enemy' && a.manaCost === 0) || spec.abilities[0];

    const pick = strongSingle && target && target.hp > 14 ? strongSingle : basicAttack;

    return {
      abilityId: pick.id,
      targetId: target?.id,
      usePotionFirst,
      source: 'tactical'
    };
  }

  /**
   * Full Qwen 27B Companion Brain: analyzes the live battlefield, chooses ability + target,
   * and generates a punchy in-character battle quip! Gracefully falls back to Tactical AI if offline.
   */
  public static async chooseAction(
    mode: BotBrainMode,
    qwenOnline: boolean,
    player: PlayerState,
    allies: PlayerState[],
    enemies: EnemyState[],
    sceneTitle: string
  ): Promise<BotDecision> {
    const tacticalFallback = this.chooseTactical(player, allies, enemies);
    if (mode !== 'qwen' || !qwenOnline) {
      return tacticalFallback;
    }

    const spec = HERO_CLASSES[player.classId];
    const usable = spec.abilities.filter((a) => player.mana >= a.manaCost);
    const aliveEnemies = enemies.filter((e) => e.alive);
    if (!aliveEnemies.length) return tacticalFallback;

    const systemPrompt = `You are roleplaying a smart D&D party companion in combat.
Respond with ONLY valid JSON (no markdown, no code fences) matching:
{"abilityId":"<id>","targetId":"<enemy_or_ally_id>","usePotionFirst":false,"quip":"<short 6-12 word in-character battle cry>"}`;

    const abilitySummary = usable
      .map((a) => `${a.id} (${a.name}, kind=${a.kind}, target=${a.targetType}, mana=${a.manaCost}, dmg=${a.damageDice})`)
      .join('; ');
    const allySummary = allies.map((a) => `${a.id}:${a.name}(${a.hp}/${a.maxHp} HP)`).join(', ');
    const enemySummary = aliveEnemies
      .map((e) => `${e.id}:${e.name}(${e.hp}/${e.maxHp} HP${e.isBoss ? ', BOSS' : ''})`)
      .join(', ');

    const userPrompt = `Scene: ${sceneTitle}.
You are ${player.name} (${spec.name}), HP ${player.hp}/${player.maxHp}, Mana ${player.mana}/${player.maxMana}, Potions: ${player.potions}.
Allies: ${allySummary}.
Enemies: ${enemySummary}.
Available Abilities: ${abilitySummary}.
Pick the smartest tactical move (heal wounded allies if needed, use AoE on groups, focus bosses/low HP) and give a fun short battle cry.`;

    try {
      const res = await fetch(LOCAL_QWEN_CHAT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(9000),
        body: JSON.stringify({
          model: 'qwen4-35b-a3b',
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
          ],
          chat_template_kwargs: { enable_thinking: false },
          temperature: 0.6,
          max_tokens: 90
        })
      });

      if (!res.ok) return tacticalFallback;
      const data: any = await res.json();
      let raw: string = data?.choices?.[0]?.message?.content || '';
      if (raw.includes('</think>')) raw = raw.split('</think>')[1].trim();
      const match = raw.match(/\{[\s\S]*\}/);
      if (!match) return tacticalFallback;

      const parsed = JSON.parse(match[0]);
      const validAb = usable.find((a) => a.id === parsed.abilityId);
      if (!validAb) return tacticalFallback;

      let targetId: string | undefined = parsed.targetId;
      if (validAb.targetType === 'enemy' && !aliveEnemies.some((e) => e.id === targetId)) {
        targetId = tacticalFallback.targetId;
      } else if (validAb.targetType === 'ally' && !allies.some((a) => a.id === targetId)) {
        targetId = tacticalFallback.targetId;
      }

      return {
        abilityId: validAb.id,
        targetId,
        usePotionFirst: !!parsed.usePotionFirst && player.potions > 0 && player.hp < player.maxHp * 0.6,
        quip: typeof parsed.quip === 'string' ? parsed.quip.trim().slice(0, 90) : undefined,
        source: 'qwen'
      };
    } catch {
      return tacticalFallback;
    }
  }
}
