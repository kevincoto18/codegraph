import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { beforeAll, describe, expect, it } from 'vitest';

import { GraphService } from '../src/extension/graphService';
import type { Evaluation, Expected } from './lib/graphQuality';
import { evaluateGraph, precisionOf, recallOf } from './lib/graphQuality';
import { FileSystemReader, quietLogger } from './lib/readers';

/** Lowest recall each showcase may reach; raise it whenever the analyzer improves. */
interface RecallFloor {
  /** Showcase folder name under `samples/`. */
  readonly sample: string;
  readonly functions: number;
  readonly imports: number;
  readonly calls: number;
}

/** Current quality of every showcase (see each sample's README and `just eval-all`). */
const FLOORS: readonly RecallFloor[] = [
  { sample: 'python-showcase', functions: 1, imports: 1, calls: 0.99 },
  { sample: 'typescript-showcase', functions: 0.9, imports: 0.97, calls: 0.29 },
  { sample: 'java-showcase', functions: 1, imports: 0.77, calls: 0.72 },
  { sample: 'csharp-showcase', functions: 1, imports: 0.45, calls: 0.61 },
  { sample: 'go-showcase', functions: 1, imports: 0.53, calls: 0.68 },
];

/**
 * Analyzes a showcase sample and compares its graph with `expected.json`.
 *
 * @param sample - Folder name under `samples/`.
 * @returns The evaluation of the graph.
 */
const evaluateSample = async (sample: string): Promise<Evaluation> => {
  const folder = resolve('samples', sample);
  const expected = JSON.parse(await readFile(join(folder, 'expected.json'), 'utf8')) as Expected;
  const service = new GraphService(new FileSystemReader(folder), quietLogger);
  const snapshot = await service.initialize();
  await service.dispose();
  return evaluateGraph(expected, snapshot);
};

describe.each(FLOORS)('graph quality of samples/$sample', (floor) => {
  let evaluation: Evaluation;

  beforeAll(async () => {
    evaluation = await evaluateSample(floor.sample);
  }, 60_000);

  it('never reports a function, import or call that does not exist', () => {
    expect(evaluation.functions.extra).toEqual([]);
    expect(evaluation.duplicates).toEqual([]);
    expect(evaluation.imports.extra).toEqual([]);
    expect(evaluation.calls.extra).toEqual([]);
    expect(precisionOf(evaluation.calls)).toBe(1);
  });

  it('keeps recall at least at the current level', () => {
    expect(recallOf(evaluation.functions)).toBeGreaterThanOrEqual(floor.functions);
    expect(recallOf(evaluation.imports)).toBeGreaterThanOrEqual(floor.imports);
    expect(recallOf(evaluation.calls)).toBeGreaterThanOrEqual(floor.calls);
  });
});
