/**
 * Computes and applies the target extension version for a pull request.
 *
 * Reads `PR_TITLE` and `BASE_REF` (defaults to `origin/main`) from the
 * environment, compares the target version against `package.json`, and updates
 * `package.json` + `package-lock.json` via `npm version` when needed.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';

import { resolveTargetVersion } from './lib/versionBump';

/** Shape of the fields read from `package.json`. */
interface PackageJson {
  readonly version?: unknown;
}

/**
 * Extracts and validates the `version` string from parsed `package.json` JSON.
 *
 * @param raw - Raw JSON text.
 * @param source - Label used in error messages.
 * @returns The version string.
 */
function readVersionFromJson(raw: string, source: string): string {
  const parsed = JSON.parse(raw) as PackageJson;
  if (typeof parsed.version !== 'string' || parsed.version.length === 0) {
    throw new Error(`Missing "version" field in ${source}.`);
  }
  return parsed.version;
}

/**
 * Reads the version from a git ref's `package.json`.
 *
 * @param baseRef - Git ref (e.g. `origin/main`).
 * @returns Version string on the base ref.
 */
function readBaseVersion(baseRef: string): string {
  const raw = execFileSync('git', ['show', `${baseRef}:package.json`], {
    encoding: 'utf8',
  });
  return readVersionFromJson(raw, `${baseRef}:package.json`);
}

/**
 * Appends a key-value pair to `GITHUB_OUTPUT` when running inside GitHub Actions.
 *
 * @param key - Output variable name.
 * @param value - Output variable value.
 */
function setGithubOutput(key: string, value: string): void {
  const outputPath = process.env.GITHUB_OUTPUT;
  if (outputPath !== undefined && outputPath.length > 0) {
    appendFileSync(outputPath, `${key}=${value}\n`, 'utf8');
  }
}

/**
 * Entry point: resolves the target version and updates `package.json` and
 * `package-lock.json` if it differs from the current branch version.
 */
function main(): void {
  const prTitle = process.env.PR_TITLE ?? '';
  if (prTitle.trim().length === 0) {
    throw new Error('PR_TITLE environment variable is required.');
  }
  const baseRef = process.env.BASE_REF ?? 'origin/main';

  const baseVersion = readBaseVersion(baseRef);
  const currentVersion = readVersionFromJson(readFileSync('package.json', 'utf8'), 'package.json');
  const { targetVersion, kind } = resolveTargetVersion(baseVersion, prTitle);

  const changed = targetVersion !== currentVersion;
  if (changed) {
    const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    execFileSync(npmCommand, ['version', targetVersion, '--no-git-tag-version'], {
      stdio: 'inherit',
    });
  }

  console.log(
    `Base (${baseRef}): ${baseVersion} | Current: ${currentVersion} | Target (${kind}): ${targetVersion} | Changed: ${String(changed)}`,
  );
  setGithubOutput('version', targetVersion);
  setGithubOutput('changed', String(changed));
}

main();
