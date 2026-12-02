import type { PlayerState } from './types';

// Cumulative XP thresholds per level: Lv1->0, Lv2->100, Lv3->240, Lv4->420, Lv5->650...
export function xpRequiredForNextLevel(level: number): number {
  const lv = Math.max(1, Math.floor(level));
  return 100 + (lv - 1) * 60;
}

export interface LevelUpResult {
  leveledUp: boolean;
  levelsGained: number;
  newLevel: number;
  hpGain: number;
  manaGain: number;
  dmgGain: number;
  hitGain: number;
}

export function applyXpToPlayer(player: PlayerState, xpGain: number): LevelUpResult {
  const gain = Math.max(0, Math.round(xpGain));
  player.xp = (player.xp || 0) + gain;
  player.xpToNext = xpRequiredForNextLevel(player.level || 1);

  let levelsGained = 0;
  let hpGain = 0;
  let manaGain = 0;
  let dmgGain = 0;
  let hitGain = 0;

  while (player.xp >= player.xpToNext && player.level < 20) {
    player.xp -= player.xpToNext;
    player.level += 1;
    levelsGained += 1;

    player.maxHp += 6;
    player.hp = player.maxHp; // Celebratory full restore on level-up!
    player.maxMana += 3;
    player.mana = player.maxMana;
    player.bonusDamage = (player.bonusDamage || 0) + 1;
    player.attackBonus = (player.attackBonus || 0) + 1;

    hpGain += 6;
    manaGain += 3;
    dmgGain += 1;
    hitGain += 1;

    player.xpToNext = xpRequiredForNextLevel(player.level);
  }

  return {
    leveledUp: levelsGained > 0,
    levelsGained,
    newLevel: player.level,
    hpGain,
    manaGain,
    dmgGain,
    hitGain
  };
}
