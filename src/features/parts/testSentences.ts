// Three analysed sentences for the tests of "Cümle yapısı".
import type { StudySentence } from '@/data';
import { type PartWords, placeParts } from '@/domain/sentenceParts';

const make = (key: string, en: string, tr: string, words: PartWords[]): StudySentence => ({
  key,
  en,
  tr,
  parts: placeParts(en, tr, words)!,
  source: 'card',
  label: key,
  noteId: null,
});

export const TEST_SENTENCES: StudySentence[] = [
  make('door', 'Thomas quietly opened the heavy door.', 'Thomas ağır kapıyı sessizce açtı.', [
    { role: 's', en: ['Thomas'], tr: ['Thomas'] },
    { role: 'z', en: ['quietly'], tr: ['sessizce'] },
    { role: 'v', en: ['opened'], tr: ['açtı'] },
    { role: 'o', en: ['the heavy door'], tr: ['ağır kapıyı'] },
  ]),
  make('talk', 'They talked, and she left.', 'Konuştular ve o gitti.', [
    { role: 's', en: ['They'], tr: [] },
    { role: 'v', en: ['talked'], tr: ['Konuştular'] },
    { role: 's', en: ['she'], tr: ['o'] },
    { role: 'v', en: ['left'], tr: ['gitti'] },
  ]),
];
