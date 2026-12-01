import { describe, expect, it } from 'vitest';

import { parseSource } from './parser';
import type { ParsedFile, ParsedFunction } from './types';

/**
 * Finds a parsed function by qualified name or fails the test.
 *
 * @param parsed - Parser output.
 * @param qualifiedName - Qualified name to look for.
 * @returns The matching function.
 * @throws Error if no function has that qualified name.
 */
function getFunction(parsed: ParsedFile, qualifiedName: string): ParsedFunction {
  const found = parsed.functions.find((fn) => fn.qualifiedName === qualifiedName);
  if (found === undefined) {
    throw new Error(`Function "${qualifiedName}" not found.`);
  }
  return found;
}

/**
 * Lists the qualified names of every parsed function.
 *
 * @param parsed - Parser output.
 * @returns Qualified names in source order.
 */
function functionNames(parsed: ParsedFile): string[] {
  return parsed.functions.map((fn) => fn.qualifiedName);
}

describe('parseSource — ES imports', () => {
  const parsed = parseSource(
    'src/app.ts',
    [
      "import React from 'react';",
      "import { a, b as bee } from './ab';",
      "import * as utils from './utils';",
      "import Def, { named } from './mixed';",
      "import './side-effect';",
      "import type { T } from './types';",
      "export { x } from './reexport';",
      "export * from './star';",
    ].join('\n'),
  );

  it('collects every import in source order with its line', () => {
    expect(parsed.imports.map((i) => [i.specifier, i.syntax, i.line])).toEqual([
      ['react', 'import', 1],
      ['./ab', 'import', 2],
      ['./utils', 'import', 3],
      ['./mixed', 'import', 4],
      ['./side-effect', 'import', 5],
      ['./types', 'import', 6],
      ['./reexport', 're-export', 7],
      ['./star', 're-export', 8],
    ]);
  });

  it('extracts default, named (with alias) and namespace bindings', () => {
    expect(parsed.imports[0]?.bindings).toEqual([
      { kind: 'default', importedName: 'default', localName: 'React' },
    ]);
    expect(parsed.imports[1]?.bindings).toEqual([
      { kind: 'named', importedName: 'a', localName: 'a' },
      { kind: 'named', importedName: 'b', localName: 'bee' },
    ]);
    expect(parsed.imports[2]?.bindings).toEqual([
      { kind: 'namespace', importedName: '*', localName: 'utils' },
    ]);
    expect(parsed.imports[3]?.bindings).toEqual([
      { kind: 'default', importedName: 'default', localName: 'Def' },
      { kind: 'named', importedName: 'named', localName: 'named' },
    ]);
  });

  it('has no bindings for side-effect imports and re-exports', () => {
    expect(parsed.imports[4]?.bindings).toEqual([]);
    expect(parsed.imports[6]?.bindings).toEqual([]);
  });

  it('records re-exported names and `export *`', () => {
    expect(parsed.imports[6]?.reexports).toEqual([
      { kind: 'named', importedName: 'x', localName: 'x' },
    ]);
    expect(parsed.imports[7]?.star).toBe(true);
    const aliased = parseSource(
      'src/index.ts',
      "export { default as truncate, slugify as slug } from './text';\nexport * as timing from './timing';",
    );
    expect(aliased.imports.map((i) => i.reexports)).toEqual([
      [
        { kind: 'named', importedName: 'default', localName: 'truncate' },
        { kind: 'named', importedName: 'slugify', localName: 'slug' },
      ],
      [{ kind: 'namespace', importedName: '*', localName: 'timing' }],
    ]);
  });

  it('collects dynamic import() calls as imports', () => {
    const dynamic = parseSource(
      'src/cli.ts',
      "export async function main(): Promise<void> {\n  const { run } = await import('./run');\n  run();\n}",
    );
    expect(dynamic.imports).toEqual([
      { specifier: './run', syntax: 'import', line: 2, bindings: [] },
    ]);
  });
});

describe('parseSource — CommonJS imports', () => {
  const parsed = parseSource(
    'lib/app.js',
    [
      "const fs = require('fs');",
      "const helpers = require('./helpers');",
      "const { format, parse: parseDate, ...rest } = require('./dates');",
      "require('./polyfill');",
      "const notRequire = load('./x');",
    ].join('\n'),
  );

  it('collects require calls as imports and ignores other calls', () => {
    expect(parsed.imports.map((i) => [i.specifier, i.syntax])).toEqual([
      ['fs', 'require'],
      ['./helpers', 'require'],
      ['./dates', 'require'],
      ['./polyfill', 'require'],
    ]);
  });

  it('maps identifiers to namespace bindings and destructuring to named bindings', () => {
    expect(parsed.imports[1]?.bindings).toEqual([
      { kind: 'namespace', importedName: '*', localName: 'helpers' },
    ]);
    expect(parsed.imports[2]?.bindings).toEqual([
      { kind: 'named', importedName: 'format', localName: 'format' },
      { kind: 'named', importedName: 'parse', localName: 'parseDate' },
    ]);
    expect(parsed.imports[3]?.bindings).toEqual([]);
  });

  it('supports TypeScript import-equals require', () => {
    const tsParsed = parseSource('src/a.ts', "import legacy = require('./legacy');");
    expect(tsParsed.imports).toEqual([
      {
        specifier: './legacy',
        syntax: 'require',
        line: 1,
        bindings: [{ kind: 'namespace', importedName: '*', localName: 'legacy' }],
      },
    ]);
  });
});

describe('parseSource — function declarations', () => {
  const parsed = parseSource(
    'src/service.ts',
    [
      'export function declared(): void {}', // 1
      'const arrow = () => 1;', // 2
      'const expr = function () { return 2; };', // 3
      'let notAFunction = 3;', // 4
      'export class UserService {', // 5
      '  private field = 1;', // 6
      '  constructor() {}', // 7
      '  save(): void {', // 8
      '    helper();', // 9
      '  }', // 10
      '  handle = () => {};', // 11
      '  #secret(): void {}', // 12
      '  get value(): number { return 1; }', // 13
      '  abstractLike(): void;', // 14
      '}', // 15
      'function overloaded(a: string): void;', // 16
      'function overloaded(a: number): void;', // 17
      'function overloaded(a: unknown): void {}', // 18
      'function outer(): void {', // 19
      '  function nested(): void {}', // 20
      '}', // 21
    ].join('\n'),
  );

  it('extracts declarations, function-valued variables and class members only', () => {
    expect(functionNames(parsed)).toEqual([
      'declared',
      'arrow',
      'expr',
      'UserService.constructor',
      'UserService.save',
      'UserService.handle',
      'UserService.#secret',
      'UserService.value',
      'overloaded',
      'outer',
    ]);
  });

  it('reports the syntactic kind of each function', () => {
    expect(getFunction(parsed, 'declared').functionKind).toBe('function');
    expect(getFunction(parsed, 'arrow').functionKind).toBe('arrow');
    expect(getFunction(parsed, 'expr').functionKind).toBe('function');
    expect(getFunction(parsed, 'UserService.save').functionKind).toBe('method');
    expect(getFunction(parsed, 'UserService.handle').functionKind).toBe('method');
  });

  it('records the class name of methods', () => {
    const save = getFunction(parsed, 'UserService.save');
    expect(save.name).toBe('save');
    expect(save.className).toBe('UserService');
    expect(getFunction(parsed, 'declared')).not.toHaveProperty('className');
  });

  it('reports 1-based start and end lines', () => {
    expect(getFunction(parsed, 'declared')).toMatchObject({ line: 1, endLine: 1 });
    expect(getFunction(parsed, 'UserService.save')).toMatchObject({ line: 8, endLine: 10 });
    expect(getFunction(parsed, 'overloaded')).toMatchObject({ line: 18, endLine: 18 });
    expect(getFunction(parsed, 'outer')).toMatchObject({ line: 19, endLine: 21 });
  });

  it('marks exported functions and members of exported classes', () => {
    expect(getFunction(parsed, 'declared').exported).toBe(true);
    expect(getFunction(parsed, 'arrow').exported).toBe(false);
    expect(getFunction(parsed, 'UserService.save').exported).toBe(true);
  });
});

describe('parseSource — uses', () => {
  const parsed = parseSource(
    'src/calls.ts',
    [
      "import * as utils from './utils';",
      'setup();', // module-level call
      'export class Runner {', // 3
      '  run(): void {', // 4
      '    this.prepare();', // 5
      '    utils.log(1);', // 6
      '    format();', // 7
      '    [1].forEach(() => { inner(); });', // 8
      '    a.b.c();', // 9
      '    getFn()();', // 10
      "    require('./x');", // 11
      '    (wrapped as any)();', // 12
      '  }', // 13
      '  prepare(): void {}', // 14
      '}',
    ].join('\n'),
  );
  const uses = getFunction(parsed, 'Runner.run').typescript?.uses ?? [];

  it('records calls with the called expression and line', () => {
    expect(getFunction(parsed, 'Runner.run').calls).toEqual([]);
    expect(uses).toContainEqual({
      kind: 'call',
      expr: { t: 'prop', of: { t: 'this' }, name: 'prepare' },
      line: 5,
    });
    expect(uses).toContainEqual({
      kind: 'call',
      expr: { t: 'prop', of: { t: 'name', name: 'utils' }, name: 'log' },
      line: 6,
    });
    expect(uses).toContainEqual({ kind: 'call', expr: { t: 'name', name: 'format' }, line: 7 });
  });

  it('attributes calls inside nested closures to the enclosing function', () => {
    expect(uses).toContainEqual({ kind: 'call', expr: { t: 'name', name: 'inner' }, line: 8 });
  });

  it('keeps chained receivers and skips require() and literals', () => {
    const called = uses.filter((use) => use.kind === 'call').map((use) => use.expr);
    expect(called).toContainEqual({
      t: 'prop',
      of: { t: 'prop', of: { t: 'name', name: 'a' }, name: 'b' },
      name: 'c',
    });
    expect(called).toContainEqual({ t: 'call', of: { t: 'name', name: 'getFn' } });
    expect(called).toContainEqual({ t: 'name', name: 'wrapped' });
    expect(called).not.toContainEqual({ t: 'name', name: 'require' });
    expect(called.some((expr) => expr.t === 'prop' && expr.name === 'forEach')).toBe(false);
  });

  it('records module-level calls on the file', () => {
    expect(parsed.typescript?.uses).toContainEqual({
      kind: 'call',
      expr: { t: 'name', name: 'setup' },
      line: 2,
    });
  });
});

describe('parseSource — TypeScript model', () => {
  const parsed = parseSource(
    'src/model.ts',
    [
      "import { Repo } from './repo';", // 1
      'export interface Store {', // 2
      '  save(key: string): void;', // 3
      '  save(key: number): void;', // 4
      '  readonly repo: Repo;', // 5
      '}', // 6
      'export abstract class Base implements Store {', // 7
      '  abstract save(key: string): void;', // 8
      '  repo: Repo = new Repo();', // 9
      '}', // 10
      'export class Impl extends Base {', // 11
      '  private cache = new Map<string, Repo>();', // 12
      '  constructor(private readonly other: Repo) { super(); }', // 13
      '  get size(): number { return 1; }', // 14
      '  set size(value: number) { this.reset(value); }', // 15
      '  save(key: string): void {', // 16
      '    const repo = this.repo;', // 17
      '    repo.find(key);', // 18
      '    for (const item of this.items()) { item.close(); }', // 19
      '    this.later = new Repo();', // 20
      '    run(this.handle, (r: Repo) => r.find(key));', // 21
      '    return this.size;', // 22
      '  }', // 23
      '  items(): Repo[] { return []; }', // 24
      '}', // 25
      'export const handlers = { create() { return 1; }, remove: () => 2, value: 3 };', // 26
    ].join('\n'),
  );

  it('makes nodes of interface methods (once), abstract methods, getters and object-literal methods', () => {
    expect(functionNames(parsed)).toEqual([
      'Store.save',
      'Base.save',
      'Impl.constructor',
      'Impl.size',
      'Impl.save',
      'Impl.items',
      'handlers.create',
      'handlers.remove',
    ]);
    expect(getFunction(parsed, 'Store.save').typescript?.abstract).toBe(true);
    expect(getFunction(parsed, 'Base.save').typescript?.abstract).toBe(true);
    expect(getFunction(parsed, 'Impl.size').typescript?.getter).toBe(true);
  });

  it('merges a setter into its getter', () => {
    expect(getFunction(parsed, 'Impl.size').typescript?.uses).toContainEqual({
      kind: 'call',
      expr: { t: 'prop', of: { t: 'this' }, name: 'reset' },
      line: 15,
    });
  });

  it('records classes, interfaces, their bases and typed fields', () => {
    const repo = { t: 'type', type: { k: 'ref', path: ['Repo'], args: [] } };
    expect(parsed.typescript?.classes).toEqual([
      { name: 'Store', kind: 'interface', bases: [], implements: [], fields: { repo }, line: 2 },
      {
        name: 'Base',
        kind: 'class',
        bases: [],
        implements: [{ k: 'ref', path: ['Store'], args: [] }],
        fields: { repo },
        line: 7,
      },
      {
        name: 'Impl',
        kind: 'class',
        bases: [{ t: 'name', name: 'Base' }],
        implements: [],
        fields: {
          cache: {
            t: 'new',
            of: { t: 'name', name: 'Map' },
            args: [{ k: 'none' }, { k: 'ref', path: ['Repo'], args: [] }],
          },
          other: repo,
          later: { t: 'new', of: { t: 'name', name: 'Repo' } },
        },
        line: 11,
      },
    ]);
    expect(parsed.typescript?.variables).toEqual({ handlers: { t: 'object', name: 'handlers' } });
  });

  it('replaces local variables by their values', () => {
    const uses = getFunction(parsed, 'Impl.save').typescript?.uses ?? [];
    expect(uses).toContainEqual({
      kind: 'call',
      expr: { t: 'prop', of: { t: 'prop', of: { t: 'this' }, name: 'repo' }, name: 'find' },
      line: 18,
    });
    expect(uses).toContainEqual({
      kind: 'call',
      expr: {
        t: 'prop',
        of: { t: 'elem', of: { t: 'call', of: { t: 'prop', of: { t: 'this' }, name: 'items' } } },
        name: 'close',
      },
      line: 19,
    });
    expect(uses).toContainEqual({
      kind: 'call',
      expr: { t: 'prop', of: repoType(), name: 'find' },
      line: 21,
    });
  });

  it('records references, getter reads and the return type', () => {
    const save = getFunction(parsed, 'Impl.save').typescript;
    expect(save?.uses).toContainEqual({
      kind: 'ref',
      expr: { t: 'prop', of: { t: 'this' }, name: 'handle' },
      line: 21,
    });
    expect(save?.uses).toContainEqual({
      kind: 'read',
      expr: { t: 'prop', of: { t: 'this' }, name: 'size' },
      line: 22,
    });
    expect(getFunction(parsed, 'Impl.items').typescript?.returns).toEqual({
      t: 'type',
      type: { k: 'array', of: [{ k: 'ref', path: ['Repo'], args: [] }] },
    });
  });

  it('records `super(...)` as an instantiation of the base class', () => {
    expect(getFunction(parsed, 'Impl.constructor').typescript?.uses).toContainEqual({
      kind: 'new',
      expr: { t: 'super' },
      line: 13,
    });
  });
});

/**
 * The model of a value of type `Repo`.
 *
 * @returns The expression.
 */
function repoType(): { t: 'type'; type: { k: 'ref'; path: string[]; args: [] } } {
  return { t: 'type', type: { k: 'ref', path: ['Repo'], args: [] } };
}

describe('parseSource — ES exports', () => {
  it('maps exported names to local declarations', () => {
    const parsed = parseSource(
      'src/exports.ts',
      [
        'export function a(): void {}',
        'export const b = () => {};',
        'function c(): void {}',
        'function d(): void {}',
        'export { c, d as dee };',
        'export default function main(): void {}',
        'export type { T } from "./t";',
      ].join('\n'),
    );
    expect(parsed.exports).toEqual([
      { exportedName: 'a', localName: 'a' },
      { exportedName: 'b', localName: 'b' },
      { exportedName: 'c', localName: 'c' },
      { exportedName: 'dee', localName: 'd' },
      { exportedName: 'default', localName: 'main' },
    ]);
    expect(getFunction(parsed, 'c').exported).toBe(true);
    expect(getFunction(parsed, 'd').exported).toBe(true);
    expect(getFunction(parsed, 'main').exported).toBe(true);
  });

  it('handles `export default <identifier>`', () => {
    const parsed = parseSource('src/a.ts', 'function run(): void {}\nexport default run;');
    expect(parsed.exports).toEqual([{ exportedName: 'default', localName: 'run' }]);
    expect(getFunction(parsed, 'run').exported).toBe(true);
  });

  it('creates a `default` function for anonymous default exports', () => {
    const declared = parseSource('src/a.ts', 'export default function () {}');
    expect(functionNames(declared)).toEqual(['default']);
    expect(declared.exports).toEqual([{ exportedName: 'default', localName: 'default' }]);

    const arrow = parseSource('src/b.ts', 'export default () => {};');
    expect(arrow.functions[0]).toMatchObject({
      name: 'default',
      functionKind: 'arrow',
      exported: true,
    });
  });
});

describe('parseSource — CommonJS exports', () => {
  it('handles module.exports object literals', () => {
    const parsed = parseSource(
      'lib/a.js',
      [
        'function a() {}',
        'function c() {}',
        'module.exports = {',
        '  a,',
        '  bee: c,',
        '  inlineArrow: () => {},',
        '  inlineMethod() {},',
        '  value: 42,',
        '};',
      ].join('\n'),
    );
    expect(parsed.exports).toEqual([
      { exportedName: 'a', localName: 'a' },
      { exportedName: 'bee', localName: 'c' },
      { exportedName: 'inlineArrow', localName: 'inlineArrow' },
      { exportedName: 'inlineMethod', localName: 'inlineMethod' },
    ]);
    expect(functionNames(parsed)).toEqual(['a', 'c', 'inlineArrow', 'inlineMethod']);
    expect(getFunction(parsed, 'c').exported).toBe(true);
  });

  it('handles exports.x and module.exports.x assignments', () => {
    const parsed = parseSource(
      'lib/b.js',
      [
        'function local() {}',
        'exports.one = local;',
        'module.exports.two = function () {};',
        'exports.three = () => {};',
      ].join('\n'),
    );
    expect(parsed.exports).toEqual([
      { exportedName: 'one', localName: 'local' },
      { exportedName: 'two', localName: 'two' },
      { exportedName: 'three', localName: 'three' },
    ]);
    expect(functionNames(parsed)).toEqual(['local', 'two', 'three']);
    expect(getFunction(parsed, 'three').functionKind).toBe('arrow');
  });

  it('treats `module.exports = fn` as the default export', () => {
    const named = parseSource('lib/c.js', 'function main() {}\nmodule.exports = main;');
    expect(named.exports).toEqual([{ exportedName: 'default', localName: 'main' }]);

    const inline = parseSource('lib/d.js', 'module.exports = function () {};');
    expect(functionNames(inline)).toEqual(['default']);
  });
});

describe('parseSource — file kinds', () => {
  it('parses JSX in .tsx files', () => {
    const parsed = parseSource(
      'src/App.tsx',
      'export function App() {\n  return <div onClick={() => track()}>hi</div>;\n}',
    );
    expect(getFunction(parsed, 'App').typescript?.uses).toContainEqual({
      kind: 'call',
      expr: { t: 'name', name: 'track' },
      line: 2,
    });
  });

  it('parses JSX in .jsx files', () => {
    const parsed = parseSource(
      'src/View.jsx',
      'export const View = () => <span>{render()}</span>;',
    );
    expect(getFunction(parsed, 'View').typescript?.uses).toEqual([
      { kind: 'call', expr: { t: 'name', name: 'render' }, line: 1 },
    ]);
  });

  it('records capitalized JSX tags as calls of components', () => {
    const parsed = parseSource(
      'src/Page.tsx',
      'export const Page = () => <Layout><ui.Header /><div onClick={onClick} /></Layout>;',
    );
    const uses = getFunction(parsed, 'Page').typescript?.uses ?? [];
    expect(uses).toContainEqual({ kind: 'call', expr: { t: 'name', name: 'Layout' }, line: 1 });
    expect(uses).toContainEqual({
      kind: 'call',
      expr: { t: 'prop', of: { t: 'name', name: 'ui' }, name: 'Header' },
      line: 1,
    });
    expect(uses).toContainEqual({ kind: 'ref', expr: { t: 'name', name: 'onClick' }, line: 1 });
    expect(uses.some((use) => use.expr.t === 'name' && use.expr.name === 'div')).toBe(false);
  });

  it('recovers from syntax errors without throwing', () => {
    expect(() =>
      parseSource('src/broken.ts', 'function ok() {}\nfunction broken( {'),
    ).not.toThrow();
    expect(
      functionNames(parseSource('src/broken.ts', 'function ok() {}\nfunction broken( {')),
    ).toContain('ok');
  });
});
