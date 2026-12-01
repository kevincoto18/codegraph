/**
 * Pure semver bump logic driven by pull request titles.
 *
 * @remarks Computed from the current version on `main`, so repeated pushes to
 * the same PR never double-bump and editing the PR title adjusts cleanly.
 */

/** Kind of version bump requested by a PR title. */
export type BumpKind = 'breaking' | 'major' | 'minor' | 'none';

/** Parsed prefix and bump kind extracted from a PR title. */
export interface ParsedPrTitle {
  /** Normalized prefix token before optional scope and colon (e.g. `major`, `fix`). */
  readonly prefix: string;
  /** Bump kind mapped from the prefix. */
  readonly kind: BumpKind;
}

/** Semantic version components (`major.minor.patch`). */
export interface SemverVersion {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
}

/** Allowed prefixes mapped to their bump kind. */
const PREFIX_MAP: Readonly<Record<string, BumpKind>> = {
  breaking: 'breaking',
  major: 'major',
  minor: 'minor',
  fix: 'minor',
  chore: 'none',
  docs: 'none',
  ci: 'none',
  skip: 'none',
};

/** Matches `<prefix>(optional-scope): <subject>` at the start of a PR title. */
const TITLE_PREFIX_RE = /^([a-zA-Z]+)(?:\([^)\r\n]+\))?:\s+\S/;

/** Matches strict `X.Y.Z` semver strings without prerelease or build metadata. */
const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

/** Human-readable list of valid PR title prefixes for error messages. */
export const VALID_PR_PREFIXES =
  'major:, minor:, fix:, breaking:, chore:, docs:, ci:, skip: (optional scope like minor(python): is allowed)';

/**
 * Parses a pull request title and determines its version bump kind.
 *
 * @param title - Pull request title.
 * @returns The matched prefix and bump kind.
 * @throws Error if the title does not start with a recognized prefix.
 */
export function parsePrTitle(title: string): ParsedPrTitle {
  const trimmed = title.trim();
  const match = TITLE_PREFIX_RE.exec(trimmed);
  if (match === null) {
    throw new Error(
      `Invalid PR title "${trimmed}". Start the title with one of: ${VALID_PR_PREFIXES}.`,
    );
  }
  const rawPrefix = match[1];
  if (rawPrefix === undefined) {
    throw new Error(`Invalid PR title "${trimmed}".`);
  }
  const prefix = rawPrefix.toLowerCase();
  const kind = PREFIX_MAP[prefix];
  if (kind === undefined) {
    throw new Error(`Unknown PR prefix "${rawPrefix}:". Use one of: ${VALID_PR_PREFIXES}.`);
  }
  return { prefix, kind };
}

/**
 * Parses a strict `X.Y.Z` version string into numeric components.
 *
 * @param version - Version string from `package.json`.
 * @returns Parsed major, minor and patch numbers.
 * @throws Error if the string is not a valid `X.Y.Z` version.
 */
export function parseSemver(version: string): SemverVersion {
  const match = SEMVER_RE.exec(version.trim());
  if (match === null) {
    throw new Error(`Invalid semver version "${version}". Expected "X.Y.Z".`);
  }
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  };
}

/**
 * Computes the next version string from a base version and bump kind.
 *
 * @param baseVersion - Current version on `main` (e.g. `0.2.1`).
 * @param kind - Bump kind derived from the PR title.
 * @returns The target `X.Y.Z` version string.
 */
export function computeNextVersion(baseVersion: string, kind: BumpKind): string {
  const parsed = parseSemver(baseVersion);
  switch (kind) {
    case 'none':
      return `${String(parsed.major)}.${String(parsed.minor)}.${String(parsed.patch)}`;
    case 'minor':
      return `${String(parsed.major)}.${String(parsed.minor)}.${String(parsed.patch + 1)}`;
    case 'major':
      return `${String(parsed.major)}.${String(parsed.minor + 1)}.0`;
    case 'breaking':
      return `${String(parsed.major + 1)}.0.0`;
  }
}

/**
 * Resolves the target version for a PR given the base version on `main` and
 * the PR title.
 *
 * @param baseVersion - Version currently in `origin/main:package.json`.
 * @param prTitle - Pull request title.
 * @returns The target version string and bump kind.
 */
export function resolveTargetVersion(
  baseVersion: string,
  prTitle: string,
): { readonly targetVersion: string; readonly kind: BumpKind; readonly prefix: string } {
  const { prefix, kind } = parsePrTitle(prTitle);
  return {
    targetVersion: computeNextVersion(baseVersion, kind),
    kind,
    prefix,
  };
}
