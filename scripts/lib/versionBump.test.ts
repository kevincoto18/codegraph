import { describe, expect, it } from 'vitest';

import { computeNextVersion, parsePrTitle, parseSemver, resolveTargetVersion } from './versionBump';

describe('parsePrTitle', () => {
  it('recognizes major feature prefixes with and without scope', () => {
    expect(parsePrTitle('major: interfaces and implementations')).toEqual({
      prefix: 'major',
      kind: 'major',
    });
    expect(parsePrTitle('MAJOR(java): class diagram export')).toEqual({
      prefix: 'major',
      kind: 'major',
    });
  });

  it('recognizes minor and fix prefixes', () => {
    expect(parsePrTitle('minor: improve hover card')).toEqual({
      prefix: 'minor',
      kind: 'minor',
    });
    expect(parsePrTitle('fix(python): handle relative import')).toEqual({
      prefix: 'fix',
      kind: 'minor',
    });
  });

  it('recognizes breaking and no-bump prefixes', () => {
    expect(parsePrTitle('breaking: v1 release')).toEqual({
      prefix: 'breaking',
      kind: 'breaking',
    });
    for (const prefix of ['chore', 'docs', 'ci', 'skip']) {
      expect(parsePrTitle(`${prefix}: update workflow`)).toEqual({
        prefix,
        kind: 'none',
      });
    }
  });

  it('rejects missing, unknown, or empty-subject prefixes', () => {
    expect(() => parsePrTitle('Add some feature')).toThrow(/Invalid PR title/);
    expect(() => parsePrTitle('feat: something')).toThrow(/Unknown PR prefix/);
    expect(() => parsePrTitle('minor:   ')).toThrow(/Invalid PR title/);
    expect(() => parsePrTitle('minor:no-space')).toThrow(/Invalid PR title/);
  });
});

describe('parseSemver', () => {
  it('parses valid X.Y.Z versions', () => {
    expect(parseSemver('0.2.1')).toEqual({ major: 0, minor: 2, patch: 1 });
    expect(parseSemver(' 1.10.0 ')).toEqual({ major: 1, minor: 10, patch: 0 });
  });

  it('rejects invalid versions', () => {
    expect(() => parseSemver('v0.2.1')).toThrow(/Invalid semver/);
    expect(() => parseSemver('0.2.1-beta.1')).toThrow(/Invalid semver/);
    expect(() => parseSemver('0.2')).toThrow(/Invalid semver/);
  });
});

describe('computeNextVersion', () => {
  it('computes 0.X.0 for major, 0.0.X for minor, and keeps base for none', () => {
    expect(computeNextVersion('0.2.1', 'major')).toBe('0.3.0');
    expect(computeNextVersion('0.2.1', 'minor')).toBe('0.2.2');
    expect(computeNextVersion('0.2.1', 'none')).toBe('0.2.1');
    expect(computeNextVersion('0.2.1', 'breaking')).toBe('1.0.0');
  });
});

describe('resolveTargetVersion', () => {
  it('stays idempotent when computed from main', () => {
    expect(resolveTargetVersion('0.2.1', 'minor(webview): fix zoom').targetVersion).toBe('0.2.2');
    expect(resolveTargetVersion('0.2.1', 'major: interfaces').targetVersion).toBe('0.3.0');
    expect(resolveTargetVersion('0.2.1', 'chore: ci').targetVersion).toBe('0.2.1');
  });
});
