import './styles.css';
import { KINDS, type SetId } from '../core/items';
import { capacity, depthMetres, DIVE_TICKS, DIVES, load, LOW_BREATH, maxBreath, RECALL_TICKS, type Run, type UpgradeId } from '../core/sim';
import type { Lang, Screen } from '../contracts';
import { ICONS, logo, type IconName } from './art';
import { FINDS, text, type Key } from './strings';

export interface UiCallbacks {
  play(): void;
  daily(): void;
  again(): void;
  pause(): void;
  resume(): void;
  menu(): void;
  choose(k: number): void;
  submit(): void;
  toggleMute(): void;
  toggleMotion(): void;
  lang(l: Lang): void;
  click(): void;
}

export interface MenuState { best: number; dailyBest: number; museum: readonly string[] }
export interface ResultState {
  score: number;
  deepest: number;
  found: readonly number[];
  sets: readonly SetId[];
  won: boolean;
  record: boolean;
  submittable: boolean;
  daily: boolean;
}

/** The finger that ended a dive must not press the button that appears under it. */
const GUARD_MS = 450;

export function createUi(root: HTMLElement, on: UiCallbacks, initial: { lang: Lang; muted: boolean; reducedMotion: boolean; icon: (kind: number, size: number) => HTMLCanvasElement }) {
  let { lang, muted, reducedMotion } = initial;
  let screen: Screen = 'menu';
  let menu: MenuState = { best: 0, dailyBest: 0, museum: [] };
  let result: ResultState | null = null;
  let sheet: 'none' | 'help' | 'museum' = 'none';
  let card = -1;
  let between: Run | null = null;
  let shownAt = 0;
  const t = (key: Key, vars?: Record<string, string | number>): string => text(lang, key, vars);
  const icons: string[] = [];

  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', content: string | Node[] = ''): HTMLElementTagNameMap[K] => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (typeof content === 'string') n.textContent = content; else n.append(...content);
    return n;
  };
  const art = (name: IconName, cls = 'zk-icon'): HTMLSpanElement => {
    const n = el('span', cls);
    n.innerHTML = ICONS[name];
    return n;
  };
  const find = (kind: number, cls = 'zk-find'): HTMLImageElement => {
    const img = el('img', cls);
    img.src = icons[kind] ??= initial.icon(kind, 112).toDataURL();
    img.alt = FINDS[KINDS[kind]!.id]![lang === 'tr' ? 1 : 0];
    img.draggable = false;
    return img;
  };
  const name = (kind: number): string => FINDS[KINDS[kind]!.id]![lang === 'tr' ? 1 : 0];
  const note = (kind: number): string => FINDS[KINDS[kind]!.id]![lang === 'tr' ? 3 : 2];

  const button = (cls: string, content: string | Node[], act: () => void, dataAct = ''): HTMLButtonElement => {
    const b = el('button', `zk-btn ${cls}`, content);
    b.type = 'button';
    if (dataAct) b.dataset.act = dataAct;
    b.addEventListener('click', () => {
      if (performance.now() - shownAt < GUARD_MS && (screen === 'result' || between)) return;
      on.click();
      act();
    });
    return b;
  };

  // ---- HUD, alive through a whole day and updated in place ----
  const pauseButton = button('zk-round zk-pause', [art('pause')], on.pause, 'pause');
  const breathFill = el('i');
  const breathText = el('b');
  const breath = el('div', 'zk-breath', [art('bubble'), el('div', 'zk-tube', [breathFill]), breathText]);
  breath.setAttribute('role', 'meter');
  const depth = el('div', 'zk-depth');
  const recall = el('div', 'zk-recall');
  recall.hidden = true;
  const scoreValue = el('strong');
  const scoreLabel = el('small');
  const suns = el('div', 'zk-suns', Array.from({ length: DIVES }, () => el('i')));
  const tally = el('div', 'zk-tally', [scoreLabel, scoreValue, suns]);
  const net = el('div', 'zk-net');
  const tip = el('p', 'zk-tip');
  tip.setAttribute('role', 'status');
  const hud = el('div', 'zk-hud', [el('header', 'zk-top', [pauseButton, el('div', 'zk-air', [breath, depth, recall]), tally]), el('footer', 'zk-bottom', [tip, net])]);
  const panel = el('div', 'zk-panel');
  const grain = el('div', 'zk-grain');
  root.replaceChildren(hud, panel, grain);
  root.classList.add('zk');
  grain.style.backgroundImage = `url(${grainTile()})`;

  let netKey = '';
  let lastDepth = -1;
  let lastSecond = -1;
  let lastScore = -1;
  let lastDive = -1;
  let lastTip = '';
  let lastRecall = -1;

  function updateHud(run: Run): void {
    const max = maxBreath(run.upgrades);
    breathFill.style.transform = `scaleX(${(run.breath / max).toFixed(3)})`;
    const second = Math.ceil(run.breath / 60);
    if (second !== lastSecond) {
      lastSecond = second;
      breathText.textContent = String(second);
      breath.setAttribute('aria-label', `${t('breath')} ${second}`);
      breath.classList.toggle('zk-low', run.breath < LOW_BREATH);
    }
    const left = DIVE_TICKS - run.diveTicks;
    const seconds = run.phase === 'dive' && left <= RECALL_TICKS ? Math.ceil(left / 60) : -1;
    if (seconds !== lastRecall) {
      lastRecall = seconds;
      recall.hidden = seconds < 0;
      if (seconds >= 0) recall.replaceChildren(art('bell'), el('span', '', t('recall', { n: seconds })));
    }
    const metres = depthMetres(run.diver.y);
    if (metres !== lastDepth) { lastDepth = metres; depth.textContent = t('metres', { n: metres }); }
    if (run.score !== lastScore) { lastScore = run.score; scoreValue.textContent = String(run.score); }
    if (run.dive !== lastDive) {
      lastDive = run.dive;
      [...suns.children].forEach((s, i) => { s.className = i < run.dive ? 'done' : i === run.dive ? 'now' : ''; });
      suns.setAttribute('aria-label', t('dive', { n: run.dive + 1, m: DIVES }));
      suns.setAttribute('role', 'img');
    }
    const used = load(run);
    const cap = capacity(run.upgrades);
    const key = `${cap}:${run.cargo.map((c) => c.kind).join()}`;
    if (key !== netKey) {
      netKey = key;
      const slots: Node[] = run.cargo.map((c) => {
        const w = KINDS[c.kind]!.weight;
        const slot = el('span', `zk-slot full w${w}`, [find(c.kind)]);
        return slot;
      });
      for (let i = used; i < cap; i++) slots.push(el('span', 'zk-slot'));
      net.replaceChildren(...slots);
      net.setAttribute('role', 'img');
      net.setAttribute('aria-label', t('net', { n: used, m: cap }));
    }
  }

  function setTip(key: Key | null): void {
    const value = key ? t(key) : '';
    if (value === lastTip) return;
    lastTip = value;
    tip.textContent = value;
    tip.classList.toggle('show', value !== '');
  }

  // ---- Panels ----
  const toggle = (key: 'sound' | 'motion', value: boolean, act: () => void): HTMLButtonElement => {
    const b = button('zk-chip', `${t(key)}: ${t(value ? 'on' : 'off')}`, act);
    b.setAttribute('aria-pressed', String(value));
    return b;
  };
  const langButton = (): HTMLButtonElement => {
    const b = button('zk-chip', t('other'), () => on.lang(lang === 'tr' ? 'en' : 'tr'));
    b.lang = lang === 'tr' ? 'en' : 'tr';
    return b;
  };

  function menuPanel(): Node[] {
    const title = el('h1', 'zk-logo');
    title.innerHTML = logo(lang === 'tr' ? 'ZIPKIN' : 'HARPOON');
    const big = (cls: string, label: string, sub: string, best: number, act: () => void, dataAct: string): HTMLButtonElement =>
      button(cls, [el('strong', '', label), el('small', '', best > 0 ? `${sub} · ${t('best', { n: best })}` : sub)], act, dataAct);
    return [
      el('header', 'zk-head', [title, el('p', 'zk-tagline', t('tagline')), el('p', 'zk-year', t('year'))]),
      el('nav', 'zk-dock', [
        big('zk-primary', t('play'), t('playNote'), menu.best, on.play, 'play'),
        big('zk-second', t('daily'), t('dailyNote'), menu.dailyBest, on.daily, 'daily'),
        el('div', 'zk-chips', [
          button('zk-chip', `${t('museum')} ${menu.museum.length}/${KINDS.length}`, () => open('museum'), 'museum'),
          button('zk-chip', t('how'), () => open('help'), 'help'),
          toggle('sound', !muted, on.toggleMute), toggle('motion', reducedMotion, on.toggleMotion), langButton(),
        ]),
      ]),
    ];
  }

  function helpSheet(): Node {
    const rows = (['help1', 'help2', 'help3', 'help4', 'help5'] as const).map((k, i) => el('p', '', [art((['fins', 'net', 'lead', 'bubble', 'line'] as const)[i]!), el('span', '', t(k))]));
    return el('section', 'zk-card zk-help', [el('h2', '', t('how')), ...rows, button('zk-primary', t('close'), () => open('none'))]);
  }

  function museumSheet(): Node {
    const cells = KINDS.map((k, i) => {
      const known = menu.museum.includes(k.id);
      const b = button(`zk-cell${known ? '' : ' unknown'}${card === i ? ' active' : ''}`, [find(i)], () => { card = i; rebuild(); panel.querySelector<HTMLElement>('.zk-cell.active')?.focus(); });
      b.setAttribute('aria-label', known ? name(i) : t('unknown'));
      return b;
    });
    const known = card >= 0 && menu.museum.includes(KINDS[card]!.id);
    const detail = el('div', 'zk-detail', card < 0 ? [el('p', '', t('museumHint'))]
      : known ? [el('h3', '', name(card)), el('p', '', note(card))]
      : [el('h3', '', t('unknown')), el('p', '', t('museumHint'))]);
    detail.setAttribute('aria-live', 'polite');
    return el('section', 'zk-card zk-museum', [
      el('h2', '', t('museum')), el('p', 'zk-sub', t('museumCount', { n: menu.museum.length, m: KINDS.length })),
      el('div', 'zk-grid', cells), detail, button('zk-primary', t('close'), () => open('none')),
    ]);
  }

  function open(next: typeof sheet): void { sheet = next; card = -1; rebuild(); focusFirst(); }

  function haul(kinds: readonly { kind: number; value?: number }[]): HTMLElement {
    return el('ul', 'zk-haul', kinds.map(({ kind, value }) => el('li', '', [find(kind), el('span', '', name(kind)), ...(value === undefined ? [] : [el('b', '', `+${value}`)])])));
  }

  function choosePanel(run: Run): Node {
    const s = run.summary!;
    const best = s.banked.reduce<(typeof s.banked)[number] | null>((a, c) => (!a || c.value > a.value ? c : a), null);
    const cards = run.offers.map((id: UpgradeId, k) => button('zk-upgrade', [
      art(id), el('strong', '', t(`up_${id}`)), el('small', '', t(`up_${id}Note`)),
    ], () => on.choose(k), 'choose'));
    return el('section', 'zk-card zk-between', [
      el('p', 'zk-over', t('dive', { n: run.dive + 1, m: DIVES })),
      el('h2', '', t(s.timeout ? 'diveLate' : s.blackout ? 'diveLost' : 'diveDone')),
      ...(s.blackout ? [el('p', 'zk-note', t(s.timeout ? 'lateNote' : 'lostNote'))]
        : s.banked.length === 0 ? [el('p', 'zk-note', t('nothing'))]
        : [haul(s.banked), ...s.sets.map((id) => el('p', 'zk-set', [art('star'), el('span', '', t(`set_${id}`))])),
          ...(best ? [el('blockquote', '', [el('p', '', note(best.kind))])] : [])]),
      el('h3', '', t('chooseGear')),
      el('div', 'zk-upgrades', cards),
    ]);
  }

  function resultPanel(r: ResultState): Node {
    const cell = (label: string, value: string): HTMLElement => el('div', '', [el('dt', '', label), el('dd', '', value)]);
    const legends = r.found.filter((k) => KINDS[k]!.group === 'legend').length;
    const shown = [...r.found].sort((a, b) => KINDS[b]!.value - KINDS[a]!.value);
    return el('section', 'zk-card zk-result', [
      el('p', 'zk-over', `${t('over')} · ${t(r.daily ? 'daily' : 'play')}`),
      el('h2', '', t('overTitle')),
      el('p', 'zk-score', [el('strong', '', String(r.score)), el('span', '', t('points'))]),
      ...(r.record ? [el('p', 'zk-set', [art('star'), el('span', '', t('record'))])] : []),
      el('dl', 'zk-facts', [cell(t('deepest'), t('metres', { n: r.deepest })), cell(t('finds'), String(r.found.length)), cell(t('legends'), String(legends))]),
      ...(r.won ? [el('p', 'zk-set', [art('star'), el('span', '', t('legendFound'))])] : []),
      ...r.sets.map((id) => el('p', 'zk-set', [art('star'), el('span', '', t(`set_${id}`))])),
      ...(shown.length ? [el('div', 'zk-shelf', shown.slice(0, 14).map((k) => find(k)))] : []),
      el('div', 'zk-actions', [
        ...(r.submittable ? [button('zk-primary zk-submit', t('submit'), on.submit, 'submit')] : []),
        button(r.submittable ? 'zk-second' : 'zk-primary', t('again'), on.again, 'again'),
        button('zk-chip', t('menu'), on.menu, 'menu'),
      ]),
    ]);
  }

  function focusFirst(): void {
    // Keyboard players should land on the main action, without a ring appearing for touch.
    const target = panel.querySelector<HTMLButtonElement>('.zk-primary, .zk-upgrade');
    target?.focus({ preventScroll: true });
  }

  function rebuild(): void {
    root.dataset.screen = screen;
    root.dataset.between = String(between !== null);
    root.dataset.sheet = sheet;
    root.classList.toggle('zk-calm', reducedMotion);
    document.documentElement.lang = lang;
    hud.hidden = !(screen === 'playing' && !between);
    pauseButton.setAttribute('aria-label', t('pause'));
    scoreLabel.textContent = t('score');
    let content: Node[] = [];
    if (sheet === 'help') content = [helpSheet()];
    else if (sheet === 'museum') content = [museumSheet()];
    else if (screen === 'menu') content = menuPanel();
    else if (screen === 'playing' && between) content = [choosePanel(between)];
    else if (screen === 'paused') {
      content = [el('section', 'zk-card zk-pausecard', [
        el('h2', '', t('paused')), el('p', 'zk-note', t('pausedNote')),
        button('zk-primary', t('resume'), on.resume, 'resume'),
        el('div', 'zk-chips', [toggle('sound', !muted, on.toggleMute), toggle('motion', reducedMotion, on.toggleMotion), button('zk-chip', t('how'), () => open('help'))]),
        button('zk-chip', t('quit'), on.menu, 'menu'),
      ])];
    } else if (screen === 'result' && result) content = [resultPanel(result)];
    else if (screen === 'unsupported') content = [el('section', 'zk-card', [el('h2', '', t('unsupported')), el('p', 'zk-note', t('unsupportedNote'))])];
    else if (screen === 'crashed') content = [el('section', 'zk-card', [el('h2', '', t('crashed')), el('p', 'zk-note', t('crashedNote')), button('zk-primary', t('reload'), () => location.reload())])];
    panel.replaceChildren(...content);
    panel.hidden = content.length === 0;
  }

  rebuild();

  return {
    setScreen(next: Screen, state?: { result?: ResultState; menu?: MenuState }): void {
      const changed = next !== screen;
      screen = next;
      if (state?.result) result = state.result;
      if (state?.menu) menu = state.menu;
      sheet = 'none';
      if (changed) shownAt = performance.now();
      if (next !== 'playing' && next !== 'paused') between = null;
      lastTip = '';
      setTip(null);
      rebuild();
      if (changed) { panel.scrollTop = 0; if (next !== 'playing') focusFirst(); }
    },
    /** The card between two dives, over the playing screen. */
    setBetween(run: Run | null): void {
      between = run;
      shownAt = performance.now();
      netKey = '';
      lastDive = lastScore = lastSecond = -1;
      lastRecall = -1;
      recall.hidden = true;
      rebuild();
      if (run) focusFirst();
    },
    /** Forget what the HUD shows, for a new day. */
    reset(): void { netKey = ''; lastDive = lastScore = lastSecond = lastDepth = lastRecall = -1; recall.hidden = true; },
    /** Returns true when an open sheet was closed. */
    closeSheet(): boolean {
      if (sheet === 'none') return false;
      open('none');
      return true;
    },
    updateHud,
    setTip,
    setLang(l: Lang): void { lang = l; netKey = ''; lastSecond = lastDepth = lastRecall = -1; rebuild(); },
    /** The right to save a score can come and go while the result is on screen. */
    setSubmittable(on_: boolean): void {
      if (!result || result.submittable === on_) return;
      result = { ...result, submittable: on_ };
      rebuild();
    },
    setMuted(m: boolean): void { muted = m; rebuild(); },
    setReducedMotion(on_: boolean): void { reducedMotion = on_; rebuild(); },
    seaLabel: (): string => t('seaLabel'),
    destroy(): void { root.replaceChildren(); },
  };
}

/** Paper tooth, laid over the whole picture. */
function grainTile(): string {
  const size = 160;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  if (!g) return '';
  const image = g.createImageData(size, size);
  for (let i = 0; i < image.data.length; i += 4) {
    const light = Math.random() < 0.5;
    image.data[i] = light ? 255 : 30;
    image.data[i + 1] = light ? 248 : 50;
    image.data[i + 2] = light ? 225 : 70;
    image.data[i + 3] = Math.random() * Math.random() * 60;
  }
  g.putImageData(image, 0, 0);
  return c.toDataURL();
}
