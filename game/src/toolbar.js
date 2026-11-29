// Boom Blocks — the left toolbar: tools, presets, challenges, and the big
// red button. The toolbar is plain DOM floating over the canvas so it stays
// crisp at any window size; the game logic only ever reads `toolbar.tool`.
// Icons are one consistent set of geometric glyphs, one colour per section,
// so the bar reads as one finished piece instead of nine loose buttons.
// v4: the wrecking ball finally has its own glyph (◉) — in v3 it fell back
// to the generic bullet, the one unfinished corner of the bar.
// v6: the bar itself is unchanged; the title screen in front of it now
// does the introducing, and this stays the working surface behind it.

import { TOOLS } from './config.js';
import { CHALLENGES } from './challenges.js';

const TOOL_ICONS = {
  box: '▣',
  ball: '●',
  plank: '▬',
  wheel: '◎',
  bomb: '✹',
  sand: '∴',
  water: '≈',
  fan: '❋',
  eraser: '⌫',
  wreck: '◉',
};

export class Toolbar {
  constructor(root, callbacks) {
    this.root = root;
    this.callbacks = callbacks;
    this.tool = 'box';
    this.buttons = new Map();
    this.challengeButtons = new Map();
    this.build();
  }

  sectionTitle(bar, text) {
    const title = document.createElement('div');
    title.className = 'toolbar-title';
    title.textContent = text;
    bar.appendChild(title);
    return title;
  }

  divider(bar) {
    const div = document.createElement('div');
    div.className = 'toolbar-divider';
    bar.appendChild(div);
    return div;
  }

  build() {
    const bar = document.createElement('div');
    bar.className = 'toolbar';
    bar.id = 'toolbar';

    this.sectionTitle(bar, 'TOOLS');

    for (const tool of TOOLS) {
      const btn = document.createElement('button');
      btn.className = 'tool-btn';
      btn.dataset.tool = tool.id;
      btn.title = `${tool.label} — ${tool.hint} (key ${tool.key})`;
      btn.innerHTML = `<span class="tool-icon">${TOOL_ICONS[tool.id] ?? '•'}</span><span class="tool-name">${tool.label}</span><span class="tool-key">${tool.key}</span>`;
      btn.addEventListener('click', () => this.select(tool.id));
      bar.appendChild(btn);
      this.buttons.set(tool.id, btn);
    }

    this.divider(bar);
    this.sectionTitle(bar, 'BUILD');

    for (const [label, action] of [
      ['Tower', 'tower'],
      ['Car', 'car'],
      ['House', 'house'],
      ['Bridge', 'bridge'],
      ['Ramp', 'ramp'],
      ['Castle', 'castle'],
      ['Pyramid', 'pyramid'],
      ['Siege', 'siege'],
    ]) {
      const btn = document.createElement('button');
      btn.className = 'preset-btn';
      btn.textContent = label;
      btn.addEventListener('click', () => this.callbacks.build(action));
      bar.appendChild(btn);
    }

    this.divider(bar);
    this.sectionTitle(bar, 'CHALLENGES');

    for (const challenge of CHALLENGES) {
      const btn = document.createElement('button');
      btn.className = 'challenge-btn';
      btn.dataset.challenge = challenge.id;
      btn.title = `${challenge.name} — ${challenge.objective}`;
      btn.innerHTML = `<span class="tool-icon">${challenge.icon}</span><span class="tool-name">${challenge.name}</span>`;
      btn.addEventListener('click', () => this.callbacks.challenge(challenge.id));
      bar.appendChild(btn);
      this.challengeButtons.set(challenge.id, btn);
    }

    const sandbox = document.createElement('button');
    sandbox.className = 'sandbox-btn';
    sandbox.textContent = 'Sandbox';
    sandbox.title = 'Leave the challenge and play freely';
    sandbox.addEventListener('click', () => this.callbacks.sandbox());
    bar.appendChild(sandbox);
    this.challengeButtons.set(null, sandbox);

    const boom = document.createElement('button');
    boom.className = 'boom-btn';
    boom.textContent = '💥 BOOM!';
    boom.title = 'Detonate every bomb on the field (Space)';
    boom.addEventListener('click', () => this.callbacks.boom());
    bar.appendChild(boom);

    const clear = document.createElement('button');
    clear.className = 'clear-btn';
    clear.textContent = 'Clear';
    clear.title = 'Remove everything (C)';
    clear.addEventListener('click', () => this.callbacks.clear());
    bar.appendChild(clear);

    this.divider(bar);

    const slowmo = document.createElement('button');
    slowmo.className = 'toggle-btn';
    slowmo.id = 'slowmo-btn';
    slowmo.textContent = '⏱ Slow-mo: Off';
    slowmo.title = 'Play the world at one-third speed (T)';
    slowmo.addEventListener('click', () => this.callbacks.toggleSlowmo());
    bar.appendChild(slowmo);
    this.slowmoBtn = slowmo;

    const sound = document.createElement('button');
    sound.className = 'toggle-btn';
    sound.id = 'sound-btn';
    sound.textContent = '🔊 Sound: On';
    sound.title = 'Mute or unmute the sound effects (M)';
    sound.addEventListener('click', () => this.callbacks.toggleMute());
    bar.appendChild(sound);
    this.soundBtn = sound;

    const status = document.createElement('div');
    status.className = 'toolbar-status';
    status.id = 'toolbar-status';
    status.textContent = '';
    bar.appendChild(status);

    this.root.appendChild(bar);
    this.select('box');
    this.setChallenge(null);
  }

  /** Show a small live count under the buttons (bodies · particles). */
  setStatus(text) {
    const el = document.getElementById('toolbar-status');
    if (el) el.textContent = text;
  }

  /** Highlight the active challenge (or Sandbox when none is running). */
  setChallenge(id) {
    for (const [key, btn] of this.challengeButtons) {
      btn.classList.toggle('active', key === id);
    }
    // Each challenge opens with its own tool in hand, so the player can
    // start playing instead of hunting through the toolbar first.
    const defaultTool = {
      demolition: 'bomb', targets: 'ball', bridge: 'plank', fill: 'sand',
      siege: 'ball', rescue: 'bomb', basket: 'ball',
    }[id];
    if (defaultTool) this.select(defaultTool);
  }

  /** Update the slow-motion toggle label. */
  setSlowmo(on) {
    if (this.slowmoBtn) this.slowmoBtn.textContent = on ? '⏱ Slow-mo: On' : '⏱ Slow-mo: Off';
  }

  /** Update the sound toggle label. */
  setMuted(muted) {
    if (this.soundBtn) this.soundBtn.textContent = muted ? '🔇 Sound: Off' : '🔊 Sound: On';
  }

  select(toolId) {
    this.tool = toolId;
    for (const [id, btn] of this.buttons) {
      btn.classList.toggle('active', id === toolId);
    }
    const hint = document.getElementById('hint-line');
    const tool = TOOLS.find((t) => t.id === toolId);
    if (hint && tool) hint.textContent = `${tool.label}: ${tool.hint}`;
  }
}
