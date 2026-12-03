import { describe, expect, it } from 'vitest';

import type { GraphSnapshot } from '../../shared';
import { IncrementalLinker } from './incrementalLinker';
import { linkGraph } from './linker';
import { parseSource } from './parser';
import type { ParsedFile } from './types';

/**
 * Parses a workspace.
 *
 * @param sources - File contents by path.
 * @returns The parsed files.
 */
function parseAll(sources: Readonly<Record<string, string>>): ParsedFile[] {
  return Object.entries(sources).map(([path, content]) => parseSource(path, content));
}

/**
 * Lists the call edges of a graph as `source -> target`.
 *
 * @param snapshot - Graph.
 * @returns Sorted pairs.
 */
function calls(snapshot: Pick<GraphSnapshot, 'edges'>): string[] {
  return snapshot.edges
    .filter((edge) => edge.kind === 'call')
    .map((edge) => `${edge.source} -> ${edge.target}`)
    .sort();
}

/**
 * Parses and links a workspace.
 *
 * @param sources - File contents by path.
 * @returns The call edges.
 */
function link(sources: Readonly<Record<string, string>>): string[] {
  return calls(linkGraph(parseAll(sources), 1));
}

/**
 * Call edges that leave one function or file.
 *
 * @param edges - Call edges.
 * @param source - Id of the caller.
 * @returns Ids of the callees.
 */
function from(edges: readonly string[], source: string): string[] {
  return edges
    .filter((edge) => edge.startsWith(`${source} -> `))
    .map((edge) => edge.slice(source.length + 4));
}

describe('TypeScript calls resolved with types', () => {
  const edges = link({
    'src/repo.ts': [
      'export interface Repo { save(order: Order): string; readonly name: string; }',
      'export class Order { total(): number { return 1; } }',
      'export class SqlRepo implements Repo {',
      '  readonly name = "sql";',
      '  constructor(readonly url: string) {}',
      '  save(order: Order): string { order.total(); return this.url; }',
      '  open(): Session { return new Session(); }',
      '}',
      'export class CachedRepo extends SqlRepo { override save(order: Order): string { return super.save(order); } }',
      'export class Session { begin(): this { return this; } close(): void {} }',
    ].join('\n'),
    'src/service.ts': [
      "import { Order, SqlRepo } from './repo';",
      "import type { Repo } from './repo';",
      'export class Service {',
      '  constructor(private readonly repo: Repo, private readonly sql: SqlRepo) {}',
      '  place(): void {',
      '    const order = new Order();',
      '    this.repo.save(order);',
      '    this.sql.open().begin().close();',
      '    const items: Order[] = [];',
      '    for (const item of items) { item.total(); }',
      '    items.forEach((each) => each.total());',
      '  }',
      '}',
      'export function make(url: string): Service {',
      '  const sql = new SqlRepo(url);',
      '  return new Service(sql, sql);',
      '}',
    ].join('\n'),
  });

  it('follows parameters, fields, locals, return types and chained calls', () => {
    expect(from(edges, 'src/service.ts#Service.place')).toEqual(
      expect.arrayContaining([
        'src/repo.ts#SqlRepo.open',
        'src/repo.ts#Session.begin',
        'src/repo.ts#Session.close',
        'src/repo.ts#Order.total',
      ]),
    );
  });

  it('points a call through an interface to the interface and every implementation', () => {
    expect(from(edges, 'src/service.ts#Service.place')).toEqual(
      expect.arrayContaining([
        'src/repo.ts#Repo.save',
        'src/repo.ts#SqlRepo.save',
        'src/repo.ts#CachedRepo.save',
      ]),
    );
  });

  it('runs declared constructors, also through `super`, and never the override for `super.m()`', () => {
    expect(from(edges, 'src/service.ts#make')).toEqual([
      'src/repo.ts#SqlRepo.constructor',
      'src/service.ts#Service.constructor',
    ]);
    expect(from(edges, 'src/repo.ts#CachedRepo.save')).toEqual(['src/repo.ts#SqlRepo.save']);
    // `new Order()` runs no declared constructor.
    expect(edges.some((edge) => edge.endsWith('Order.constructor'))).toBe(false);
  });
});

describe('TypeScript calls through modules', () => {
  const edges = link({
    'src/text.ts': [
      'export function slugify(value: string): string { return value; }',
      'export default function truncate(value: string): string { return value; }',
    ].join('\n'),
    'src/timing.ts': 'export function timed(): void {}',
    'src/index.ts': [
      "export * from './text';",
      "export { default as cut, slugify as slug } from './text';",
      "export * as timing from './timing';",
    ].join('\n'),
    'src/app.ts': [
      "import { slugify, cut, slug, timing } from './index';",
      'export async function main(): Promise<void> {',
      '  slugify("a"); cut("b"); slug("c"); timing.timed();',
      "  const { timed } = await import('./timing');",
      '  timed();',
      '}',
    ].join('\n'),
    'lib/legacy.js': [
      "const text = require('../src/text');",
      'module.exports = { run() { return text.slugify("x"); } };',
    ].join('\n'),
  });

  it('follows `export *`, aliased, default and namespace re-exports', () => {
    expect(from(edges, 'src/app.ts#main')).toEqual([
      'src/text.ts#slugify',
      'src/text.ts#truncate',
      'src/timing.ts#timed',
    ]);
  });

  it('resolves CommonJS requires', () => {
    expect(from(edges, 'lib/legacy.js#run')).toEqual(['src/text.ts#slugify']);
  });
});

describe('TypeScript references, getters and indirect calls', () => {
  const edges = link({
    'src/app.tsx': [
      'function parse(raw: string): number { return Number(raw); }',
      'function log(): void {}',
      'export function timed(target: unknown): unknown { return target; }',
      'export class Box {',
      '  get size(): number { return this.measure(); }',
      '  set size(value: number) { this.reset(); }',
      '  measure(): number { return 1; }',
      '  reset(): void {}',
      '  @timed run(items: string[]): number[] { this.size; return items.map(parse); }',
      '  later(): void { setTimeout(this.reset.bind(this)); }',
      '}',
      'export const handlers = { create() { return new Box().size; }, remove: () => log() };',
      'export const router = { routes: [handlers.create] };',
      'export function Header(): null { return null; }',
      'export function Page(): unknown { return <section><Header /></section>; }',
    ].join('\n'),
  });

  it('records functions passed as values and decorators', () => {
    expect(from(edges, 'src/app.tsx#Box.run')).toEqual([
      'src/app.tsx#Box.size',
      'src/app.tsx#parse',
      'src/app.tsx#timed',
    ]);
    expect(from(edges, 'src/app.tsx')).toEqual(['src/app.tsx#handlers.create']);
    expect(from(edges, 'src/app.tsx#Box.later')).toEqual(['src/app.tsx#Box.reset']);
  });

  it('runs getters when read and merges setters into them', () => {
    expect(from(edges, 'src/app.tsx#handlers.create')).toEqual(['src/app.tsx#Box.size']);
    expect(from(edges, 'src/app.tsx#Box.size')).toEqual([
      'src/app.tsx#Box.measure',
      'src/app.tsx#Box.reset',
    ]);
  });

  it('calls methods of object-literal constants and JSX components', () => {
    expect(from(edges, 'src/app.tsx#handlers.remove')).toEqual(['src/app.tsx#log']);
    expect(from(edges, 'src/app.tsx#Page')).toEqual(['src/app.tsx#Header']);
  });
});

describe('TypeScript callbacks and generics', () => {
  const edges = link({
    'src/model.ts': [
      'export class Item { price(): number { return 1; } }',
      'export class Registry<T> {',
      '  private readonly items = new Map<string, T>();',
      '  find(key: string): T | undefined { return this.items.get(key); }',
      '  each(visit: (item: T) => void): void {}',
      '}',
      'export abstract class Base<TItem extends Item> {',
      '  constructor(protected readonly item: TItem) {}',
      '}',
      'export class Special extends Item { discount(): number { return 2; } }',
      'export class Holder extends Base<Special> {',
      '  run(): void { this.item.discount(); }',
      '}',
      'export function withItem(work: (item: Item) => void): void {}',
    ].join('\n'),
    'src/use.ts': [
      "import { Item, Registry, withItem } from './model';",
      'export function use(registry: Registry<Item>): void {',
      '  registry.find("a")?.price();',
      '  registry.each((each) => each.price());',
      '  withItem((item) => item.price());',
      '  const byName = new Map<string, Item>();',
      '  byName.get("b")?.price();',
      '}',
    ].join('\n'),
  });

  it('types callback parameters from the callee signature', () => {
    expect(from(edges, 'src/use.ts#use')).toEqual([
      'src/model.ts#Item.price',
      'src/model.ts#Registry.each',
      'src/model.ts#Registry.find',
      'src/model.ts#withItem',
    ]);
  });

  it('binds type parameters to type arguments, also through `extends Base<T>`', () => {
    expect(from(edges, 'src/model.ts#Holder.run')).toEqual(['src/model.ts#Special.discount']);
  });
});

describe('TypeScript precision', () => {
  const edges = link({
    'src/a.ts': [
      'export function helper(): void {}',
      'export function get(): void {}',
      'export class Cache {',
      '  private readonly map = new Map<string, string>();',
      '  read(): void {',
      '    this.map.get("x");',
      '    const helper = (): void => {};',
      '    helper();',
      '    unknownThing.helper();',
      '    [1, 2].forEach((n) => n.toFixed());',
      '  }',
      '}',
    ].join('\n'),
  });

  it('never resolves built-in methods, shadowed names or unknown receivers', () => {
    expect(from(edges, 'src/a.ts#Cache.read')).toEqual([]);
  });
});

describe('TypeScript incremental linking', () => {
  const base: Record<string, string> = {
    'src/port.ts': 'export interface Port { send(): void; }',
    'src/a.ts':
      'import type { Port } from "./port";\nexport function run(port: Port): void { port.send(); }',
    'src/b.ts':
      'import type { Port } from "./port";\nexport class B implements Port { send(): void {} }',
  };

  it('stays equal to a full link when implementations are added, edited and removed', () => {
    const linker = new IncrementalLinker();
    linker.apply({ upserts: parseAll(base), removals: [] });
    const steps: Record<string, string | null>[] = [
      {
        'src/c.ts':
          'import type { Port } from "./port";\nexport class C implements Port { send(): void { log(); } }\nfunction log(): void {}',
      },
      {
        'src/c.ts':
          'import type { Port } from "./port";\nexport class C implements Port { send(): void {} }',
      },
      { 'src/b.ts': 'export class B { send(): void {} }' },
      { 'src/c.ts': null },
    ];
    const current: Record<string, string> = { ...base };
    for (const step of steps) {
      const upserts: ParsedFile[] = [];
      const removals: string[] = [];
      for (const [path, content] of Object.entries(step)) {
        if (content === null) {
          // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
          delete current[path];
          removals.push(path);
        } else {
          current[path] = content;
          upserts.push(parseSource(path, content));
        }
      }
      linker.apply({ upserts, removals });
      expect(calls(linker.snapshot(1))).toEqual(link(current));
    }
    expect(from(calls(linker.snapshot(1)), 'src/a.ts#run')).toEqual(['src/port.ts#Port.send']);
  });
});
