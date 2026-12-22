// "Paylaş → Engapp" (v0.4 İP6, docs/decisions/0034-share-target.md): where shared text goes.
// Pure: used by the /share page for both the Android share intent and the PWA's Web Share
// Target, which arrive as /share?text=…&title=…&url=….
//
//   ≤ 3 words           → card preview for that term (/add?term=…)
//   a link (+ a title)  → the article through fetch-article (v0.5, decision 0044); the
//                          title only when that fails
//   longer text         → word extraction preview, with the text as the source of the sentences
import {
  cleanTerm,
  countWords,
  findLink,
  MAX_LINK_CAPTION_WORDS,
  MAX_TERM_WORDS,
  validUrl,
} from '@/domain/addInput';
import { LIMITS } from '@/domain/limits';

export { cleanTerm, countWords, MAX_TERM_WORDS };

/** Same bound as one text import (src/features/import/shared.ts MAX_IMPORT_CHARS). */
export const MAX_SHARED_CHARS = 300_000;
export interface SharedInput {
  text?: string | null;
  title?: string | null;
  url?: string | null;
}

export type ShareRoute =
  | { kind: 'empty' }
  | { kind: 'term'; term: string }
  | { kind: 'text'; text: string; title: string | null }
  | { kind: 'link'; url: string; title: string | null };

const clean = (s: string | null | undefined) => (s ?? '').replace(/\r\n?/g, '\n').trim();

export function routeShared(input: SharedInput): ShareRoute {
  const text = clean(input.text).slice(0, MAX_SHARED_CHARS);
  const title = clean(input.title).replace(/\s+/g, ' ').slice(0, LIMITS.source_title) || null;

  let url = validUrl(input.url);
  let rest = text;
  if (!url) {
    const found = findLink(text);
    if (found) ({ url, rest } = found);
  }
  rest = rest.replace(/^[\s\-–—|:•]+|[\s\-–—|:•]+$/g, '').trim();

  if (url) {
    // A long passage that happens to contain a link is still text to learn from.
    if (countWords(rest) > MAX_LINK_CAPTION_WORDS) return { kind: 'text', text: rest, title };
    return { kind: 'link', url, title: title ?? (rest ? rest.replace(/\s+/g, ' ') : null) };
  }

  // Some apps put the selection in the subject only.
  const body = rest || title || '';
  const words = countWords(body);
  if (words === 0) return { kind: 'empty' };
  if (words <= MAX_TERM_WORDS) {
    // From the text as it came: `rest` has lost the hyphen of "-ness".
    const term = cleanTerm(rest ? text : body);
    return term ? { kind: 'term', term } : { kind: 'empty' };
  }
  return { kind: 'text', text: body, title: rest ? title : null };
}

/** The in-app address for a share (Android intent → router). */
export function shareHref(p: { text?: string | null; title?: string | null }): string {
  const q = new URLSearchParams();
  const text = clean(p.text).slice(0, MAX_SHARED_CHARS);
  const title = clean(p.title);
  if (text) q.set('text', text);
  if (title) q.set('title', title);
  const s = q.toString();
  return s ? `/share?${s}` : '/share';
}
