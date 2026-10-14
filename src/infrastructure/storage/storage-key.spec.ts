import { InvalidStorageKeyException } from './exceptions/invalid-storage-key.exception.js';
import { StorageKey } from './storage-key.js';

const loneHighSurrogate = String.fromCharCode(0xd800);
const loneLowSurrogate = String.fromCharCode(0xdc00);
const del = String.fromCharCode(0x7f);
const nextLine = String.fromCharCode(0x85);

describe('StorageKey', () => {
  it('keeps a valid key as it is', () => {
    expect(StorageKey.parse('public/avatars/user-1.png').value).toBe('public/avatars/user-1.png');
  });

  it('accepts a key of exactly 1024 bytes', () => {
    const key = `public/${'k'.repeat(1017)}`;

    expect(StorageKey.parse(key).value).toBe(key);
  });

  it('normalizes a key to its composed Unicode form', () => {
    const composed = 'public/café.png'.normalize('NFC');
    const decomposed = composed.normalize('NFD');

    expect(decomposed).not.toBe(composed);
    expect(StorageKey.parse(decomposed).value).toBe(composed);
  });

  it.each([
    ['an empty key', '', 'it is empty'],
    ['a key over 1024 bytes', 'k'.repeat(1025), 'longer than 1024 bytes'],
    ['a key over 1024 bytes in multibyte characters', 'é'.repeat(513), 'longer than 1024 bytes'],
    [
      'a key with a lone high surrogate',
      `public/a${loneHighSurrogate}.png`,
      'not well-formed Unicode',
    ],
    [
      'a key with a lone low surrogate',
      `public/a${loneLowSurrogate}.png`,
      'not well-formed Unicode',
    ],
    ['a key with a newline', 'public/a\nb.txt', 'control character'],
    ['a key with a NUL character', `public/a${String.fromCharCode(0)}b.txt`, 'control character'],
    ['a key with a DEL character', `public/a${del}b.txt`, 'control character'],
    ['a key with a C1 control character', `public/a${nextLine}b.txt`, 'control character'],
    ['a key with a leading slash', '/public/a.txt', 'path segment'],
    ['a key with a trailing slash', 'public/', 'path segment'],
    ['a key with an empty segment', 'public//a.txt', 'path segment'],
    ['a key with a "." segment', 'public/./a.txt', 'path segment'],
    ['a key with a ".." segment', 'public/../private/a.txt', 'path segment'],
  ])('rejects %s', (_, key, reason) => {
    expect(() => StorageKey.parse(key)).toThrow(InvalidStorageKeyException);
    expect(() => StorageKey.parse(key)).toThrow(reason);
  });

  it('accepts a key with a valid surrogate pair', () => {
    const key = `public/${String.fromCodePoint(0x1f600)}.png`;

    expect(StorageKey.parse(key).value).toBe(key);
  });

  it('is public only under the public prefix, including its slash', () => {
    expect(StorageKey.parse('public/a.png').isPublic).toBe(true);
    expect(StorageKey.parse('private/a.png').isPublic).toBe(false);
    expect(StorageKey.parse('publicity/a.png').isPublic).toBe(false);
  });

  it('encodes each segment for a URL path but keeps its slashes', () => {
    expect(StorageKey.parse('public/my photos/a#1?.png').toUrlPath()).toBe(
      'public/my%20photos/a%231%3F.png',
    );
  });

  it('encodes percent signs and non-ASCII characters', () => {
    expect(StorageKey.parse('public/100%/café.png').toUrlPath()).toBe(
      'public/100%25/caf%C3%A9.png',
    );
  });
});
