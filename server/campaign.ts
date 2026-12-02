import type { EnemyState, SceneConfig } from '../src/shared/types';

export function createCampaignScenes(): SceneConfig[] {
  return [
    {
      id: 'tavern',
      title: 'Act I: The Hearthstone Inn',
      subtitle: 'Snow falls outside while ale flows within—until trouble knocks.',
      biome: 'tavern',
      groundColor: '#475569',
      fogColor: '#1e2b45',
      ambientAudio: '/audio/sfx/amb_dungeon.mp3',
      props: [
        { id: 'inn', modelUrl: '/models/props/inn.glb', x: 0, z: -10.5, rotation: 0, scale: 1.6 },
        { id: 'house_l', modelUrl: '/models/props/house_1.glb', x: -11.5, z: -8, rotation: 0.45, scale: 1.45 },
        { id: 'smith_r', modelUrl: '/models/props/blacksmith.glb', x: 11.5, z: -8, rotation: -0.45, scale: 1.45 },
        { id: 'bonfire', modelUrl: '/models/props/bonfire.glb', x: 0, z: -1.0, scale: 4.8, hasFireLight: true },
        { id: 'market1', modelUrl: '/models/props/market_stand_1.glb', x: -7.5, z: -3.5, rotation: 0.6, scale: 1.4 },
        { id: 'barrel1', modelUrl: '/models/props/barrel.glb', x: -5.5, z: -6.5, scale: 1.3 },
        { id: 'barrel2', modelUrl: '/models/props/barrel.glb', x: 6.5, z: -5.5, scale: 1.3 },
        { id: 'crate1', modelUrl: '/models/props/crate_wooden.glb', x: 7.2, z: -2.0, scale: 1.4 },
        { id: 'cart1', modelUrl: '/models/props/cart.glb', x: -9.5, z: 3.5, rotation: 0.8, scale: 1.3 },
        { id: 'arch_exit', modelUrl: '/models/dungeon/arch_gate.glb', x: 9.8, z: 3.5, rotation: -Math.PI / 2, scale: 1.5 },
        { id: 'banner_r', modelUrl: '/models/dungeon/banner_red.glb', x: -3.5, z: -6.2, scale: 1.5 },
        { id: 'banner_g', modelUrl: '/models/dungeon/banner_green.glb', x: 3.5, z: -6.2, scale: 1.5 },
        { id: 'pine1', modelUrl: '/models/foliage/pine_1.glb', x: -13, z: -1, scale: 1.8 },
        { id: 'pine2', modelUrl: '/models/foliage/pine_2.glb', x: -12, z: 7, scale: 1.6 },
        { id: 'pine3', modelUrl: '/models/foliage/pine_3.glb', x: 13, z: -1.5, scale: 1.9 },
        { id: 'pine4', modelUrl: '/models/foliage/pine_4.glb', x: 12.5, z: 7.5, scale: 1.7 },
        { id: 'pine5', modelUrl: '/models/foliage/pine_2.glb', x: -6.5, z: -13.5, scale: 2.0 },
        { id: 'pine6', modelUrl: '/models/foliage/pine_5.glb', x: 6.5, z: -13.5, scale: 2.1 },
        { id: 'rock1', modelUrl: '/models/foliage/rock_1.glb', x: -10, z: -3, scale: 1.4 },
        { id: 'rock2', modelUrl: '/models/foliage/rock_2.glb', x: 10.5, z: -4, scale: 1.3 }
      ],
      pois: [
        {
          id: 'poi_innkeeper',
          label: 'Talk to Barkeep Barnaby',
          icon: '🍺',
          description: 'The worried tavern keeper waves you over by the hearth.',
          x: -5.5,
          z: -3.5,
          kind: 'npc',
          resolved: false,
          votes: []
        },
        {
          id: 'poi_gift_crate',
          label: 'Inspect the Wrapped Crate',
          icon: '🎁',
          description: 'A glowing holiday supply crate left near the stacked barrels.',
          x: 6.5,
          z: -2.0,
          kind: 'chest',
          resolved: false,
          votes: []
        },
        {
          id: 'poi_leave_tavern',
          label: 'March to Frostlit Courtyard',
          icon: '🚪',
          description: 'Step through the snowbound gate toward the ancient graveyard.',
          x: 8.5,
          z: 4.0,
          kind: 'portal',
          resolved: false,
          votes: []
        }
      ]
    },
    {
      id: 'courtyard',
      title: 'Act II: The Frostlit Courtyard',
      subtitle: 'Moonlight glints off ancient gravestones and rattling bones.',
      biome: 'courtyard',
      groundColor: '#3b4c66',
      fogColor: '#17253e',
      ambientAudio: '/audio/sfx/amb_dungeon.mp3',
      props: [
        { id: 'col1', modelUrl: '/models/props/column.glb', x: -7, z: -6, scale: 1.5 },
        { id: 'col2', modelUrl: '/models/props/column_broken.glb', x: 7, z: -6, scale: 1.5 },
        { id: 'col3', modelUrl: '/models/props/column.glb', x: -7, z: 5, scale: 1.5 },
        { id: 'col4', modelUrl: '/models/props/column_broken.glb', x: 7, z: 5, scale: 1.5 },
        { id: 'grave1', modelUrl: '/models/props/gravestone_cross.glb', x: -4.5, z: -3.5, rotation: 0.3, scale: 1.6 },
        { id: 'grave2', modelUrl: '/models/props/gravestone_decorative.glb', x: 4.5, z: -2.5, rotation: -0.4, scale: 1.6 },
        { id: 'bonfire_c', modelUrl: '/models/props/bonfire.glb', x: 0, z: -1, scale: 4.0, hasFireLight: true },
        { id: 'crypt_gate', modelUrl: '/models/dungeon/arch_gate.glb', x: 0, z: -9.5, rotation: 0, scale: 1.7 },
        { id: 'banner_b1', modelUrl: '/models/dungeon/banner_blue.glb', x: -3, z: -9, scale: 1.6 },
        { id: 'banner_b2', modelUrl: '/models/dungeon/banner_blue.glb', x: 3, z: -9, scale: 1.6 },
        { id: 'cpine1', modelUrl: '/models/foliage/pine_1.glb', x: -11.5, z: -7, scale: 2.0 },
        { id: 'cpine2', modelUrl: '/models/foliage/pine_3.glb', x: 11.5, z: -7, scale: 2.0 },
        { id: 'cpine3', modelUrl: '/models/foliage/dead_1.glb', x: -10.5, z: 2, scale: 1.7 },
        { id: 'cpine4', modelUrl: '/models/foliage/dead_2.glb', x: 10.5, z: 2, scale: 1.7 }
      ],
      pois: [
        {
          id: 'poi_bone_ambush',
          label: 'Investigate Rattling Bones',
          icon: '💀',
          description: 'Something icy and undead is rising near the gravestones!',
          x: -2.0,
          z: -3.0,
          kind: 'combat',
          resolved: false,
          votes: []
        },
        {
          id: 'poi_frozen_chest',
          label: 'Pry Open Frozen Chest',
          icon: '🪙',
          description: 'A gilded chest frosted shut beside the shattered pillar.',
          x: 6.0,
          z: -2.5,
          kind: 'chest',
          resolved: false,
          votes: []
        },
        {
          id: 'poi_enter_crypt',
          label: 'Descend into Frost Vault',
          icon: '🗝️',
          description: 'Enter the subterranean lair of Lord Malakor.',
          x: 0,
          z: -8.0,
          kind: 'portal',
          resolved: false,
          votes: []
        }
      ]
    },
    {
      id: 'crypt',
      title: 'Act III: The Sunken Frost Vault',
      subtitle: 'The stolen Star of Winterkeep pulses atop Lord Malakor’s altar.',
      biome: 'crypt',
      groundColor: '#263147',
      fogColor: '#12182b',
      ambientAudio: '/audio/sfx/amb_dungeon.mp3',
      props: [
        { id: 'c_arch1', modelUrl: '/models/dungeon/arch.glb', x: 0, z: -9.5, scale: 1.6 },
        { id: 'c_col1', modelUrl: '/models/props/column.glb', x: -6, z: -7, scale: 1.5 },
        { id: 'c_col2', modelUrl: '/models/props/column.glb', x: 6, z: -7, scale: 1.5 },
        { id: 'c_col3', modelUrl: '/models/props/column.glb', x: -6, z: 2, scale: 1.5 },
        { id: 'c_col4', modelUrl: '/models/props/column.glb', x: 6, z: 2, scale: 1.5 },
        { id: 'c_fire1', modelUrl: '/models/props/bonfire.glb', x: -4.2, z: -5.5, scale: 3.4, hasFireLight: true },
        { id: 'c_fire2', modelUrl: '/models/props/bonfire.glb', x: 4.2, z: -5.5, scale: 3.4, hasFireLight: true },
        { id: 'c_ban1', modelUrl: '/models/dungeon/banner_patterna_red.glb', x: -3.2, z: -9, scale: 1.5 },
        { id: 'c_ban2', modelUrl: '/models/dungeon/banner_patterna_red.glb', x: 3.2, z: -9, scale: 1.5 }
      ],
      pois: [
        {
          id: 'poi_boss_fight',
          label: 'Challenge Lord Malakor!',
          icon: '👑',
          description: 'The Frost Necromancer turns from the altar, staff crackling with dark ice!',
          x: 0,
          z: -5.5,
          kind: 'combat',
          resolved: false,
          votes: []
        },
        {
          id: 'poi_claim_star',
          label: 'Claim the Star of Winterkeep',
          icon: '⭐',
          description: 'Restore the holiday star and save the village!',
          x: 0,
          z: -8.0,
          kind: 'explore',
          resolved: false,
          votes: []
        }
      ]
    }
  ];
}

export function createEncounterEnemies(sceneId: string, playerCount: number): EnemyState[] {
  const scale = Math.max(1, playerCount / 3);

  if (sceneId === 'crypt') {
    return [
      {
        id: 'enemy_boss_malakor',
        name: 'Lord Malakor the Frostmancer',
        modelUrl: '/models/chars/enemies/necromancer.glb',
        weaponUrl: '/models/weapons/skeleton_staff.glb',
        hp: Math.round(52 * scale),
        maxHp: Math.round(52 * scale),
        ac: 14,
        attackBonus: 6,
        damageDice: '2d6+3',
        isBoss: true,
        x: 0,
        z: -5.5,
        alive: true
      },
      {
        id: 'enemy_golem',
        name: 'Yule Bone Golem',
        modelUrl: '/models/chars/enemies/skeleton_golem.glb',
        hp: Math.round(34 * scale),
        maxHp: Math.round(34 * scale),
        ac: 13,
        attackBonus: 5,
        damageDice: '1d10+3',
        isBoss: false,
        x: -3.8,
        z: -4.0,
        alive: true
      },
      {
        id: 'enemy_crypt_rogue',
        name: 'Frostbite Stalker',
        modelUrl: '/models/chars/enemies/skeleton_rogue.glb',
        weaponUrl: '/models/weapons/skeleton_blade.glb',
        hp: Math.round(24 * scale),
        maxHp: Math.round(24 * scale),
        ac: 13,
        attackBonus: 5,
        damageDice: '1d8+2',
        isBoss: false,
        x: 3.8,
        z: -4.0,
        alive: true
      }
    ];
  }

  // Default / Courtyard Ambush
  return [
    {
      id: 'enemy_skel_1',
      name: 'Rimeblade Skeleton',
      modelUrl: '/models/chars/enemies/skeleton_warrior.glb',
      weaponUrl: '/models/weapons/skeleton_blade.glb',
      shieldUrl: '/models/weapons/skeleton_shield_large_a.glb',
      hp: Math.round(24 * scale),
      maxHp: Math.round(24 * scale),
      ac: 13,
      attackBonus: 4,
      damageDice: '1d8+2',
      isBoss: false,
      x: -3.2,
      z: -4.5,
      alive: true
    },
    {
      id: 'enemy_skel_mage',
      name: 'Frostbone Acolyte',
      modelUrl: '/models/chars/enemies/skeleton_mage.glb',
      weaponUrl: '/models/weapons/skeleton_staff.glb',
      hp: Math.round(20 * scale),
      maxHp: Math.round(20 * scale),
      ac: 12,
      attackBonus: 5,
      damageDice: '1d8+3',
      isBoss: false,
      x: 0,
      z: -5.5,
      alive: true
    },
    {
      id: 'enemy_skel_2',
      name: 'Crypt Skirmisher',
      modelUrl: '/models/chars/enemies/skeleton_dagger.glb',
      weaponUrl: '/models/weapons/skeleton_axe.glb',
      hp: Math.round(22 * scale),
      maxHp: Math.round(22 * scale),
      ac: 12,
      attackBonus: 4,
      damageDice: '1d6+3',
      isBoss: false,
      x: 3.2,
      z: -4.5,
      alive: true
    }
  ];
}
