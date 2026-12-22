// What the user typed or pasted into the one field of "Ekle" (decision 0092): a word or phrase
// to look up, a text to read, or a link to an article. Also the word and link helpers the share
// target uses (features/share/route.ts), so both read the same input the same way. Pure.
import { LIMITS, TYPED_TERM_MAX } from './limits';

/** Up to this many words is always a term (a word, or a phrase like "give up on"). */
export const MAX_TERM_WORDS = 3;
/** Up to this many words may still be a phrase ("once in a blue moon") when it is no sentence. */
export const MAX_PHRASE_WORDS = 6;
/** A link with at most this much other text is "a link with its title", not a passage. */
export const MAX_LINK_CAPTION_WORDS = 30;

export type AddInput =
  /** Nothing to work with: empty, or no letter in it. */
  | { kind: 'empty' }
  | { kind: 'word'; term: string }
  | { kind: 'text'; text: string; words: number }
  | { kind: 'link'; url: string };

/** Words = whitespace-separated tokens that contain a letter. */
export function countWords(s: string): number {
  return s.split(/\s+/).filter((w) => /\p{L}/u.test(w)).length;
}

const EDGE_PUNCT = /^[\s"'“”‘’«»`([{<.,;:!?…*_~|•–—-]+|[\s"'“”‘’«»`)\]}>.,;:!?…*_~|•–—-]+$/gu;

/** "“Serendipity.”" → "Serendipity": quotes and punctuation around a word go. */
export function cleanTerm(s: string): string {
  return s.replace(/\s+/g, ' ').replace(EDGE_PUNCT, '').trim().slice(0, LIMITS.term);
}

/** A complete http(s) address, normalised, or null. */
export function validUrl(s: string | null | undefined): string | null {
  const v = s?.trim();
  if (!v) return null;
  try {
    const u = new URL(v);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
  } catch {
    return null;
  }
}

const URL_RE = /\bhttps?:\/\/[^\s<>"'”“]+/i;

/** The first http(s) address inside a text, and the text without it. */
export function findLink(text: string): { url: string; rest: string } | null {
  const m = URL_RE.exec(text);
  // Trailing punctuation is part of the sentence, not of the address.
  const url = m ? validUrl(m[0].replace(/[.,;:!?)\]]+$/, '')) : null;
  if (!m || !url) return null;
  return { url, rest: `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}`.trim() };
}

const ADDRESS = /^(?:[a-z0-9-]+\.)+([a-z]{2,24})(?::\d+)?([/?#]\S*)?$/i;
const COMMON_TLD = /^(?:com|org|net|edu|gov|info|io|co|uk|us|tr|eu)$/i;

/** An address typed without https:// ("www.bbc.com", "bbc.com/news/1"), or null. */
function bareAddress(text: string): string | null {
  const m = ADDRESS.exec(text);
  if (!m || !(m[2] || /^www\./i.test(text) || COMMON_TLD.test(m[1]!))) return null;
  return validUrl(`https://${text}`);
}

/** Punctuation that only a sentence (or several) has. */
const isSentence = (s: string) => /[.!?]["'”’)]*$/.test(s) || /(?:[,;:!?]|[^.\s]\.)\s/.test(s);

function isTerm(text: string, words: number): boolean {
  if (text.length > TYPED_TERM_MAX) return false;
  if (words <= MAX_TERM_WORDS) return true;
  return words <= MAX_PHRASE_WORDS && !text.includes('\n') && !isSentence(text);
}

export function classifyAddInput(raw: string): AddInput {
  const text = raw.replace(/\r\n?/g, '\n').trim();
  const bare = bareAddress(text);
  if (bare) return { kind: 'link', url: bare };
  const link = findLink(text);
  if (link && countWords(link.rest) <= MAX_LINK_CAPTION_WORDS) return { kind: 'link', url: link.url };
  const words = countWords(text);
  if (words === 0) return { kind: 'empty' };
  if (!isTerm(text, words)) return { kind: 'text', text, words };
  const term = cleanTerm(text);
  return term ? { kind: 'word', term } : { kind: 'empty' };
}
