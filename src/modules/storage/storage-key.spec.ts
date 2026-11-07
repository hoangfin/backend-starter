import { InvalidStorageKeyException } from './storage.exception.js';
import { StorageKey } from './storage-key.js';

const loneHighSurrogate = String.fromCharCode(0xd800);
const loneLowSurrogate = String.fromCharCode(0xdc00);
const del = String.fromCharCode(0x7f);
const nextLine = String.fromCharCode(0x85);

interface InvalidKeyCase {
  scenario: string;
  params: string;
  expected: string;
}

const invalidKeyCases: Array<InvalidKeyCase> = [
  {
    scenario: 'an empty key',
    params: '',
    expected: 'it is empty',
  },
  {
    scenario: 'a key over 1024 bytes',
    params: 'k'.repeat(1025),
    expected: 'longer than 1024 bytes',
  },
  {
    scenario: 'a key over 1024 bytes in multibyte characters',
    params: 'é'.repeat(513),
    expected: 'longer than 1024 bytes',
  },
  {
    scenario: 'a key with a lone high surrogate',
    params: `public/a${loneHighSurrogate}.png`,
    expected: 'not well-formed Unicode',
  },
  {
    scenario: 'a key with a lone low surrogate',
    params: `public/a${loneLowSurrogate}.png`,
    expected: 'not well-formed Unicode',
  },
  {
    scenario: 'a key with a newline',
    params: 'public/a\nb.txt',
    expected: 'control character',
  },
  {
    scenario: 'a key with a NUL character',
    params: `public/a${String.fromCharCode(0)}b.txt`,
    expected: 'control character',
  },
  {
    scenario: 'a key with a DEL character',
    params: `public/a${del}b.txt`,
    expected: 'control character',
  },
  {
    scenario: 'a key with a C1 control character',
    params: `public/a${nextLine}b.txt`,
    expected: 'control character',
  },
  {
    scenario: 'a key with a leading slash',
    params: '/public/a.txt',
    expected: 'path segment',
  },
  {
    scenario: 'a key with a trailing slash',
    params: 'public/',
    expected: 'path segment',
  },
  {
    scenario: 'a key with an empty segment',
    params: 'public//a.txt',
    expected: 'path segment',
  },
  {
    scenario: 'a key with a "." segment',
    params: 'public/./a.txt',
    expected: 'path segment',
  },
  {
    scenario: 'a key with a ".." segment',
    params: 'public/../private/a.txt',
    expected: 'path segment',
  },
];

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

  it.each(invalidKeyCases)('rejects $scenario', ({ params, expected }) => {
    expect(() => StorageKey.parse(params)).toThrow(InvalidStorageKeyException);
    expect(() => StorageKey.parse(params)).toThrow(expected);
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
