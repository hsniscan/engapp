// Suggested decks (Kelimeler › Hazır desteler): ready-made word sets cut from the word bank the device
// already downloaded (public.word_bank, decision 0038). Nothing here is a hard-coded word list:
// a deck is a rule (level, part of speech, frequency rank, the false-friend table) applied to the
// bank rows. Pure: the data layer passes in the rows and what the user already has.
import { CEFR, levelRank } from './level';
import { normalizeTerm } from './normalize';
import type { WordStage } from './stages';
import type { CefrLevel } from './types';
import { byFrequency, type WordBankEntry } from './wordBank';

/** The parts of speech with their own decks: content words only. */
export const CONTENT_POS = ['verb', 'adjective', 'noun', 'adverb'] as const;
export type ContentPos = (typeof CONTENT_POS)[number];

/** "En çok kullanılanlar": the N most frequent content words. */
export const TOP_SIZES = [100, 500, 1000, 2000, 3000] as const;
export type TopSize = (typeof TOP_SIZES)[number];

/**
 * "Kalıplar" (v0.5.3 C4, decision 0074): the bank's multi-word rows, by their part of speech.
 * phrasal = 'phrasal verb' (give up), collocation = 'phrase' (make a decision).
 */
export const PHRASE_KINDS = ['phrasal', 'collocation'] as const;
export type PhraseKind = (typeof PHRASE_KINDS)[number];
export const PHRASE_POS: Readonly<Record<PhraseKind, string>> = {
  phrasal: 'phrasal verb',
  collocation: 'phrase',
};
const PHRASE_KEY: Readonly<Record<PhraseKind, string>> = {
  phrasal: 'phrasal-verbs',
  collocation: 'collocations',
};
const PHRASE_POS_SET: ReadonlySet<string> = new Set(Object.values(PHRASE_POS));
/** A bank row that is a phrasal verb or a collocation, not a single word. */
export const isPhrasePos = (pos: string): boolean => PHRASE_POS_SET.has(pos);

export type SuggestedSpec =
  | { kind: 'top'; size: TopSize }
  | { kind: 'level'; level: CefrLevel }
  | { kind: 'pos'; pos: ContentPos }
  | { kind: 'levelPos'; level: CefrLevel; pos: ContentPos }
  | { kind: 'falseFriends' }
  | { kind: 'phrases'; phrase: PhraseKind; level?: CefrLevel };

const isPos = (s: string): s is ContentPos => (CONTENT_POS as readonly string[]).includes(s);
const asLevel = (s: string): CefrLevel | null => {
  const up = s.toUpperCase();
  return (CEFR as readonly string[]).includes(up) ? (up as CefrLevel) : null;
};

/**
 * URL key of a deck: top-500, level-b1, pos-verb, b1-verb, false-friends, phrasal-verbs,
 * phrasal-verbs-b1, collocations, collocations-a2.
 */
export function suggestedKey(spec: SuggestedSpec): string {
  switch (spec.kind) {
    case 'top':
      return `top-${spec.size}`;
    case 'level':
      return `level-${spec.level.toLowerCase()}`;
    case 'pos':
      return `pos-${spec.pos}`;
    case 'levelPos':
      return `${spec.level.toLowerCase()}-${spec.pos}`;
    case 'falseFriends':
      return 'false-friends';
    case 'phrases':
      return spec.level
        ? `${PHRASE_KEY[spec.phrase]}-${spec.level.toLowerCase()}`
        : PHRASE_KEY[spec.phrase];
  }
}

/** The deck a URL key names, or null for an unknown key. */
export function parseSuggestedKey(raw: string): SuggestedSpec | null {
  const key = raw.trim().toLowerCase();
  if (key === 'false-friends') return { kind: 'falseFriends' };
  for (const phrase of PHRASE_KINDS) {
    const base = PHRASE_KEY[phrase];
    if (key === base) return { kind: 'phrases', phrase };
    if (key.startsWith(`${base}-`)) {
      const level = asLevel(key.slice(base.length + 1));
      return level ? { kind: 'phrases', phrase, level } : null;
    }
  }
  const [a = '', b = '', ...rest] = key.split('-');
  if (rest.length) return null;
  if (a === 'top') {
    const size = Number(b);
    return (TOP_SIZES as readonly number[]).includes(size)
      ? { kind: 'top', size: size as TopSize }
      : null;
  }
  if (a === 'level') {
    const level = asLevel(b);
    return level ? { kind: 'level', level } : null;
  }
  if (a === 'pos') return isPos(b) ? { kind: 'pos', pos: b } : null;
  const level = asLevel(a);
  return level && isPos(b) ? { kind: 'levelPos', level, pos: b } : null;
}

export interface DeckWordOptions {
  /** Lemmas of the false-friend table (normalised); needed for the 'falseFriends' deck. */
  falseFriends?: ReadonlySet<string>;
}

/** Parts of speech that make a word a function word ("in", "that", "all"), whatever else it is. */
const FUNCTION_POS: ReadonlySet<string> = new Set([
  'preposition',
  'conjunction',
  'pronoun',
  'determiner',
  'interjection',
]);
/** Auxiliary and modal verbs: listed as verbs, but grammar rather than vocabulary. */
export const AUXILIARIES: ReadonlySet<string> = new Set([
  'be',
  'have',
  'do',
  'can',
  'could',
  'will',
  'would',
  'shall',
  'should',
  'may',
  'might',
  'must',
]);

/**
 * Inflected and contracted forms the CEFR-J list carries as separate verbs ("is", "'re"): never
 * a card of their own in a suggested deck (the base word "be" is).
 */
export const AUXILIARY_FORMS: ReadonlySet<string> = new Set([
  'am',
  'is',
  'are',
  'was',
  'were',
  'been',
  'being',
  'has',
  'had',
  'having',
  'does',
  'did',
  'doing',
  "'m",
  "'re",
  "'s",
  "'ve",
  "'d",
  "'ll",
]);

/** Modal verbs: tagged as verbs in the lists ("might"), but grammar, not a verb to learn. */
export const MODALS: ReadonlySet<string> = new Set([
  'can',
  'could',
  'will',
  'would',
  'shall',
  'should',
  'may',
  'might',
  'must',
  'ought',
]);

/**
 * Irregular past and participle forms the bank also carries as verbs of their own ("done",
 * "gone"), each with its base verb. Forms that are verbs in their own right ("found", "saw",
 * "lay", "fell") are left out on purpose.
 */
const IRREGULAR_FORMS: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries({
    do: 'did done',
    go: 'went gone',
    get: 'got gotten',
    make: 'made',
    take: 'took taken',
    come: 'came',
    know: 'knew known',
    give: 'gave given',
    think: 'thought',
    tell: 'told',
    become: 'became',
    leave: 'left',
    feel: 'felt',
    bring: 'brought',
    begin: 'began begun',
    keep: 'kept',
    hold: 'held',
    write: 'wrote written',
    stand: 'stood',
    hear: 'heard',
    mean: 'meant',
    meet: 'met',
    run: 'ran',
    pay: 'paid',
    sit: 'sat',
    speak: 'spoke spoken',
    lead: 'led',
    grow: 'grew grown',
    lose: 'lost',
    send: 'sent',
    build: 'built',
    understand: 'understood',
    draw: 'drew drawn',
    break: 'broke broken',
    spend: 'spent',
    drive: 'drove driven',
    buy: 'bought',
    wear: 'wore worn',
    choose: 'chose chosen',
    throw: 'threw thrown',
    catch: 'caught',
    win: 'won',
    forget: 'forgot forgotten',
    sell: 'sold',
    fight: 'fought',
    teach: 'taught',
    eat: 'ate eaten',
    sleep: 'slept',
    fly: 'flew flown',
    swim: 'swam swum',
    sing: 'sang sung',
    drink: 'drank drunk',
    shake: 'shook shaken',
    hide: 'hid hidden',
    steal: 'stole stolen',
    freeze: 'froze frozen',
    see: 'seen',
  }).flatMap(([base, forms]) => forms.split(' ').map((f) => [f, base])),
);

/** Base forms an "-ing", "-ed" or "-s" form could come from ("running" → "run", "used" → "use"). */
function regularBases(w: string): string[] {
  const out: string[] = [];
  const undouble = (stem: string) =>
    stem.length >= 3 && stem.at(-1) === stem.at(-2) ? [stem.slice(0, -1)] : [];
  if (w.endsWith('ing') && w.length >= 5) {
    const stem = w.slice(0, -3);
    out.push(stem, `${stem}e`, ...undouble(stem));
    if (w.endsWith('ying')) out.push(`${w.slice(0, -4)}ie`);
  } else if (w.endsWith('ied')) out.push(`${w.slice(0, -3)}y`);
  else if (w.endsWith('ed')) {
    const stem = w.slice(0, -2);
    out.push(stem, ...undouble(stem));
    // "used" → "use", "agreed" → "agree"; not "bed" → "be" or "seed" → "see".
    const eStem = w.slice(0, -1);
    if (eStem.length >= (w.endsWith('eed') ? 4 : 3)) out.push(eStem);
  } else if (w.endsWith('ies')) out.push(`${w.slice(0, -3)}y`);
  else if (w.endsWith('s') && !w.endsWith('ss'))
    out.push(w.slice(0, -1), ...(w.endsWith('es') ? [w.slice(0, -2)] : []));
  return out.filter((b) => b.length >= 2 && b !== w);
}

const notLemmaCache = new WeakMap<readonly WordBankEntry[], ReadonlySet<string>>();

/**
 * Verb rows that are not a verb to learn on their own: modals ("might"), auxiliary forms
 * ("been") and inflected forms of another verb in the bank ("done" from do, "running" from
 * run). The bank (CEFR-J) lists some of these as separate verbs; suggested decks and Keşfet's
 * daily words skip them (the base verb is the card). The word bank itself is left as it is.
 */
export function nonLemmaVerbs(entries: readonly WordBankEntry[]): ReadonlySet<string> {
  const hit = notLemmaCache.get(entries);
  if (hit) return hit;
  const verbs = new Set<string>();
  for (const e of entries) if (e.pos === 'verb') verbs.add(e.lemma_norm);
  const out = new Set<string>();
  for (const w of verbs) {
    if (MODALS.has(w) || AUXILIARY_FORMS.has(w)) out.add(w);
    else {
      const irregular = Object.hasOwn(IRREGULAR_FORMS, w) ? IRREGULAR_FORMS[w] : undefined;
      if ((irregular && verbs.has(irregular)) || regularBases(w).some((b) => verbs.has(b)))
        out.add(w);
    }
  }
  notLemmaCache.set(entries, out);
  return out;
}

/** A bank row that is a modal or an inflected form listed as a verb (nonLemmaVerbs). */
export function isNonLemmaVerb(
  e: Pick<WordBankEntry, 'pos' | 'lemma_norm'>,
  set: ReadonlySet<string>,
): boolean {
  return e.pos === 'verb' && set.has(e.lemma_norm);
}

/**
 * Lemmas that never count as content words for the frequency decks: any word the lists also
 * give a function-word reading (so "in" as an adverb does not top the list) and auxiliaries.
 */
export function functionLemmas(entries: readonly WordBankEntry[]): Set<string> {
  const out = new Set<string>(AUXILIARIES);
  for (const e of entries) if (FUNCTION_POS.has(e.pos)) out.add(e.lemma_norm);
  return out;
}

/**
 * The level of each lemma's earliest reading (any part of speech). A word belongs to a
 * part-of-speech deck only in the reading the lists teach first (v0.5.1): "go" is an A1 verb,
 * so its B1 noun reading ("have a go") does not make it a noun; "through" is an A1
 * preposition, so it is not an adverb. Readings first taught at the same level all count
 * ("back": noun and adverb, A1).
 */
export function firstLevels(entries: readonly WordBankEntry[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const e of entries) {
    const r = levelRank(e.cefr);
    const cur = out.get(e.lemma_norm);
    if (cur === undefined || r < cur) out.set(e.lemma_norm, r);
  }
  return out;
}

const isFirstReading = (e: WordBankEntry, first: ReadonlyMap<string, number>) =>
  levelRank(e.cefr) <= (first.get(e.lemma_norm) ?? Infinity);

function matches(
  spec: SuggestedSpec,
  e: WordBankEntry,
  opts: DeckWordOptions,
  fn: ReadonlySet<string> | null,
): boolean {
  switch (spec.kind) {
    case 'top':
      return isPos(e.pos) && !fn?.has(e.lemma_norm);
    case 'level':
      // Word decks: phrasal verbs and collocations have their own ("Kalıplar").
      return e.cefr === spec.level && !isPhrasePos(e.pos);
    case 'pos':
      return e.pos === spec.pos;
    case 'levelPos':
      return e.cefr === spec.level && e.pos === spec.pos;
    case 'falseFriends':
      return opts.falseFriends?.has(e.lemma_norm) ?? false;
    case 'phrases':
      return e.pos === PHRASE_POS[spec.phrase] && (!spec.level || e.cefr === spec.level);
  }
}

/**
 * The words of a deck, most frequent first, one row per word (a lemma listed as both noun and
 * verb counts once, under its more frequent row). A 'top' deck keeps its first N content words.
 */
export function deckWords(
  entries: readonly WordBankEntry[],
  spec: SuggestedSpec,
  opts: DeckWordOptions = {},
): WordBankEntry[] {
  const fn = spec.kind === 'top' ? functionLemmas(entries) : null;
  const notLemma = nonLemmaVerbs(entries);
  // Part-of-speech decks: each word in the reading taught first (firstLevels).
  const first = spec.kind === 'pos' || spec.kind === 'levelPos' ? firstLevels(entries) : null;
  const seen = new Set<string>();
  const out: WordBankEntry[] = [];
  const kept = entries.filter(
    (x) =>
      !AUXILIARY_FORMS.has(x.lemma_norm) &&
      !isNonLemmaVerb(x, notLemma) &&
      matches(spec, x, opts, fn) &&
      (!first || isFirstReading(x, first)),
  );
  for (const e of kept.sort(byFrequency)) {
    if (seen.has(e.lemma_norm)) continue;
    seen.add(e.lemma_norm);
    out.push(e);
  }
  return spec.kind === 'top' ? out.slice(0, spec.size) : out;
}

// ------------------------------------------------------------------ the user's side

/** What the user has, by normalised term: "Biliyorum" words and the stage of carded words. */
export interface OwnedIndex {
  known: ReadonlySet<string>;
  /** Live notes: the stage of the word's recognition card ('new' when it has none yet). */
  stage: ReadonlyMap<string, WordStage>;
}

/**
 * One word against the user's collection. A card beats "Biliyorum" (the word is being
 * studied). 'learned' = Öğrenildi or Kalıcı; 'studying' = a card at any earlier stage.
 */
export type DeckWordStatus = 'learned' | 'studying' | 'known' | 'new';

export function deckWordStatus(e: Pick<WordBankEntry, 'lemma_norm'>, idx: OwnedIndex): DeckWordStatus {
  const key = normalizeTerm(e.lemma_norm);
  const stage = idx.stage.get(key);
  if (stage !== undefined) return stage === 'learned' || stage === 'mastered' ? 'learned' : 'studying';
  return idx.known.has(key) ? 'known' : 'new';
}

export interface DeckProgress {
  total: number;
  learned: number;
  studying: number;
  known: number;
  /** Not in the collection and not known: what "Ekle" would add. */
  fresh: number;
}

export function deckProgress(words: readonly WordBankEntry[], idx: OwnedIndex): DeckProgress {
  const p: DeckProgress = { total: words.length, learned: 0, studying: 0, known: 0, fresh: 0 };
  for (const w of words) {
    const s = deckWordStatus(w, idx);
    if (s === 'new') p.fresh++;
    else p[s]++;
  }
  return p;
}

/** Share of the deck the user already knows (learned with cards or marked "Biliyorum"), 0..1. */
export function knownShare(p: DeckProgress): number {
  return p.total ? (p.learned + p.known) / p.total : 0;
}

/** The words "Ekle" adds: never one the user knows or already has a card for. */
export function wordsToAdd(words: readonly WordBankEntry[], idx: OwnedIndex): WordBankEntry[] {
  return words.filter((w) => deckWordStatus(w, idx) === 'new');
}

/** Words per CEFR level in a deck (levels with none are 0). */
export function levelSpread(words: readonly WordBankEntry[]): Record<CefrLevel, number> {
  const out = Object.fromEntries(CEFR.map((l) => [l, 0])) as Record<CefrLevel, number>;
  for (const w of words) out[w.cefr]++;
  return out;
}

/** Bank words per level for each content part of speech (the "Kelime türüne göre" bars). */
export function posLevelCounts(
  entries: readonly WordBankEntry[],
): Record<ContentPos, Record<CefrLevel, number>> {
  const zero = () => Object.fromEntries(CEFR.map((l) => [l, 0])) as Record<CefrLevel, number>;
  const out = {
    verb: zero(),
    adjective: zero(),
    noun: zero(),
    adverb: zero(),
  } satisfies Record<ContentPos, Record<CefrLevel, number>>;
  // Counted like the decks: each word in the reading taught first (firstLevels).
  const first = firstLevels(entries);
  const notLemma = nonLemmaVerbs(entries);
  const seen = new Set<string>();
  for (const e of entries) {
    if (
      !isPos(e.pos) ||
      AUXILIARY_FORMS.has(e.lemma_norm) ||
      isNonLemmaVerb(e, notLemma) ||
      !isFirstReading(e, first)
    )
      continue;
    const key = `${e.pos}|${e.lemma_norm}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out[e.pos][e.cefr]++;
  }
  return out;
}

// ------------------------------------------------------------------ what to suggest

/** A deck is "done" for suggestions when this share of it is known or in the collection. */
export const DONE_SHARE = 0.9;

function openShare(p: DeckProgress): number {
  return p.total ? p.fresh / p.total : 0;
}

/**
 * The highlighted deck for a learner at `level`: their level's verbs (they build sentences),
 * then adjectives, nouns, adverbs; then the same one level up. The first that still has more
 * than 1 - DONE_SHARE of its words open wins. Null when nothing at or one above the level is.
 */
export function featuredSpec(
  entries: readonly WordBankEntry[],
  idx: OwnedIndex,
  level: CefrLevel,
): SuggestedSpec | null {
  const x = levelRank(level);
  for (const r of [x, x + 1]) {
    const lv = CEFR[r];
    if (!lv) continue;
    for (const pos of CONTENT_POS) {
      const spec: SuggestedSpec = { kind: 'levelPos', level: lv, pos };
      const words = deckWords(entries, spec);
      if (words.length && openShare(deckProgress(words, idx)) > 1 - DONE_SHARE) return spec;
    }
  }
  return null;
}

/**
 * "Senin için": up to `n` level × part-of-speech decks around the learner's level (their level
 * first, then one above), skipping the featured one, empty decks and decks they mostly have.
 */
export function forYouSpecs(
  entries: readonly WordBankEntry[],
  idx: OwnedIndex,
  level: CefrLevel,
  exclude: SuggestedSpec | null,
  n = 2,
): { spec: SuggestedSpec; upLevel: boolean }[] {
  const x = levelRank(level);
  const skip = exclude ? suggestedKey(exclude) : '';
  const out: { spec: SuggestedSpec; upLevel: boolean }[] = [];
  // Alternate: one at the level, one above, so both show when there is room for two.
  const order: [number, ContentPos][] = [];
  for (const pos of CONTENT_POS) order.push([x, pos], [x + 1, pos]);
  const atLevel = order.filter(([r]) => r === x);
  const above = order.filter(([r]) => r === x + 1);
  const mixed: [number, ContentPos][] = [];
  for (let i = 0; i < CONTENT_POS.length; i++) mixed.push(atLevel[i]!, above[i]!);
  for (const [r, pos] of mixed) {
    if (out.length >= n) break;
    const lv = CEFR[r];
    if (!lv) continue;
    const spec: SuggestedSpec = { kind: 'levelPos', level: lv, pos };
    if (suggestedKey(spec) === skip) continue;
    const words = deckWords(entries, spec);
    if (!words.length || openShare(deckProgress(words, idx)) <= 1 - DONE_SHARE) continue;
    out.push({ spec, upLevel: r > x });
  }
  return out.sort((a, b) => Number(a.upLevel) - Number(b.upLevel));
}

/**
 * Lemmas listed under more than one part of speech ("go" is a verb and, in the lists, also a
 * noun). Not good as an example of a part of speech: "İsimler: go, take" reads as a mistake.
 */
export function multiPosLemmas(entries: readonly Pick<WordBankEntry, 'lemma_norm' | 'pos'>[]): Set<string> {
  const first = new Map<string, string>();
  const out = new Set<string>();
  for (const e of entries) {
    const seen = first.get(e.lemma_norm);
    if (seen === undefined) first.set(e.lemma_norm, e.pos);
    else if (seen !== e.pos) out.add(e.lemma_norm);
  }
  return out;
}
