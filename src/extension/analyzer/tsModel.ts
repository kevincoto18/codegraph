/**
 * TypeScript-specific analysis data: what the parser records about classes,
 * interfaces, signatures and every use of a name, for the linker to evaluate
 * with types (see `tsResolver.ts`).
 *
 * @remarks Plain JSON-serializable data: it is stored in the parse cache.
 */

/** A type as written in an annotation, reduced to what can name a project type. */
export type TsType =
  /** A named type (`Repo`, `ns.Repo`) with its type arguments (`Promise<Order>`). */
  | { readonly k: 'ref'; readonly path: readonly string[]; readonly args: readonly TsType[] }
  /** An array or tuple: iterating it gives one of `of` (`Order[]`, `[A, B]`). */
  | { readonly k: 'array'; readonly of: readonly TsType[] }
  /** One of several types (`A | B`, `A & B`). */
  | { readonly k: 'union'; readonly of: readonly TsType[] }
  /** A function type: its parameter types and its result. */
  | { readonly k: 'fn'; readonly params: readonly TsType[]; readonly returns: TsType }
  /** An object type literal (`{ repo: Repo; path: string }`): its property types. */
  | { readonly k: 'object'; readonly fields: Readonly<Record<string, TsType>> }
  /** `this`: the class the member belongs to. */
  | { readonly k: 'this' }
  /**
   * A type parameter of the enclosing class or interface: what the type
   * arguments of the instance bind it to, or its constraint `of`.
   */
  | { readonly k: 'param'; readonly name: string; readonly of: TsType }
  /** Anything that cannot name a project type (primitives, type parameters…). */
  | { readonly k: 'none' };

/**
 * An expression whose value the linker evaluates. Local variables are
 * replaced by what was assigned to them, so the linker only sees module
 * names, `this`, property accesses, calls and types.
 */
export type TsExpr =
  /** A name of the module scope: function, class, variable or import. */
  | { readonly t: 'name'; readonly name: string }
  /** The instance a method runs on. */
  | { readonly t: 'this' }
  /** `super`: the instance seen through the base class. */
  | { readonly t: 'super' }
  /** `of.name` (also `of?.name` and `of['name']`). */
  | { readonly t: 'prop'; readonly of: TsExpr; readonly name: string }
  /** The result of calling `of`. */
  | { readonly t: 'call'; readonly of: TsExpr }
  /** The result of `new of<args>(...)`. */
  | { readonly t: 'new'; readonly of: TsExpr; readonly args?: readonly TsType[] }
  /** A value of a declared type (annotations, `as T`). */
  | { readonly t: 'type'; readonly type: TsType }
  /** An element of `of` (`for (x of of)`, `of[i]`, array destructuring). */
  | { readonly t: 'elem'; readonly of: TsExpr }
  /** An array whose elements are `of` (`[a, b]`, `[...xs]`). */
  | { readonly t: 'array'; readonly of: TsExpr }
  /**
   * Parameter `param` of a callback passed as argument `arg` of a call to
   * `callee` (`new callee(...)` when `isNew`): its type comes from the
   * callee's signature, or from the elements of an array for array methods.
   */
  | {
      readonly t: 'param';
      readonly callee: TsExpr;
      readonly arg: number;
      readonly param: number;
      readonly isNew?: boolean;
    }
  /** The module of `import('x')` or `require('x')`. */
  | { readonly t: 'import'; readonly specifier: string; readonly require?: boolean }
  /** The object literal assigned to a module constant, whose methods are nodes. */
  | { readonly t: 'object'; readonly name: string }
  /** Any of several values (conditionals, `??`, reassigned variables). */
  | { readonly t: 'any'; readonly of: readonly TsExpr[] }
  /** A value that cannot be known. */
  | { readonly t: 'unknown' };

/**
 * How a name is used:
 * - `call`: `expr` is called (`expr(...)`, also as a decorator or a JSX tag);
 * - `new`: `expr` is instantiated (`new expr(...)`), or `super(...)`;
 * - `ref`: `expr` is passed as a value and called later (callbacks, handlers);
 * - `read`: `expr` is a property read, which runs code when it is a getter.
 */
export type TsUseKind = 'call' | 'new' | 'ref' | 'read';

/** A use of a name inside a function or at the module level. */
export interface TsUse {
  readonly kind: TsUseKind;
  readonly expr: TsExpr;
  /** 1-based line. */
  readonly line: number;
}

/** TypeScript details of a function, method or signature. */
export interface TsFunctionInfo {
  /** Declared return type, or what its `return` statements return. */
  readonly returns?: TsExpr;
  /** Declared parameter types, by position (for callbacks passed to it). */
  readonly params?: readonly TsType[];
  /** A getter: reading the property runs it. */
  readonly getter?: boolean;
  /** An abstract method or an interface method: implementations run instead. */
  readonly abstract?: boolean;
  /** Names used by the body, decorators and default values. */
  readonly uses: readonly TsUse[];
}

/** A class or interface of a module. */
export interface TsClass {
  readonly name: string;
  readonly kind: 'class' | 'interface';
  /** `extends` of a class (a value) or of an interface (types). */
  readonly bases: readonly TsExpr[];
  /** Type arguments of the `extends` of a class (`extends Base<Order>`). */
  readonly baseArgs?: readonly TsType[];
  /** `implements` of a class. */
  readonly implements: readonly TsType[];
  /** Names of its type parameters, in order. */
  readonly typeParams?: readonly string[];
  /** Properties with their declared type or assigned value. */
  readonly fields: Readonly<Record<string, TsExpr>>;
  /** 1-based line. */
  readonly line: number;
}

/** TypeScript details of a module. */
export interface TsModuleInfo {
  readonly classes: readonly TsClass[];
  /** Module-level variables with their declared type or value. */
  readonly variables: Readonly<Record<string, TsExpr>>;
  /** Type aliases (`type Repo = A | B`). */
  readonly aliases: Readonly<Record<string, TsType>>;
  /** Uses in module-level code (outside functions). */
  readonly uses: readonly TsUse[];
}
