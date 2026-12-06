import { TurnPortraitStage } from './turn-portrait';

export type DmReactionKind = 'mock' | 'praise';

// Canned wizened-wizard DM quips for extreme d20 rolls.
const MOCK_LINES = [
  'Is that the best you can do?!',
  'Ha! My grandmother rolls better than that!',
  'Oh dear... shall I roll for you, dearie?',
  'Bah! Even a goblin would be embarrassed!',
  'Pfft! The dice themselves are weeping!'
];

const PRAISE_LINES = [
  'Nice attack, mighty warrior!',
  'By the stars! What a magnificent roll!',
  'Ha! The dice gods smile upon you today!',
  'Magnificent! The bards shall sing of this one!',
  'Oh ho! Someone has been practicing!'
];

/**
 * The DM Reaction Popup — when a hero rolls a natural 1-2 (or 19-20), the wizened
 * Dungeon Master wizard pops up on the TV with a live 3D portrait and a spoken quip:
 * cackling mockery for terrible rolls, proud praise for great ones.
 *
 * The spoken line is enqueued by the caller through the TV's shared voice queue so it
 * plays in the current DM voice preset and ducks the music automatically.
 */
export class DmReactionPopup {
  private root: HTMLElement;
  private portrait: TurnPortraitStage | null = null;
  private hideTimer: number | null = null;
  private lastLine = '';

  constructor(root: HTMLElement) {
    this.root = root;
    const portraitEl = root.querySelector('.drp-portrait');
    if (portraitEl) {
      this.portrait = new TurnPortraitStage(portraitEl as HTMLElement);
    }
  }

  /** Shows the popup with a random quip for the given roll tier. Returns the spoken line. */
  public show(kind: DmReactionKind, actorName: string): string {
    const pool = kind === 'mock' ? MOCK_LINES : PRAISE_LINES;
    let line = pool[Math.floor(Math.random() * pool.length)];
    // Avoid repeating the exact same quip back-to-back
    if (pool.length > 1 && line === this.lastLine) {
      line = pool[(pool.indexOf(line) + 1) % pool.length];
    }
    this.lastLine = line;

    const kicker = this.root.querySelector('.drp-kicker');
    const lineEl = this.root.querySelector('.drp-line');
    if (kicker) {
      kicker.textContent =
        kind === 'mock'
          ? `🧙 THE DM CACKLES AT ${actorName.toUpperCase()}`
          : `🧙 THE DM PRAISES ${actorName.toUpperCase()}`;
    }
    if (lineEl) lineEl.textContent = `"${line}"`;

    this.root.classList.remove('hidden', 'drp-mock', 'drp-praise', 'drp-pop');
    void this.root.offsetWidth; // force reflow so the pop-in animation restarts
    this.root.classList.add(kind === 'mock' ? 'drp-mock' : 'drp-praise', 'drp-pop');

    this.portrait?.setActive(true);
    void this.portrait?.showSubject({
      key: 'dm-wizard',
      modelUrl: '/models/chars/players/mage_classic.glb',
      accentColor: kind === 'mock' ? '#f87171' : '#fbbf24'
    });

    if (this.hideTimer) window.clearTimeout(this.hideTimer);
    this.hideTimer = window.setTimeout(() => this.hide(), 4200);

    return line;
  }

  public hide(): void {
    if (this.hideTimer) {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
    this.root.classList.add('hidden');
    this.root.classList.remove('drp-pop');
    this.portrait?.setActive(false);
  }
}