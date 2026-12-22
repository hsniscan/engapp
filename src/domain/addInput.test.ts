import { describe, expect, it } from 'vitest';
import { classifyAddInput, cleanTerm } from './addInput';

const kind = (s: string) => classifyAddInput(s).kind;

describe('classifyAddInput', () => {
  it('nothing, or nothing with a letter, is empty', () => {
    for (const s of ['', '  \n ', '123', '?!', '“”']) expect(classifyAddInput(s)).toEqual({ kind: 'empty' });
  });

  it('a word or a short phrase is a term, without the marks around it', () => {
    expect(classifyAddInput(' reluctant ')).toEqual({ kind: 'word', term: 'reluctant' });
    expect(classifyAddInput('“Serendipity.”')).toEqual({ kind: 'word', term: 'Serendipity' });
    expect(classifyAddInput('give  up on')).toEqual({ kind: 'word', term: 'give up on' });
    expect(classifyAddInput("don't")).toEqual({ kind: 'word', term: "don't" });
  });

  it('a prefix or suffix keeps its hyphen; dashes around anything else go', () => {
    expect(classifyAddInput('-ness')).toEqual({ kind: 'word', term: '-ness' });
    expect(classifyAddInput(' “un-” ')).toEqual({ kind: 'word', term: 'un-' });
    expect(classifyAddInput('un-.')).toEqual({ kind: 'word', term: 'un-' });
    expect(cleanTerm('- apple')).toBe('apple');
    expect(cleanTerm('--apple--')).toBe('apple');
    expect(cleanTerm('apple—')).toBe('apple');
    expect(cleanTerm('-give up-')).toBe('give up');
  });

  it('several lines are never one term', () => {
    expect(classifyAddInput('apple\nbread')).toEqual({ kind: 'text', text: 'apple\nbread', words: 2 });
    expect(classifyAddInput('apple\r\nbread\r\nchair')).toEqual({
      kind: 'text',
      text: 'apple\nbread\nchair',
      words: 3,
    });
    // The line end after one word is no second line.
    expect(classifyAddInput('apple\n')).toEqual({ kind: 'word', term: 'apple' });
  });

  it('lines of a word and its meaning are a word list', () => {
    const list = 'give up - vazgeçmek\n\nbank;kıyı\nreluctant = isteksiz';
    expect(classifyAddInput(list)).toEqual({ kind: 'list', text: list, count: 3 });
    expect(kind('apple\telma\nbread\tekmek')).toBe('list');
    // One line without a meaning, a sentence before the dash, or a single line: no list.
    expect(kind('give up - vazgeçmek\nbank')).toBe('text');
    expect(kind('He came home late - as always\nShe had already left - of course')).toBe('text');
    expect(kind('Yes, I know\nNo, you do not')).toBe('text');
  });

  it('an idiom of up to six words is still a term', () => {
    expect(kind('once in a blue moon')).toBe('word');
    expect(kind('the ball is in your court')).toBe('word');
    expect(kind('not only ... but also')).toBe('word');
  });

  it('a sentence, several lines or more than six words is a text', () => {
    expect(classifyAddInput('She was reluctant to leave.')).toEqual({
      kind: 'text',
      text: 'She was reluctant to leave.',
      words: 5,
    });
    expect(kind('Wait, are you coming')).toBe('text');
    expect(kind('It rained. We stayed home')).toBe('text');
    expect(kind('one two\nthree four')).toBe('text');
    expect(kind('the ball is in your court now')).toBe('text');
  });

  it('keeps the whole text, with one kind of line end', () => {
    const body = `${'The morning was quiet and cold. '.repeat(2000)}\r\n\r\nThe end.`;
    const r = classifyAddInput(body);
    expect(r).toMatchObject({ kind: 'text', words: 12_002 });
    expect(r.kind === 'text' && r.text.endsWith('\n\nThe end.')).toBe(true);
  });

  it('an address is a link, with or without https://', () => {
    expect(classifyAddInput('https://www.bbc.com/news/1')).toEqual({
      kind: 'link',
      url: 'https://www.bbc.com/news/1',
    });
    expect(classifyAddInput('bbc.com/news/1')).toEqual({ kind: 'link', url: 'https://bbc.com/news/1' });
    expect(kind('www.example.museum')).toBe('link');
    expect(kind('example.com')).toBe('link');
    expect(classifyAddInput('A quiet morning: https://a.com/x.')).toEqual({
      kind: 'link',
      url: 'https://a.com/x',
    });
  });

  it('dots and slashes inside words do not make a link', () => {
    for (const s of ['and/or', 'a.m./p.m.', 'e.g.', 'Mr.Smith', 'javascript:alert(1)'])
      expect(kind(s)).toBe('word');
  });

  it('a passage that only mentions a link stays a text', () => {
    expect(kind(`${'word '.repeat(40)}https://a.com/x`)).toBe('text');
  });
});
