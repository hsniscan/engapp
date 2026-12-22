import { describe, expect, it } from 'vitest';
import { classifyAddInput } from './addInput';

const kind = (s: string) => classifyAddInput(s).kind;

describe('classifyAddInput', () => {
  it('nothing, or nothing with a letter, is empty', () => {
    for (const s of ['', '  \n ', '123', '?!', '“”']) expect(classifyAddInput(s)).toEqual({ kind: 'empty' });
  });

  it('a word or a short phrase is a term, without the marks around it', () => {
    expect(classifyAddInput(' reluctant ')).toEqual({ kind: 'word', term: 'reluctant' });
    expect(classifyAddInput('“Serendipity.”')).toEqual({ kind: 'word', term: 'Serendipity' });
    expect(classifyAddInput('give  up on')).toEqual({ kind: 'word', term: 'give up on' });
    expect(classifyAddInput('look\nafter')).toEqual({ kind: 'word', term: 'look after' });
    expect(classifyAddInput("don't")).toEqual({ kind: 'word', term: "don't" });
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
