/**
 * Resolves TypeScript and JavaScript calls with types: evaluates the
 * expressions recorded by the parser (see `tsModel.ts`) across modules
 * (following re-exports), classes and interfaces (with their bases),
 * fields, signatures and annotations, and adds the call edges.
 *
 * @remarks Static and best effort: an expression whose value cannot be
 * known adds no edge, so precision is kept over recall.
 */
import type { GraphEdge, RelPath } from '../../shared';
import { createEdgeId } from '../../shared';
import type { FileIndex, IndexedFunction, WorkspaceIndex } from './linker';
import type { TsClass, TsExpr, TsType, TsUse } from './tsModel';

/** A class or interface, by file and name. */
interface ClassRef {
  readonly file: RelPath;
  readonly name: string;
}

/** Values bound to the type parameters of a class, by name (`Registry<Repo>`: `T` is a `Repo`). */
type Bindings = ReadonlyMap<string, readonly TsValue[]>;

/** What an expression may evaluate to. */
type TsValue =
  | { readonly v: 'module'; readonly file: RelPath; readonly require?: boolean }
  | { readonly v: 'class'; readonly cls: ClassRef }
  | { readonly v: 'instance'; readonly cls: ClassRef; readonly args?: Bindings }
  /** `super` inside a member of `cls`: the instance seen through its base class. */
  | { readonly v: 'super'; readonly cls: ClassRef }
  | {
      readonly v: 'function';
      readonly fn: IndexedFunction;
      readonly file: RelPath;
      readonly owner?: ClassRef;
      /** Type arguments of the instance it was read on, for its owner's type parameters. */
      readonly bindings?: Bindings;
      /** Reached through `super`: runs exactly this method, never an override. */
      readonly viaSuper?: boolean;
    }
  /** An object literal constant whose methods are nodes (`handlers`). */
  | { readonly v: 'object'; readonly file: RelPath; readonly name: string }
  /** An array or other collection whose elements are `of`. */
  | { readonly v: 'items'; readonly of: readonly TsValue[] }
  /**
   * A `Map` (`dict`: a `Record`) whose values are `of`: `get()` and indexing
   * give a value, iterating a `Map` gives `[key, value]` pairs.
   */
  | { readonly v: 'map' | 'dict'; readonly of: readonly TsValue[] }
  /** A function of a declared type (`factory: () => Repo`), read in its context. */
  | {
      readonly v: 'callable';
      readonly type: Extract<TsType, { k: 'fn' }>;
      readonly context: Context;
    }
  /** A value of an object type literal, read in the context it is written in. */
  | {
      readonly v: 'shape';
      readonly fields: Readonly<Record<string, TsType>>;
      readonly context: Context;
    };

/** Where an expression is evaluated: its module and, in a member, its class. */
interface Context {
  readonly file: RelPath;
  readonly cls?: ClassRef;
  /** Type arguments bound to the type parameters of `cls`. */
  readonly bindings?: Bindings;
}

/** A class or interface another one derives from, with the type arguments it passes. */
interface Parent {
  readonly cls: ClassRef;
  readonly args: readonly TsType[];
}

/** Lookup tables of one module. */
interface ModuleTables {
  readonly classes: ReadonlyMap<string, TsClass>;
  /** Methods by class (or object constant), then by name. */
  readonly methods: ReadonlyMap<string, ReadonlyMap<string, IndexedFunction>>;
  /** Top-level functions by name. */
  readonly functions: ReadonlyMap<string, IndexedFunction>;
}

/**
 * Pseudo-path recorded as a dependency by files whose calls depend on every
 * TypeScript file (implementations of interfaces may be anywhere, also in
 * files added later).
 */
export const ANY_TYPESCRIPT_FILE = '\u0000typescript';

/** A method that may run in place of an abstract or interface one. */
interface Implementation {
  readonly cls: ClassRef;
  readonly fn: IndexedFunction;
}

/** Class methods of every TypeScript file of a workspace, by name. */
const METHOD_INDEXES = new WeakMap<
  WorkspaceIndex,
  ReadonlyMap<string, readonly Implementation[]>
>();

/**
 * Forgets the method table of a workspace; call it whenever a TypeScript
 * file of a workspace that is updated in place changes.
 *
 * @param workspace - Indexes of every file.
 */
export function invalidateTypeScriptIndex(workspace: WorkspaceIndex): void {
  METHOD_INDEXES.delete(workspace);
}

/**
 * Returns the method table of a workspace, building it when missing.
 *
 * @param workspace - Indexes of every file.
 * @returns Class methods by name.
 */
function methodIndexOf(workspace: WorkspaceIndex): ReadonlyMap<string, readonly Implementation[]> {
  const cached = METHOD_INDEXES.get(workspace);
  if (cached !== undefined) {
    return cached;
  }
  const byName = new Map<string, Implementation[]>();
  for (const file of workspace.values()) {
    const classes = file.parsed.typescript?.classes;
    if (classes === undefined || classes.length === 0) {
      continue;
    }
    const classNames = new Set(
      classes.filter((cls) => cls.kind === 'class').map((cls) => cls.name),
    );
    for (const fn of file.functions) {
      const className = fn.parsed.className;
      if (
        className !== undefined &&
        classNames.has(className) &&
        fn.parsed.typescript?.abstract !== true
      ) {
        const list = byName.get(fn.parsed.name) ?? [];
        list.push({ cls: { file: file.parsed.filePath, name: className }, fn });
        byName.set(fn.parsed.name, list);
      }
    }
  }
  METHOD_INDEXES.set(workspace, byName);
  return byName;
}

/** Tables of each indexed module (an index is replaced when its file changes). */
const MODULE_TABLES = new WeakMap<FileIndex, ModuleTables>();

/**
 * Lookup tables of a TypeScript module, built once per index.
 *
 * @param index - Index of the file.
 * @returns The tables, or `undefined` for files that are not TypeScript modules.
 */
function moduleTablesOf(index: FileIndex): ModuleTables | undefined {
  const typescript = index.parsed.typescript;
  if (typescript === undefined) {
    return undefined;
  }
  const cached = MODULE_TABLES.get(index);
  if (cached !== undefined) {
    return cached;
  }
  const methods = new Map<string, Map<string, IndexedFunction>>();
  const functions = new Map<string, IndexedFunction>();
  for (const fn of index.functions) {
    const className = fn.parsed.className;
    if (className === undefined) {
      if (!functions.has(fn.parsed.name)) {
        functions.set(fn.parsed.name, fn);
      }
      continue;
    }
    let byName = methods.get(className);
    if (byName === undefined) {
      byName = new Map<string, IndexedFunction>();
      methods.set(className, byName);
    }
    if (!byName.has(fn.parsed.name)) {
      byName.set(fn.parsed.name, fn);
    }
  }
  const tables: ModuleTables = {
    classes: new Map(typescript.classes.map((cls) => [cls.name, cls])),
    methods,
    functions,
  };
  MODULE_TABLES.set(index, tables);
  return tables;
}

/** Deepest evaluation; deeper expressions are left unknown. */
const MAX_DEPTH = 14;

/** Built-in generic types that stand for their first type argument. */
const WRAPPER_TYPES: ReadonlySet<string> = new Set([
  'Promise',
  'PromiseLike',
  'Awaited',
  'Readonly',
  'Partial',
  'Required',
  'NonNullable',
]);

/** Built-in generic maps whose values are their second type argument. */
const MAP_TYPES: ReadonlySet<string> = new Set(['Map', 'ReadonlyMap', 'WeakMap']);

/** Built-in generic types whose elements are their first type argument. */
const COLLECTION_TYPES: ReadonlySet<string> = new Set([
  'Array',
  'ReadonlyArray',
  'Set',
  'ReadonlySet',
  'Iterable',
  'Iterator',
  'IterableIterator',
  'AsyncIterable',
  'AsyncIterator',
  'AsyncIterableIterator',
  'Generator',
  'AsyncGenerator',
]);

/** Methods of functions that run or reference the function. */
const FUNCTION_METHODS: ReadonlySet<string> = new Set(['call', 'apply', 'bind']);

/** Array methods that return an array of the same elements. */
const SAME_ITEMS_METHODS: ReadonlySet<string> = new Set([
  'filter',
  'slice',
  'sort',
  'reverse',
  'concat',
  'toSorted',
  'toReversed',
  'toSpliced',
  'splice',
  'values',
  'fill',
  'copyWithin',
]);

/** Array methods that return one element. */
const ELEMENT_METHODS: ReadonlySet<string> = new Set(['find', 'findLast', 'at', 'pop', 'shift']);

/** Array methods whose callback receives an element as its first parameter. */
const ELEMENT_CALLBACK_METHODS: ReadonlySet<string> = new Set([
  'forEach',
  'map',
  'flatMap',
  'filter',
  'find',
  'findIndex',
  'findLast',
  'findLastIndex',
  'some',
  'every',
]);

/** Array methods whose callback receives elements as its first two parameters. */
const PAIR_CALLBACK_METHODS: ReadonlySet<string> = new Set([
  'sort',
  'toSorted',
  'reduce',
  'reduceRight',
]);

/**
 * Reads an own property of a record (never one inherited from `Object`,
 * like `constructor` or `toString`).
 *
 * @param record - Record.
 * @param key - Property name.
 * @returns The value, if the record defines it.
 */
function own<T>(record: Readonly<Record<string, T>> | undefined, key: string): T | undefined {
  return record !== undefined && Object.hasOwn(record, key) ? record[key] : undefined;
}

/**
 * Key that identifies type arguments.
 *
 * @param bindings - Bound type parameters.
 * @returns The key (empty without bindings).
 */
function bindingsKey(bindings: Bindings | undefined): string {
  if (bindings === undefined) {
    return '';
  }
  return [...bindings]
    .map(([name, values]) => `${name}=${values.map(valueKey).join('|')}`)
    .join(';');
}

/**
 * Whether two references name the same class.
 *
 * @param left - Class.
 * @param right - Class.
 * @returns `true` for the same class.
 */
function sameClass(left: ClassRef, right: ClassRef): boolean {
  return left.file === right.file && left.name === right.name;
}

/**
 * Key that identifies a value, to remove duplicates.
 *
 * @param value - Value.
 * @returns The key.
 */
function valueKey(value: TsValue): string {
  switch (value.v) {
    case 'module':
      return `m:${value.file}:${value.require === true ? 'r' : ''}`;
    case 'class':
    case 'super':
      return `${value.v}:${value.cls.file}#${value.cls.name}`;
    case 'instance':
      return `instance:${value.cls.file}#${value.cls.name}<${bindingsKey(value.args)}>`;
    case 'function':
      return `f:${value.fn.id}:${value.viaSuper === true ? 's' : ''}<${bindingsKey(value.bindings)}>`;
    case 'object':
      return `o:${value.file}#${value.name}`;
    case 'items':
    case 'map':
    case 'dict':
      return `${value.v}:${value.of.map(valueKey).join(',')}`;
    case 'shape':
      return `s:${value.context.file}:${value.context.cls?.name ?? ''}<${bindingsKey(value.context.bindings)}>:${JSON.stringify(value.fields)}`;
    case 'callable':
      return `c:${value.context.file}:${value.context.cls?.name ?? ''}<${bindingsKey(value.context.bindings)}>:${JSON.stringify(value.type)}`;
  }
}

/**
 * Removes duplicate values.
 *
 * @param values - Values.
 * @returns The distinct values.
 */
function unique(values: readonly TsValue[]): TsValue[] {
  if (values.length <= 1) {
    return values as TsValue[];
  }
  return [...new Map(values.map((value) => [valueKey(value), value])).values()];
}

/**
 * Elements of a collection value.
 *
 * @param value - Value.
 * @returns Its elements (none for other values).
 */
function elementsOf(value: TsValue): TsValue[] {
  switch (value.v) {
    case 'items':
    case 'dict':
      return [...value.of];
    case 'map':
      // `[key, value]` pairs: keys are not kept.
      return [{ v: 'items', of: value.of }];
    default:
      return [];
  }
}

/**
 * Evaluates TypeScript expressions over the workspace. One instance serves
 * the call edges of one file; it records which files it looked into, so the
 * incremental linker knows what to relink when they change.
 */
export class TypeScriptResolver {
  /** Tables of the files looked into (`null`: not a TypeScript module). */
  private readonly tables = new Map<RelPath, ModuleTables | null>();
  /** Names of each module's scope, then exported names (`null`: lookup in progress). */
  private readonly names = new Map<RelPath, Map<string, TsValue[] | null>>();
  private readonly exported = new Map<RelPath, Map<string, TsValue[] | null>>();
  private readonly resultCache = new Map<string, TsValue[]>();
  private readonly fieldCache = new Map<string, TsValue[]>();
  private readonly mroCache = new Map<string, ClassRef[]>();
  /** Lookups in progress, to stop on cycles. */
  private readonly active = new Set<string>();

  /**
   * Creates the resolver.
   *
   * @param workspace - Indexes of every file.
   * @param consulted - Files looked into (filled while resolving).
   */
  public constructor(
    private readonly workspace: WorkspaceIndex,
    public readonly consulted: Set<RelPath> = new Set(),
  ) {}

  /**
   * Adds the call edges of a file: from each function, and from the file
   * itself for module-level code.
   *
   * @param fileIndex - Index of the file.
   * @param edges - Edge accumulator keyed by id (mutated in place).
   */
  public addCallEdges(fileIndex: FileIndex, edges: Map<string, GraphEdge>): void {
    const file = fileIndex.parsed.filePath;
    for (const fn of fileIndex.functions) {
      const info = fn.parsed.typescript;
      if (info === undefined) {
        continue;
      }
      const className = fn.parsed.className;
      const context: Context =
        className === undefined ? { file } : { file, cls: { file, name: className } };
      this.addUseEdges(fn.id, info.uses, context, edges);
    }
    this.addUseEdges(fileIndex.fileId, fileIndex.parsed.typescript?.uses ?? [], { file }, edges);
  }

  /**
   * Adds the edges of a list of uses.
   *
   * @param source - Id of the calling function or file.
   * @param uses - Uses to resolve.
   * @param context - Where they appear.
   * @param edges - Edge accumulator (mutated in place).
   */
  private addUseEdges(
    source: string,
    uses: readonly TsUse[],
    context: Context,
    edges: Map<string, GraphEdge>,
  ): void {
    for (const use of uses) {
      for (const target of this.targetsOf(use, context)) {
        if (target === source) {
          continue;
        }
        const id = createEdgeId('call', source, target);
        if (!edges.has(id)) {
          edges.set(id, { id, kind: 'call', source, target, line: use.line });
        }
      }
    }
  }

  /**
   * Functions a use runs.
   *
   * @param use - The use.
   * @param context - Where it appears.
   * @returns Function ids.
   */
  private targetsOf(use: TsUse, context: Context): string[] {
    switch (use.kind) {
      case 'read': {
        // Reading a property runs code only when it is a getter.
        if (use.expr.t !== 'prop') {
          return [];
        }
        const name = use.expr.name;
        return this.evaluate(use.expr.of, context, 0).flatMap((owner) => {
          if (owner.v === 'class') {
            return [];
          }
          const member = this.findMember(owner, name);
          return member?.kind === 'method' && member.fn.parsed.typescript?.getter === true
            ? [member.fn.id]
            : [];
        });
      }
      case 'new':
        return this.constructorTargets(use.expr, context);
      case 'call':
      case 'ref': {
        const targets: string[] = [];
        // `f.call(...)`, `f.apply(...)` run `f`; `f.bind(...)` references it.
        let values = this.evaluate(use.expr, context, 0);
        if (use.kind === 'call' && use.expr.t === 'prop' && FUNCTION_METHODS.has(use.expr.name)) {
          // Never mutate `values`: it may be a cached lookup.
          values = [
            ...values,
            ...this.evaluate(use.expr.of, context, 0).filter((value) => value.v === 'function'),
          ];
        }
        for (const value of values) {
          if (value.v === 'function') {
            targets.push(value.fn.id);
            if (value.owner !== undefined && value.viaSuper !== true) {
              targets.push(...this.implementationsOf(value.owner, value.fn));
            }
          } else if (use.kind === 'call' && value.v === 'module' && value.require === true) {
            // `const fn = require('./x'); fn()` calls `module.exports = function`.
            for (const exported of this.exportedValues(value.file, 'default', 0)) {
              if (exported.v === 'function') {
                targets.push(exported.fn.id);
              }
            }
          }
        }
        return targets.length <= 1 ? targets : [...new Set(targets)];
      }
    }
  }

  /**
   * Constructors that `new expr(...)` or `super(...)` runs.
   *
   * @param expr - Instantiated expression (`super` for `super(...)`).
   * @param context - Where it appears.
   * @returns Function ids.
   */
  private constructorTargets(expr: TsExpr, context: Context): string[] {
    if (expr.t === 'super') {
      if (context.cls === undefined) {
        return [];
      }
      const base = this.classChain(context.cls).slice(1);
      const found = this.findConstructor(base);
      return found === undefined ? [] : [found.fn.id];
    }
    const targets: string[] = [];
    for (const value of this.evaluate(expr, context, 0)) {
      if (value.v === 'class') {
        const found = this.findConstructor(this.classChain(value.cls));
        if (found !== undefined) {
          targets.push(found.fn.id);
        }
      }
    }
    return targets.length <= 1 ? targets : [...new Set(targets)];
  }

  /**
   * First declared constructor along a class chain.
   *
   * @param chain - Classes from the instantiated one to its furthest base.
   * @returns The constructor and its class, if any declares one.
   */
  private findConstructor(
    chain: readonly ClassRef[],
  ): { readonly fn: IndexedFunction; readonly owner: ClassRef } | undefined {
    for (const cls of chain) {
      const fn = this.tablesOf(cls.file)?.methods.get(cls.name)?.get('constructor');
      if (fn !== undefined) {
        return { fn, owner: cls };
      }
    }
    return undefined;
  }

  /**
   * Methods that may run when an abstract or interface method is called: the
   * methods of the same name in every class that extends or implements its
   * owner, directly or not.
   *
   * @param owner - Class or interface that declares the called method.
   * @param fn - Called method.
   * @returns Ids of the implementations (empty for concrete methods).
   */
  private implementationsOf(owner: ClassRef, fn: IndexedFunction): string[] {
    if (fn.parsed.typescript?.abstract !== true) {
      return [];
    }
    // Any TypeScript file, existing or added later, may declare an implementation.
    this.consulted.add(ANY_TYPESCRIPT_FILE);
    const ids: string[] = [];
    for (const candidate of methodIndexOf(this.workspace).get(fn.parsed.name) ?? []) {
      const { cls } = candidate;
      if (cls.file === owner.file && cls.name === owner.name) {
        continue;
      }
      if (this.mro(cls).some((base) => base.file === owner.file && base.name === owner.name)) {
        ids.push(candidate.fn.id);
      }
    }
    return ids;
  }

  /**
   * Evaluates an expression.
   *
   * @param expr - Expression.
   * @param context - Where it appears.
   * @param depth - Current nesting, to stop on deep or cyclic expressions.
   * @returns What it may evaluate to.
   */
  private evaluate(expr: TsExpr, context: Context, depth: number): TsValue[] {
    if (depth > MAX_DEPTH) {
      return [];
    }
    const next = depth + 1;
    switch (expr.t) {
      case 'name':
        return this.lookupName(context.file, expr.name, next);
      case 'this':
        return context.cls === undefined ? [] : [this.selfOf(context)];
      case 'super':
        return context.cls === undefined ? [] : [{ v: 'super', cls: context.cls }];
      case 'prop':
        return unique(
          this.evaluate(expr.of, context, next).flatMap((value) =>
            this.memberValues(value, expr.name, next),
          ),
        );
      case 'call':
        return this.callResult(expr.of, context, next);
      case 'new': {
        const classes = this.evaluate(expr.of, context, next).flatMap((value): TsValue[] =>
          value.v === 'class' ? [this.instanceOf(value.cls, expr.args ?? [], context, next)] : [],
        );
        if (classes.length === 0 && expr.of.t === 'name' && expr.args !== undefined) {
          // `new Map<string, Order>()`, `new Set<Order>()`.
          return this.refValues({ k: 'ref', path: [expr.of.name], args: expr.args }, context, next);
        }
        return unique(classes);
      }
      case 'type':
        return this.typeValues(expr.type, context, next);
      case 'elem':
        return unique(this.evaluate(expr.of, context, next).flatMap(elementsOf));
      case 'array':
        return [{ v: 'items', of: this.evaluate(expr.of, context, next) }];
      case 'param':
        return this.paramValues(expr, context, next);
      case 'import': {
        const target = this.indexOf(context.file)?.modules.get(expr.specifier);
        return target === undefined
          ? []
          : [{ v: 'module', file: target, ...(expr.require === true ? { require: true } : {}) }];
      }
      case 'object':
        return [{ v: 'object', file: context.file, name: expr.name }];
      case 'any':
        return unique(expr.of.flatMap((part) => this.evaluate(part, context, next)));
      case 'unknown':
        return [];
    }
  }

  /**
   * What calling an expression returns; array methods keep or pick elements.
   *
   * @param callee - Called expression.
   * @param context - Where it appears.
   * @param depth - Current nesting.
   * @returns The results.
   */
  private callResult(callee: TsExpr, context: Context, depth: number): TsValue[] {
    if (callee.t !== 'prop') {
      return unique(
        this.evaluate(callee, context, depth).flatMap((value) => this.resultOf(value, depth)),
      );
    }
    const name = callee.name;
    return unique(
      this.evaluate(callee.of, context, depth).flatMap((receiver) => {
        if (receiver.v === 'items') {
          if (SAME_ITEMS_METHODS.has(name)) {
            return [receiver];
          }
          return ELEMENT_METHODS.has(name) ? elementsOf(receiver) : [];
        }
        if (receiver.v === 'function') {
          // `f.bind(this)` is `f`.
          return name === 'bind' ? [receiver] : [];
        }
        if (receiver.v === 'map') {
          if (name === 'get') {
            return [...receiver.of];
          }
          return name === 'values' ? [{ v: 'items', of: receiver.of }] : [];
        }
        return this.memberValues(receiver, name, depth).flatMap((value) =>
          this.resultOf(value, depth),
        );
      }),
    );
  }

  /**
   * Values of a parameter of a callback, from the callee's declared
   * parameter type or from the elements of an array.
   *
   * @param expr - The parameter expression.
   * @param context - Where the callback is written.
   * @param depth - Current nesting.
   * @returns What the parameter may hold.
   */
  private paramValues(
    expr: Extract<TsExpr, { t: 'param' }>,
    context: Context,
    depth: number,
  ): TsValue[] {
    const { callee, arg, param } = expr;
    if (callee.t === 'prop' && expr.isNew !== true) {
      const isElement =
        (ELEMENT_CALLBACK_METHODS.has(callee.name) && arg === 0 && param === 0) ||
        (PAIR_CALLBACK_METHODS.has(callee.name) && arg === 0 && param <= 1);
      if (isElement) {
        const receivers = this.evaluate(callee.of, context, depth);
        if (receivers.some((receiver) => receiver.v === 'items')) {
          return unique(receivers.flatMap(elementsOf));
        }
        if (callee.name === 'forEach' && receivers.some((receiver) => receiver.v === 'map')) {
          return unique(receivers.flatMap((receiver) => (receiver.v === 'map' ? receiver.of : [])));
        }
      }
    }
    const values: TsValue[] = [];
    for (const value of this.evaluate(callee, context, depth)) {
      if (value.v === 'callable') {
        const declaredType = value.type.params[arg];
        const callback =
          declaredType === undefined
            ? undefined
            : this.functionType(declaredType, value.context.file, depth);
        const paramType = callback?.params[param];
        if (paramType !== undefined) {
          values.push(...this.typeValues(paramType, value.context, depth));
        }
        continue;
      }
      let fn: { fn: IndexedFunction; context: Context } | undefined;
      if (value.v === 'function') {
        fn = { fn: value.fn, context: this.contextOf(value) };
      } else if (expr.isNew === true && value.v === 'class') {
        const found = this.findConstructor(this.classChain(value.cls));
        if (found !== undefined) {
          fn = { fn: found.fn, context: { file: found.owner.file, cls: found.owner } };
        }
      }
      const declared = fn?.fn.parsed.typescript?.params?.[arg];
      if (fn === undefined || declared === undefined) {
        continue;
      }
      const callback = this.functionType(declared, fn.context.file, depth);
      const paramType = callback?.params[param];
      if (paramType !== undefined) {
        values.push(...this.typeValues(paramType, fn.context, depth));
      }
    }
    return unique(values);
  }

  /**
   * The function type a declared type stands for, following type aliases.
   *
   * @param type - Declared type.
   * @param file - File where it is written.
   * @param depth - Current nesting.
   * @returns The function type, if it is one.
   */
  private functionType(
    type: TsType,
    file: RelPath,
    depth: number,
  ): Extract<TsType, { k: 'fn' }> | undefined {
    if (type.k === 'fn') {
      return type;
    }
    if (type.k === 'param') {
      return this.functionType(type.of, file, depth + 1);
    }
    if (type.k === 'union') {
      for (const part of type.of) {
        const found = this.functionType(part, file, depth + 1);
        if (found !== undefined) {
          return found;
        }
      }
      return undefined;
    }
    if (type.k !== 'ref' || type.path.length !== 1 || depth > MAX_DEPTH) {
      return undefined;
    }
    const alias = this.lookupAlias(file, type.path[0] ?? '', depth + 1);
    return alias === undefined ? undefined : this.functionType(alias.type, alias.file, depth + 1);
  }

  /**
   * Finds a type alias visible in a file (declared there or imported).
   *
   * @param file - File.
   * @param name - Alias name.
   * @param depth - Current nesting.
   * @returns The aliased type and the file that declares it.
   */
  private lookupAlias(
    file: RelPath,
    name: string,
    depth: number,
  ): { readonly type: TsType; readonly file: RelPath } | undefined {
    const index = this.indexOf(file);
    if (index === undefined || depth > MAX_DEPTH) {
      return undefined;
    }
    const declared = own(index.parsed.typescript?.aliases, name);
    if (declared !== undefined) {
      return { type: declared, file };
    }
    const binding = index.bindings.get(name);
    if (binding === undefined || binding.binding.kind === 'namespace') {
      return undefined;
    }
    return this.lookupExportedAlias(binding.targetFile, binding.binding.importedName, depth + 1);
  }

  /**
   * Finds a type alias exported by a file (also through re-exports).
   *
   * @param file - Exporting file.
   * @param exportName - Exported name.
   * @param depth - Current nesting.
   * @returns The aliased type and the file that declares it.
   */
  private lookupExportedAlias(
    file: RelPath,
    exportName: string,
    depth: number,
  ): { readonly type: TsType; readonly file: RelPath } | undefined {
    const index = this.indexOf(file);
    if (index === undefined || depth > MAX_DEPTH) {
      return undefined;
    }
    const local = index.exports.get(exportName);
    if (local !== undefined) {
      return this.lookupAlias(file, local, depth + 1);
    }
    const reexport = index.reexports.get(exportName);
    if (reexport !== undefined && reexport.binding.kind !== 'namespace') {
      return this.lookupExportedAlias(
        reexport.targetFile,
        reexport.binding.importedName,
        depth + 1,
      );
    }
    for (const star of index.starReexports) {
      const found = this.lookupExportedAlias(star, exportName, depth + 1);
      if (found !== undefined) {
        return found;
      }
    }
    return undefined;
  }

  /**
   * Values of a declared type: instances of the classes and interfaces it
   * names, collections of them, or what a built-in wrapper stands for.
   *
   * @param type - Type.
   * @param context - Where it is written.
   * @param depth - Current nesting.
   * @returns The values.
   */
  private typeValues(type: TsType, context: Context, depth: number): TsValue[] {
    if (depth > MAX_DEPTH) {
      return [];
    }
    const next = depth + 1;
    switch (type.k) {
      case 'array':
        return [
          {
            v: 'items',
            of: unique(type.of.flatMap((part) => this.typeValues(part, context, next))),
          },
        ];
      case 'union':
        return unique(type.of.flatMap((part) => this.typeValues(part, context, next)));
      case 'this':
        return context.cls === undefined ? [] : [this.selfOf(context)];
      case 'param':
        return context.bindings?.get(type.name)?.slice() ?? this.typeValues(type.of, context, next);
      case 'object':
        return [{ v: 'shape', fields: type.fields, context }];
      case 'fn':
        return [{ v: 'callable', type, context }];
      case 'none':
        return [];
      case 'ref':
        return this.refValues(type, context, next);
    }
  }

  /**
   * Values of a named type.
   *
   * @param type - Named type.
   * @param context - Where it is written.
   * @param depth - Current nesting.
   * @returns The values.
   */
  private refValues(
    type: Extract<TsType, { k: 'ref' }>,
    context: Context,
    depth: number,
  ): TsValue[] {
    const [first, ...rest] = type.path;
    if (first === undefined) {
      return [];
    }
    let values = this.lookupName(context.file, first, depth);
    if (values.length === 0 && rest.length === 0) {
      const [argument] = type.args;
      if (WRAPPER_TYPES.has(first)) {
        return argument === undefined ? [] : this.typeValues(argument, context, depth);
      }
      if (COLLECTION_TYPES.has(first)) {
        return [
          {
            v: 'items',
            of: argument === undefined ? [] : this.typeValues(argument, context, depth),
          },
        ];
      }
      const valueType = type.args[1];
      if ((MAP_TYPES.has(first) || first === 'Record') && valueType !== undefined) {
        const values = this.typeValues(valueType, context, depth);
        return values.length === 0 ? [] : [{ v: first === 'Record' ? 'dict' : 'map', of: values }];
      }
      return [];
    }
    for (const part of rest) {
      values = values.flatMap((value) => this.memberValues(value, part, depth));
    }
    return unique(
      values.flatMap((value): TsValue[] => {
        switch (value.v) {
          case 'class':
            return [this.instanceOf(value.cls, type.args, context, depth)];
          case 'instance':
          case 'items':
            return [value];
          default:
            return [];
        }
      }),
    );
  }

  /**
   * Resolves a name of a module's scope: its functions, classes, interfaces,
   * variables and type aliases, then its imports (following re-exports).
   *
   * @param file - Module.
   * @param name - Name.
   * @param depth - Current nesting.
   * @returns What the name may be.
   */
  private lookupName(file: RelPath, name: string, depth: number): TsValue[] {
    const found = this.names.get(file)?.get(name);
    if (found !== undefined) {
      return found ?? [];
    }
    return this.cached(this.names, file, name, depth, () => this.computeName(file, name, depth));
  }

  /**
   * Uncached {@link lookupName}.
   *
   * @param file - Module.
   * @param name - Name.
   * @param depth - Current nesting.
   * @returns What the name may be.
   */
  private computeName(file: RelPath, name: string, depth: number): TsValue[] {
    const index = this.indexOf(file);
    const tables = this.tablesOf(file);
    if (index === undefined || tables === undefined) {
      return [];
    }
    const fn = tables.functions.get(name);
    if (fn !== undefined) {
      return [{ v: 'function', fn, file }];
    }
    if (tables.classes.has(name)) {
      return [{ v: 'class', cls: { file, name } }];
    }
    const typescript = index.parsed.typescript;
    const variable = own(typescript?.variables, name);
    if (variable !== undefined) {
      return this.evaluate(variable, { file }, depth);
    }
    const alias = own(typescript?.aliases, name);
    if (alias !== undefined) {
      return this.typeValues(alias, { file }, depth);
    }
    const binding = index.bindings.get(name);
    if (binding === undefined) {
      return [];
    }
    if (binding.binding.kind === 'namespace') {
      return [
        {
          v: 'module',
          file: binding.targetFile,
          ...(binding.syntax === 'require' ? { require: true } : {}),
        },
      ];
    }
    return this.exportedValues(binding.targetFile, binding.binding.importedName, depth + 1);
  }

  /**
   * Resolves a name exported by a module: its own exports, then named and
   * namespace re-exports, then `export *`.
   *
   * @param file - Exporting module.
   * @param exportName - Exported name.
   * @param depth - Current nesting.
   * @returns What the export may be.
   */
  private exportedValues(file: RelPath, exportName: string, depth: number): TsValue[] {
    const found = this.exported.get(file)?.get(exportName);
    if (found !== undefined) {
      return found ?? [];
    }
    return this.cached(this.exported, file, exportName, depth, () => {
      const index = this.indexOf(file);
      if (index === undefined) {
        return [];
      }
      const local = index.exports.get(exportName);
      if (local !== undefined) {
        return this.lookupName(file, local, depth + 1);
      }
      const reexport = index.reexports.get(exportName);
      if (reexport !== undefined) {
        return reexport.binding.kind === 'namespace'
          ? [{ v: 'module', file: reexport.targetFile }]
          : this.exportedValues(reexport.targetFile, reexport.binding.importedName, depth + 1);
      }
      if (exportName === 'default') {
        return [];
      }
      for (const star of index.starReexports) {
        const values = this.exportedValues(star, exportName, depth + 1);
        if (values.length > 0) {
          return values;
        }
      }
      return [];
    });
  }

  /**
   * Runs a lookup once per resolver, stopping on cycles.
   *
   * @param cache - Lookups by file, then by name.
   * @param file - File looked into.
   * @param name - Name looked up.
   * @param depth - Current nesting.
   * @param compute - Uncached lookup.
   * @returns The values.
   */
  private cached(
    cache: Map<RelPath, Map<string, TsValue[] | null>>,
    file: RelPath,
    name: string,
    depth: number,
    compute: () => TsValue[],
  ): TsValue[] {
    let byName = cache.get(file);
    if (byName === undefined) {
      byName = new Map();
      cache.set(file, byName);
    }
    const found = byName.get(name);
    if (found !== undefined) {
      return found ?? []; // `null`: a cycle.
    }
    if (depth > MAX_DEPTH) {
      return [];
    }
    byName.set(name, null);
    let values: TsValue[] = [];
    try {
      values = compute();
    } finally {
      byName.set(name, values);
    }
    return values;
  }

  /**
   * Values of `value.name`.
   *
   * @param value - Object.
   * @param name - Property name.
   * @param depth - Current nesting.
   * @returns What the property may be.
   */
  private memberValues(value: TsValue, name: string, depth: number): TsValue[] {
    switch (value.v) {
      case 'module':
        return this.exportedValues(value.file, name, depth);
      case 'object': {
        const fn = this.tablesOf(value.file)?.methods.get(value.name)?.get(name);
        return fn === undefined ? [] : [{ v: 'function', fn, file: value.file }];
      }
      case 'shape': {
        const field = own(value.fields, name);
        return field === undefined ? [] : this.typeValues(field, value.context, depth);
      }
      case 'dict':
        return [...value.of];
      case 'function':
      case 'items':
      case 'map':
      case 'callable':
        return [];
      default:
        break;
    }
    const member = this.findMember(value, name);
    if (member === undefined) {
      return [];
    }
    const bindings =
      value.v === 'instance'
        ? this.bindingsFor(value.cls, value.args, member.owner, depth)
        : undefined;
    if (member.kind === 'field') {
      const self = value.v === 'class' ? member.owner : value.cls;
      return this.fieldValues(member.owner, name, self, bindings, depth);
    }
    const fnValue: TsValue = {
      v: 'function',
      fn: member.fn,
      file: member.owner.file,
      owner: member.owner,
      ...(bindings === undefined ? {} : { bindings }),
      ...(value.v === 'super' ? { viaSuper: true } : {}),
    };
    // Reading a getter gives what it returns.
    return member.fn.parsed.typescript?.getter === true && value.v !== 'class'
      ? this.resultOf(fnValue, depth)
      : [fnValue];
  }

  /**
   * Finds a member of a class, an instance or `super` along the classes and
   * interfaces it derives from.
   *
   * @param value - Class, instance or `super`.
   * @param name - Member name.
   * @returns The method or field, if any.
   */
  private findMember(
    value: TsValue,
    name: string,
  ):
    | { readonly kind: 'method'; readonly fn: IndexedFunction; readonly owner: ClassRef }
    | { readonly kind: 'field'; readonly owner: ClassRef }
    | undefined {
    if (value.v !== 'class' && value.v !== 'instance' && value.v !== 'super') {
      return undefined;
    }
    const order = this.mro(value.cls);
    for (const cls of value.v === 'super' ? order.slice(1) : order) {
      const tables = this.tablesOf(cls.file);
      const method = tables?.methods.get(cls.name)?.get(name);
      if (method !== undefined) {
        return { kind: 'method', fn: method, owner: cls };
      }
      if (own(tables?.classes.get(cls.name)?.fields, name) !== undefined) {
        return { kind: 'field', owner: cls };
      }
    }
    return undefined;
  }

  /**
   * Values of a field.
   *
   * @param owner - Class that declares it.
   * @param name - Field name.
   * @param self - Class `this` stands for (the instance's own class).
   * @param bindings - Type arguments of the owner's type parameters.
   * @param depth - Current nesting.
   * @returns What the field may hold.
   */
  private fieldValues(
    owner: ClassRef,
    name: string,
    self: ClassRef,
    bindings: Bindings | undefined,
    depth: number,
  ): TsValue[] {
    const key = `${owner.file}#${owner.name}.${name}@${self.file}#${self.name}<${bindingsKey(bindings)}>`;
    const cached = this.fieldCache.get(key);
    if (cached !== undefined) {
      return cached;
    }
    const expr = own(this.tablesOf(owner.file)?.classes.get(owner.name)?.fields, name);
    if (expr === undefined || this.active.has(key)) {
      return [];
    }
    this.active.add(key);
    try {
      const values = this.evaluate(
        expr,
        { file: owner.file, cls: self, ...(bindings === undefined ? {} : { bindings }) },
        depth,
      );
      this.fieldCache.set(key, values);
      return values;
    } finally {
      this.active.delete(key);
    }
  }

  /**
   * What calling a value returns.
   *
   * @param value - Called value.
   * @param depth - Current nesting.
   * @returns The declared or returned values of functions.
   */
  private resultOf(value: TsValue, depth: number): TsValue[] {
    if (value.v === 'module' && value.require === true) {
      return this.exportedValues(value.file, 'default', depth).flatMap((exported) =>
        exported.v === 'function' ? this.resultOf(exported, depth) : [],
      );
    }
    if (value.v === 'callable') {
      return this.typeValues(value.type.returns, value.context, depth);
    }
    if (value.v !== 'function') {
      return [];
    }
    const key = `${value.fn.id}<${bindingsKey(value.bindings)}>`;
    const cached = this.resultCache.get(key);
    if (cached !== undefined) {
      return cached;
    }
    const returns = value.fn.parsed.typescript?.returns;
    if (returns === undefined || this.active.has(key)) {
      return [];
    }
    this.active.add(key);
    try {
      const values = this.evaluate(returns, this.contextOf(value), depth);
      this.resultCache.set(key, values);
      return values;
    } finally {
      this.active.delete(key);
    }
  }

  /**
   * Context of a function's own code.
   *
   * @param value - Function value.
   * @returns Its file and class.
   */
  private contextOf(value: Extract<TsValue, { v: 'function' }>): Context {
    if (value.owner !== undefined) {
      return {
        file: value.file,
        cls: value.owner,
        ...(value.bindings === undefined ? {} : { bindings: value.bindings }),
      };
    }
    const className = value.fn.parsed.className;
    return className === undefined
      ? { file: value.file }
      : { file: value.file, cls: { file: value.file, name: className } };
  }

  /**
   * Classes and interfaces a class derives from, depth first: the class,
   * its base class chain, then the interfaces each level implements.
   *
   * @param cls - Class or interface.
   * @returns The class and its project bases.
   */
  private mro(cls: ClassRef): ClassRef[] {
    const key = `${cls.file}#${cls.name}`;
    const cached = this.mroCache.get(key);
    if (cached !== undefined) {
      return cached;
    }
    const order: ClassRef[] = [];
    const seen = new Set<string>();
    /**
     * Adds a class and its bases.
     *
     * @param current - Class to add.
     * @param level - Inheritance depth.
     */
    const visit = (current: ClassRef, level: number): void => {
      const currentKey = `${current.file}#${current.name}`;
      if (seen.has(currentKey) || level > MAX_DEPTH) {
        return;
      }
      seen.add(currentKey);
      order.push(current);
      for (const parent of this.parentsOf(current)) {
        visit(parent.cls, level + 1);
      }
    };
    visit(cls, 0);
    this.mroCache.set(key, order);
    return order;
  }

  /**
   * The class itself and its base classes (no interfaces).
   *
   * @param cls - Class.
   * @returns The chain of classes, nearest first.
   */
  private classChain(cls: ClassRef): ClassRef[] {
    const chain: ClassRef[] = [];
    const seen = new Set<string>();
    for (let current: ClassRef | undefined = cls; current !== undefined;) {
      const key = `${current.file}#${current.name}`;
      if (seen.has(key) || chain.length > MAX_DEPTH) {
        break;
      }
      seen.add(key);
      if (this.tablesOf(current.file)?.classes.get(current.name)?.kind !== 'class') {
        break;
      }
      chain.push(current);
      current = this.basesOf(current)[0];
    }
    return chain;
  }

  /**
   * Classes or interfaces a class or interface extends.
   *
   * @param cls - Class or interface.
   * @returns Its bases.
   */
  private basesOf(cls: ClassRef): ClassRef[] {
    return this.parentsOf(cls, false).map((parent) => parent.cls);
  }

  /**
   * Classes and interfaces a class or interface derives from: its bases
   * (`extends`), then, unless only bases are asked for, what it implements.
   *
   * @param cls - Class or interface.
   * @param withImplemented - Whether to include `implements`.
   * @returns The parents with the type arguments passed to them.
   */
  private parentsOf(cls: ClassRef, withImplemented = true): Parent[] {
    const declared = this.classDecl(cls);
    if (declared === undefined) {
      return [];
    }
    const parents: Parent[] = [];
    for (const base of declared.bases) {
      const args =
        base.t === 'type' && base.type.k === 'ref' ? base.type.args : (declared.baseArgs ?? []);
      for (const value of this.evaluate(base, { file: cls.file }, 0)) {
        if (value.v === 'class' || value.v === 'instance') {
          parents.push({ cls: value.cls, args });
        }
      }
    }
    if (withImplemented) {
      for (const type of declared.implements) {
        const args = type.k === 'ref' ? type.args : [];
        for (const value of this.typeValues(type, { file: cls.file }, 0)) {
          if (value.v === 'instance') {
            parents.push({ cls: value.cls, args });
          }
        }
      }
    }
    return parents;
  }

  /**
   * Declaration of a class or interface.
   *
   * @param cls - Class.
   * @returns Its model, if it is a TypeScript class or interface.
   */
  private classDecl(cls: ClassRef): TsClass | undefined {
    return this.tablesOf(cls.file)?.classes.get(cls.name);
  }

  /**
   * An instance of a class, its type parameters bound to type arguments.
   *
   * @param cls - Class.
   * @param args - Type arguments (`Registry<Repo>`).
   * @param context - Where the arguments are written.
   * @param depth - Current nesting.
   * @returns The instance.
   */
  private instanceOf(
    cls: ClassRef,
    args: readonly TsType[],
    context: Context,
    depth: number,
  ): TsValue {
    const bindings = this.bindParams(cls, args, context, depth);
    return bindings === undefined ? { v: 'instance', cls } : { v: 'instance', cls, args: bindings };
  }

  /**
   * Binds the type parameters of a class to type arguments.
   *
   * @param cls - Class.
   * @param args - Type arguments.
   * @param context - Where the arguments are written.
   * @param depth - Current nesting.
   * @returns The bindings, or `undefined` when nothing is bound.
   */
  private bindParams(
    cls: ClassRef,
    args: readonly TsType[],
    context: Context,
    depth: number,
  ): Bindings | undefined {
    const params = this.classDecl(cls)?.typeParams;
    if (params === undefined || args.length === 0 || depth > MAX_DEPTH) {
      return undefined;
    }
    const bindings = new Map<string, readonly TsValue[]>();
    params.forEach((param, index) => {
      const arg = args[index];
      const values = arg === undefined ? [] : this.typeValues(arg, context, depth + 1);
      if (values.length > 0) {
        bindings.set(param, values);
      }
    });
    return bindings.size === 0 ? undefined : bindings;
  }

  /**
   * Type arguments of a base class or interface as seen from an instance of
   * a derived class (`class Repo extends Base<Order>`: `Base`'s `T` is an `Order`).
   *
   * @param start - Class of the instance.
   * @param args - Type arguments of the instance.
   * @param owner - Base class whose member is read.
   * @param depth - Current nesting.
   * @returns The bindings of `owner`'s type parameters.
   */
  private bindingsFor(
    start: ClassRef,
    args: Bindings | undefined,
    owner: ClassRef,
    depth: number,
  ): Bindings | undefined {
    if (sameClass(start, owner)) {
      return args;
    }
    if (this.classDecl(owner)?.typeParams === undefined) {
      return undefined;
    }
    const seen = new Set([`${start.file}#${start.name}`]);
    const pending: { readonly cls: ClassRef; readonly bindings: Bindings | undefined }[] = [
      { cls: start, bindings: args },
    ];
    for (let step = 0; step < pending.length && step <= MAX_DEPTH * 4; step += 1) {
      const current = pending[step];
      if (current === undefined) {
        break;
      }
      for (const parent of this.parentsOf(current.cls)) {
        const key = `${parent.cls.file}#${parent.cls.name}`;
        if (seen.has(key)) {
          continue;
        }
        seen.add(key);
        const context: Context = {
          file: current.cls.file,
          cls: current.cls,
          ...(current.bindings === undefined ? {} : { bindings: current.bindings }),
        };
        const bindings = this.bindParams(parent.cls, parent.args, context, depth);
        if (sameClass(parent.cls, owner)) {
          return bindings;
        }
        pending.push({ cls: parent.cls, bindings });
      }
    }
    return undefined;
  }

  /**
   * The instance `this` stands for in a context.
   *
   * @param context - Context inside a class.
   * @returns The instance, with the type arguments of the context.
   */
  private selfOf(context: Context): TsValue {
    const cls = context.cls ?? { file: context.file, name: '' };
    return context.bindings === undefined
      ? { v: 'instance', cls }
      : { v: 'instance', cls, args: context.bindings };
  }

  /**
   * Index of a file, recording the lookup.
   *
   * @param file - Path.
   * @returns The index, if the file is in the workspace.
   */
  private indexOf(file: RelPath): FileIndex | undefined {
    this.consulted.add(file);
    return this.workspace.get(file);
  }

  /**
   * Lookup tables of a TypeScript module, recording the lookup once.
   *
   * @param file - Path.
   * @returns The tables, or `undefined` for files that are not TypeScript modules.
   */
  private tablesOf(file: RelPath): ModuleTables | undefined {
    const cached = this.tables.get(file);
    if (cached !== undefined) {
      return cached ?? undefined; // Recorded as consulted on the first lookup.
    }
    const index = this.indexOf(file);
    const tables = index === undefined ? undefined : moduleTablesOf(index);
    this.tables.set(file, tables ?? null);
    return tables;
  }
}
