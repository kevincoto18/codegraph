/**
 * Builds the TypeScript model of a file (see `tsModel.ts`): walks every
 * function body and the module-level code once, replaces local variables by
 * what was assigned to them, and records every call, instantiation, getter
 * read and function reference together with the classes, interfaces and
 * module variables the linker needs to evaluate them with types.
 *
 * @remarks Single-file and syntax-only (no type checker), like the rest of
 * the parser: whatever cannot be known locally is left to the linker.
 */
import * as ts from 'typescript';

import type { TsClass, TsExpr, TsFunctionInfo, TsModuleInfo, TsType, TsUse } from './tsModel';

/** Syntax kinds (read once: the bundled `ts` namespace has a getter per property). */
const SK = ts.SyntaxKind;

/** Visits the children of a node (read once, see {@link SK}). */
const forEachChild = ts.forEachChild;

/** First and last syntax kinds of type nodes. */
const FIRST_TYPE_NODE = SK.FirstTypeNode;
const LAST_TYPE_NODE = SK.LastTypeNode;

/** First and last assignment operators (`=`, `+=`…). */
const FIRST_ASSIGNMENT = SK.FirstAssignment;
const LAST_ASSIGNMENT = SK.LastAssignment;

/** A function-like node that becomes a graph node, as found by the parser. */
export interface TsFunctionSource {
  /** Signature, parameters and body (absent for abstract and interface methods). */
  readonly fn: ts.SignatureDeclaration;
  /** Class, interface or object literal constant the function belongs to. */
  readonly className?: string;
  /** What `className` names; `this` is the instance only in class members. */
  readonly memberOf?: 'class' | 'interface' | 'object';
  /** A getter: reading the property runs it. */
  readonly getter?: boolean;
  /** An abstract method or an interface method. */
  readonly abstract?: boolean;
  /** A setter whose body is merged into its getter. */
  readonly setter?: ts.SignatureDeclaration;
}

/** The TypeScript model of a file. */
export interface TsFileModel {
  /** Details of each function source, in the same order. */
  readonly functions: readonly TsFunctionInfo[];
  readonly module: TsModuleInfo;
  /** `import('x')` calls: specifier and 1-based line. */
  readonly dynamicImports: readonly (readonly [string, number])[];
}

/** Largest expression kept; bigger ones are replaced by `unknown`. */
const MAX_EXPR_SIZE = 40;

/** Most alternatives kept in an `any` expression. */
const MAX_ALTERNATIVES = 6;

/** Most return expressions kept for a function without a declared return type. */
const MAX_RETURNS = 4;

/** Deepest type converted; deeper parts become `none`. */
const MAX_TYPE_DEPTH = 6;

/** The unknown value (shared). */
const UNKNOWN: TsExpr = { t: 'unknown' };

/** `this` (shared). */
const THIS: TsExpr = { t: 'this' };

/** `super` (shared). */
const SUPER: TsExpr = { t: 'super' };

/**
 * Shares identical expressions of a file (hash-consing): the parse cache
 * keeps one object for each, so the model stays small and fast to load.
 */
class Interner {
  private readonly names = new Map<string, TsExpr>();
  private readonly props = new Map<TsExpr, Map<string, TsExpr>>();
  private readonly calls = new Map<TsExpr, TsExpr>();
  private readonly elems = new Map<TsExpr, TsExpr>();

  /**
   * A module-scope name.
   *
   * @param name - Name.
   * @returns The shared expression.
   */
  public name(name: string): TsExpr {
    let expr = this.names.get(name);
    if (expr === undefined) {
      expr = { t: 'name', name };
      this.names.set(name, expr);
    }
    return expr;
  }

  /**
   * `of.name`.
   *
   * @param of - Object (already shared).
   * @param name - Property name.
   * @returns The shared expression.
   */
  public prop(of: TsExpr, name: string): TsExpr {
    let byName = this.props.get(of);
    if (byName === undefined) {
      byName = new Map();
      this.props.set(of, byName);
    }
    let expr = byName.get(name);
    if (expr === undefined) {
      expr = { t: 'prop', of, name };
      byName.set(name, expr);
    }
    return expr;
  }

  /**
   * The result of calling `of`.
   *
   * @param of - Callee (already shared).
   * @returns The shared expression.
   */
  public call(of: TsExpr): TsExpr {
    let expr = this.calls.get(of);
    if (expr === undefined) {
      expr = { t: 'call', of };
      this.calls.set(of, expr);
    }
    return expr;
  }

  /**
   * An element of `of`.
   *
   * @param of - Collection (already shared).
   * @returns The shared expression.
   */
  public elem(of: TsExpr): TsExpr {
    let expr = this.elems.get(of);
    if (expr === undefined) {
      expr = { t: 'elem', of };
      this.elems.set(of, expr);
    }
    return expr;
  }
}

/** A type that names nothing (shared). */
const NONE: TsType = { k: 'none' };

/** Name of the CommonJS loader function. */
const REQUIRE_IDENTIFIER = 'require';

/**
 * Local variables of a block or function. Module-level names are not
 * scoped: they stay `name` expressions resolved by the linker.
 */
class Scope {
  private readonly vars = new Map<string, TsExpr>();

  /**
   * Creates a scope.
   *
   * @param parent - Enclosing scope, `null` for the outermost local scope.
   */
  public constructor(private readonly parent: Scope | null) {}

  /**
   * Finds the current value of a local variable.
   *
   * @param name - Variable name.
   * @returns Its value, or `undefined` when the name is not local.
   */
  public lookup(name: string): TsExpr | undefined {
    return this.vars.get(name) ?? this.parent?.lookup(name);
  }

  /**
   * Declares a local variable.
   *
   * @param name - Variable name.
   * @param value - Initial value.
   */
  public declare(name: string, value: TsExpr): void {
    this.vars.set(name, bounded(value));
  }

  /**
   * Assigns a local variable: it may now hold the new value too.
   *
   * @param name - Variable name.
   * @param value - Assigned value.
   * @returns `false` when the name is not local.
   */
  public assign(name: string, value: TsExpr): boolean {
    const current = this.vars.get(name);
    if (current === undefined) {
      return this.parent?.assign(name, value) ?? false;
    }
    this.vars.set(name, bounded(anyOf([current, value])));
    return true;
  }
}

/** Type parameters in scope, with the type their constraint names (`none` without one). */
type TypeParams = ReadonlyMap<string, TsType>;

/** No type parameters (shared). */
const NO_TYPE_PARAMS: TypeParams = new Map();

/** Most properties kept from an object type literal. */
const MAX_TYPE_FIELDS = 24;

/** Where a walked node is and where its uses go. */
interface Context {
  readonly uses: TsUse[];
  /** Local variables (`null` at the module level). */
  readonly scope: Scope | null;
  /** Whether `this` is the instance of the enclosing top-level class. */
  readonly inClass: boolean;
  /**
   * What `this` stands for when it is not the method's instance: the class
   * (static initializers) or a new instance (initializers of a class without
   * a constructor node, which run at the module level).
   */
  readonly thisValue?: TsExpr;
  /** Type parameters in scope, with their constraint (`T extends Repo`). */
  readonly typeParams: TypeParams;
  /** Collects the function's own `return` expressions, when needed. */
  readonly returns: TsExpr[] | null;
  /** Collects `this.x = …` of the enclosing top-level class. */
  readonly fields: Map<string, TsExpr[]> | null;
  /** Shares identical expressions of the file. */
  readonly intern: Interner;
  /** Collects `import('x')` calls of the file. */
  readonly dynamicImports: [string, number][];
  readonly sourceFile: ts.SourceFile;
}

// ---------------------------------------------------------------------------
// Expressions
// ---------------------------------------------------------------------------

/**
 * Counts the nodes of an expression, stopping past a limit.
 *
 * @param expr - Expression.
 * @param limit - Count beyond which counting stops.
 * @returns The node count (at most `limit + 1`).
 */
function sizeOf(expr: TsExpr, limit: number): number {
  switch (expr.t) {
    case 'prop':
    case 'call':
    case 'new':
    case 'elem':
    case 'array':
      return 1 + sizeOf(expr.of, limit - 1);
    case 'param':
      return 1 + sizeOf(expr.callee, limit - 1);
    case 'type':
      return 2;
    case 'any': {
      let total = 1;
      for (const part of expr.of) {
        total += sizeOf(part, limit - total);
        if (total > limit) {
          return total;
        }
      }
      return total;
    }
    default:
      return 1;
  }
}

/**
 * Replaces expressions that grew too big by `unknown`.
 *
 * @param expr - Expression.
 * @returns The expression, or `unknown`.
 */
function bounded(expr: TsExpr): TsExpr {
  return sizeOf(expr, MAX_EXPR_SIZE) > MAX_EXPR_SIZE ? UNKNOWN : expr;
}

/**
 * Combines alternatives, flattening nested `any`, dropping unknown and
 * duplicate parts.
 *
 * @param parts - Alternatives.
 * @returns One expression.
 */
function anyOf(parts: readonly TsExpr[]): TsExpr {
  const kept = new Map<string, TsExpr>();
  for (const part of parts.flatMap((value) => (value.t === 'any' ? value.of : [value]))) {
    if (part.t !== 'unknown' && kept.size < MAX_ALTERNATIVES) {
      kept.set(JSON.stringify(part), part);
    }
  }
  const values = [...kept.values()];
  if (values.length === 0) {
    return UNKNOWN;
  }
  return values.length === 1 ? (values[0] ?? UNKNOWN) : { t: 'any', of: values };
}

/**
 * Whether an expression starts from something known (a name, `this`, a
 * type…), so recording a use of it can lead somewhere.
 *
 * @param expr - Expression.
 * @returns `false` when it derives from an unknown value.
 */
function isKnown(expr: TsExpr): boolean {
  switch (expr.t) {
    case 'prop':
    case 'call':
    case 'new':
    case 'elem':
    case 'array':
      return isKnown(expr.of);
    case 'any':
      return expr.of.some(isKnown);
    case 'type':
      return expr.type.k !== 'none';
    case 'unknown':
      return false;
    default:
      return true;
  }
}

/**
 * Strips wrappers that do not change the runtime value.
 *
 * @param expression - Expression.
 * @returns The innermost expression.
 */
function unwrap(expression: ts.Expression): ts.Expression {
  let current = expression;
  for (;;) {
    switch (current.kind) {
      case SK.ParenthesizedExpression:
      case SK.NonNullExpression:
      case SK.SatisfiesExpression:
      case SK.AwaitExpression:
        current = (current as ts.ParenthesizedExpression).expression;
        break;
      default:
        return current;
    }
  }
}

/**
 * Static text of a property name.
 *
 * @param name - Property name.
 * @returns Its text, or `null` for computed names.
 */
function propertyName(name: ts.PropertyName | ts.MemberName): string | null {
  if (
    ts.isIdentifier(name) ||
    ts.isPrivateIdentifier(name) ||
    ts.isStringLiteral(name) ||
    ts.isNumericLiteral(name)
  ) {
    return name.text;
  }
  return null;
}

/**
 * Whether an expression defines a function.
 *
 * @param expression - Expression (unwrapped).
 * @returns `true` for arrow functions and function expressions.
 */
function isFunctionValue(
  expression: ts.Expression,
): expression is ts.ArrowFunction | ts.FunctionExpression {
  return expression.kind === SK.ArrowFunction || expression.kind === SK.FunctionExpression;
}

/**
 * The specifier of `require('x')`.
 *
 * @param expression - Expression (unwrapped).
 * @returns The specifier, or `null`.
 */
function requireSpecifier(expression: ts.Expression): string | null {
  if (
    !ts.isCallExpression(expression) ||
    !ts.isIdentifier(expression.expression) ||
    expression.expression.text !== REQUIRE_IDENTIFIER
  ) {
    return null;
  }
  const [argument] = expression.arguments;
  return argument !== undefined && ts.isStringLiteralLike(argument) ? argument.text : null;
}

/**
 * Converts an expression into what the linker evaluates.
 *
 * @param node - Expression.
 * @param context - Where it appears.
 * @returns The expression model.
 */
function toExpr(node: ts.Expression, context: Context): TsExpr {
  return bounded(convertExpr(node, context));
}

/**
 * Unbounded {@link toExpr}.
 *
 * @param node - Expression.
 * @param context - Where it appears.
 * @returns The expression model.
 */
function convertExpr(node: ts.Expression, context: Context): TsExpr {
  const expression = unwrap(node);
  switch (expression.kind) {
    case SK.Identifier: {
      const name = (expression as ts.Identifier).text;
      return name === 'undefined'
        ? UNKNOWN
        : (context.scope?.lookup(name) ?? context.intern.name(name));
    }
    case SK.ThisKeyword:
      return context.inClass ? (context.thisValue ?? THIS) : UNKNOWN;
    case SK.SuperKeyword:
      return context.inClass ? SUPER : UNKNOWN;
    case SK.PropertyAccessExpression: {
      const access = expression as ts.PropertyAccessExpression;
      return context.intern.prop(convertExpr(access.expression, context), access.name.text);
    }
    case SK.ElementAccessExpression: {
      const access = expression as ts.ElementAccessExpression;
      const of = convertExpr(access.expression, context);
      const key = access.argumentExpression;
      return key.kind === SK.StringLiteral || key.kind === SK.NoSubstitutionTemplateLiteral
        ? context.intern.prop(of, (key as ts.StringLiteralLike).text)
        : context.intern.elem(of);
    }
    case SK.CallExpression:
      return convertCall(expression as ts.CallExpression, context);
    case SK.NewExpression: {
      const creation = expression as ts.NewExpression;
      const of = convertExpr(creation.expression, context);
      const args = (creation.typeArguments ?? []).map((arg) => toType(arg, context.typeParams, 0));
      return args.some((arg) => arg.k !== 'none') ? { t: 'new', of, args } : { t: 'new', of };
    }
    case SK.AsExpression:
    case SK.TypeAssertionExpression: {
      const assertion = expression as ts.AsExpression;
      const type = toType(assertion.type, context.typeParams, 0);
      return type.k === 'none' ? convertExpr(assertion.expression, context) : { t: 'type', type };
    }
    case SK.ConditionalExpression: {
      const conditional = expression as ts.ConditionalExpression;
      return anyOf([
        convertExpr(conditional.whenTrue, context),
        convertExpr(conditional.whenFalse, context),
      ]);
    }
    case SK.BinaryExpression:
      return convertBinary(expression as ts.BinaryExpression, context);
    case SK.ArrayLiteralExpression:
      return {
        t: 'array',
        of: anyOf(
          (expression as ts.ArrayLiteralExpression).elements.map((element) =>
            element.kind === SK.SpreadElement
              ? { t: 'elem', of: convertExpr((element as ts.SpreadElement).expression, context) }
              : convertExpr(element, context),
          ),
        ),
      };
    default:
      return UNKNOWN;
  }
}

/**
 * Converts a call: `require('x')` and `import('x')` are modules.
 *
 * @param call - Call expression.
 * @param context - Where it appears.
 * @returns The expression model.
 */
function convertCall(call: ts.CallExpression, context: Context): TsExpr {
  const required = requireSpecifier(call);
  if (required !== null) {
    return { t: 'import', specifier: required, require: true };
  }
  if (call.expression.kind === SK.ImportKeyword) {
    const [argument] = call.arguments;
    return argument !== undefined && ts.isStringLiteralLike(argument)
      ? { t: 'import', specifier: argument.text }
      : UNKNOWN;
  }
  return context.intern.call(convertExpr(call.expression, context));
}

/**
 * Converts a binary expression: `a ?? b` and `a || b` may be either side,
 * `a && b` and assignments give the right side.
 *
 * @param binary - Binary expression.
 * @param context - Where it appears.
 * @returns The expression model.
 */
function convertBinary(binary: ts.BinaryExpression, context: Context): TsExpr {
  switch (binary.operatorToken.kind) {
    case SK.QuestionQuestionToken:
    case SK.BarBarToken:
      return anyOf([convertExpr(binary.left, context), convertExpr(binary.right, context)]);
    case SK.AmpersandAmpersandToken:
    case SK.EqualsToken:
    case SK.CommaToken:
    case SK.QuestionQuestionEqualsToken:
      return convertExpr(binary.right, context);
    default:
      return UNKNOWN;
  }
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * Path of an entity name (`a.b.C`).
 *
 * @param name - Identifier, qualified name or property access.
 * @returns The path, or `null` for other shapes.
 */
function entityPath(name: ts.EntityName | ts.Expression): string[] | null {
  if (ts.isIdentifier(name)) {
    return [name.text];
  }
  if (ts.isQualifiedName(name)) {
    const left = entityPath(name.left);
    return left === null ? null : [...left, name.right.text];
  }
  if (ts.isPropertyAccessExpression(name)) {
    const left = entityPath(name.expression);
    return left === null ? null : [...left, name.name.text];
  }
  return null;
}

/**
 * Builds a union type, dropping parts that name nothing.
 *
 * @param parts - Types.
 * @returns One type.
 */
function unionOf(parts: readonly TsType[]): TsType {
  const kept = parts
    .flatMap((part) => (part.k === 'union' ? part.of : [part]))
    .filter((part) => part.k !== 'none');
  if (kept.length === 0) {
    return NONE;
  }
  return kept.length === 1 ? (kept[0] ?? NONE) : { k: 'union', of: kept };
}

/**
 * Converts a type annotation into what can name a project type.
 *
 * @param node - Type annotation.
 * @param typeParams - Type parameters in scope.
 * @param depth - Current nesting.
 * @returns The type.
 */
function toType(node: ts.TypeNode | undefined, typeParams: TypeParams, depth: number): TsType {
  if (node === undefined || depth > MAX_TYPE_DEPTH) {
    return NONE;
  }
  const next = depth + 1;
  switch (node.kind) {
    case SK.TypeReference: {
      const reference = node as ts.TypeReferenceNode;
      const path = entityPath(reference.typeName);
      if (path === null) {
        return NONE;
      }
      const typeParam = path.length === 1 ? typeParams.get(path[0] ?? '') : undefined;
      if (typeParam !== undefined) {
        return typeParam;
      }
      const args = (reference.typeArguments ?? []).map((arg) => toType(arg, typeParams, next));
      return { k: 'ref', path, args };
    }
    case SK.ExpressionWithTypeArguments: {
      const reference = node as ts.ExpressionWithTypeArguments;
      const path = entityPath(reference.expression);
      const args = (reference.typeArguments ?? []).map((arg) => toType(arg, typeParams, next));
      return path === null ? NONE : { k: 'ref', path, args };
    }
    case SK.ArrayType: {
      const element = toType((node as ts.ArrayTypeNode).elementType, typeParams, next);
      return element.k === 'none' ? NONE : { k: 'array', of: [element] };
    }
    case SK.TupleType: {
      const elements = (node as ts.TupleTypeNode).elements
        .map((element) =>
          toType(
            element.kind === SK.NamedTupleMember ? (element as ts.NamedTupleMember).type : element,
            typeParams,
            next,
          ),
        )
        .filter((element) => element.k !== 'none');
      return elements.length === 0 ? NONE : { k: 'array', of: elements };
    }
    case SK.UnionType:
    case SK.IntersectionType:
      return unionOf(
        (node as ts.UnionTypeNode).types.map((part) => toType(part, typeParams, next)),
      );
    case SK.ParenthesizedType:
    case SK.TypeOperator:
    case SK.OptionalType:
    case SK.RestType:
      return toType((node as ts.ParenthesizedTypeNode).type, typeParams, next);
    case SK.FunctionType:
    case SK.ConstructorType: {
      const fn = node as ts.FunctionTypeNode;
      const inner = withTypeParams(typeParams, fn.typeParameters);
      return {
        k: 'fn',
        params: fn.parameters.map((param) => toType(param.type, inner, next)),
        returns: toType(fn.type, inner, next),
      };
    }
    case SK.ThisType:
      return { k: 'this' };
    case SK.TypeLiteral:
      return objectType(node as ts.TypeLiteralNode, typeParams, next);
    default:
      return NONE;
  }
}

/**
 * Converts an object type literal (`{ repo: Repo }`) into its property types.
 *
 * @param node - Type literal.
 * @param typeParams - Type parameters in scope.
 * @param depth - Current nesting.
 * @returns The type, or `none` when no property names a type.
 */
function objectType(node: ts.TypeLiteralNode, typeParams: TypeParams, depth: number): TsType {
  const fields: Record<string, TsType> = {};
  let count = 0;
  for (const member of node.members) {
    if (member.kind !== SK.PropertySignature || count >= MAX_TYPE_FIELDS) {
      continue;
    }
    const property = member as ts.PropertySignature;
    const key = propertyName(property.name);
    const type = toType(property.type, typeParams, depth);
    if (key !== null && type.k !== 'none') {
      fields[key] = type;
      count += 1;
    }
  }
  return count === 0 ? NONE : { k: 'object', fields };
}

/**
 * Adds declared type parameters to the ones in scope.
 *
 * @param outer - Type parameters in scope.
 * @param declared - Type parameters of a declaration.
 * @returns The combined set.
 */
function withTypeParams(
  outer: TypeParams,
  declared: ts.NodeArray<ts.TypeParameterDeclaration> | undefined,
): TypeParams {
  if (declared === undefined || declared.length === 0) {
    return outer;
  }
  const inner = new Map(outer);
  for (const param of declared) {
    // A parameter stands for its constraint (`T extends Repo` is at least a `Repo`).
    inner.set(param.name.text, toType(param.constraint, outer, 1));
  }
  return inner;
}

/**
 * Type parameters of a class or interface: each stands for what an instance
 * binds it to (resolved by the linker), or else for its constraint.
 *
 * @param declared - Type parameters of the declaration.
 * @returns The type parameters in scope of its members.
 */
function classTypeParamsOf(
  declared: ts.NodeArray<ts.TypeParameterDeclaration> | undefined,
): TypeParams {
  if (declared === undefined || declared.length === 0) {
    return NO_TYPE_PARAMS;
  }
  const params = new Map<string, TsType>();
  for (const param of declared) {
    const name = param.name.text;
    params.set(name, { k: 'param', name, of: toType(param.constraint, NO_TYPE_PARAMS, 1) });
  }
  return params;
}

/**
 * Declared parameter types of a signature, when any names a type.
 *
 * @param fn - Signature.
 * @param typeParams - Type parameters in scope.
 * @returns The types by position, or `undefined`.
 */
function parameterTypes(fn: ts.SignatureDeclaration, typeParams: TypeParams): TsType[] | undefined {
  const types = fn.parameters.map((param) => toType(param.type, typeParams, 0));
  return types.some((type) => type.k !== 'none') ? types : undefined;
}

// ---------------------------------------------------------------------------
// Bindings
// ---------------------------------------------------------------------------

/**
 * Declares the variables of a binding name (identifier or destructuring).
 *
 * @param name - Binding name.
 * @param value - Value bound to the whole name.
 * @param scope - Scope that receives the variables.
 */
function bindName(name: ts.BindingName, value: TsExpr, scope: Scope): void {
  if (ts.isIdentifier(name)) {
    scope.declare(name.text, value);
    return;
  }
  if (ts.isObjectBindingPattern(name)) {
    for (const element of name.elements) {
      const key =
        element.propertyName === undefined
          ? ts.isIdentifier(element.name)
            ? element.name.text
            : null
          : propertyName(element.propertyName);
      const part: TsExpr =
        element.dotDotDotToken !== undefined || key === null
          ? UNKNOWN
          : { t: 'prop', of: value, name: key };
      bindName(element.name, part, scope);
    }
    return;
  }
  for (const element of name.elements) {
    if (ts.isBindingElement(element)) {
      bindName(
        element.name,
        element.dotDotDotToken === undefined ? { t: 'elem', of: value } : value,
        scope,
      );
    }
  }
}

/**
 * Names declared by a binding name.
 *
 * @param name - Binding name.
 * @returns The identifiers it declares.
 */
function boundNames(name: ts.BindingName): string[] {
  if (ts.isIdentifier(name)) {
    return [name.text];
  }
  return name.elements.flatMap((element) =>
    ts.isBindingElement(element) ? boundNames(element.name) : [],
  );
}

// ---------------------------------------------------------------------------
// Walking
// ---------------------------------------------------------------------------

/**
 * Records a use when its expression may lead to a project function.
 *
 * @param context - Where the use appears.
 * @param kind - Kind of use.
 * @param expr - Used expression.
 * @param node - Node that gives the line.
 */
function addUse(context: Context, kind: TsUse['kind'], expr: TsExpr, node: ts.Node): void {
  if (!isUseful(kind, expr)) {
    return;
  }
  const line =
    context.sourceFile.getLineAndCharacterOfPosition(node.getStart(context.sourceFile)).line + 1;
  context.uses.push({ kind, expr, line });
}

/**
 * Whether a use may lead to a project function: reads of properties,
 * references to names, calls and instantiations of something that is not
 * a plain typed value.
 *
 * @param kind - Kind of use.
 * @param expr - Used expression.
 * @returns `true` when the use is worth recording.
 */
function isUseful(kind: TsUse['kind'], expr: TsExpr): boolean {
  if (!isKnown(expr)) {
    return false;
  }
  switch (kind) {
    case 'read':
      return expr.t === 'prop';
    case 'ref':
      return (
        expr.t === 'name' ||
        expr.t === 'prop' ||
        (expr.t === 'any' && expr.of.some((part) => isUseful('ref', part)))
      );
    default:
      return expr.t !== 'type' && expr.t !== 'param' && expr.t !== 'array';
  }
}

/**
 * Records a function passed as a value (`map(parseItem)`,
 * `post('/x', handlers.create)`), or walks the expression.
 *
 * @param node - Value expression.
 * @param context - Where it appears.
 */
function walkValue(node: ts.Expression, context: Context): void {
  const expression = unwrap(node);
  if (expression.kind === SK.Identifier) {
    addUse(context, 'ref', toExpr(expression, context), expression);
    return;
  }
  if (expression.kind === SK.PropertyAccessExpression) {
    const value = toExpr(expression, context);
    addUse(context, 'ref', value, expression);
    addUse(context, 'read', value, expression);
    walk((expression as ts.PropertyAccessExpression).expression, context);
    return;
  }
  walk(node, context);
}

/**
 * Walks the arguments of a call or `new`: functions passed inline get
 * their parameter types from the callee; names passed are references.
 *
 * @param args - Arguments.
 * @param callee - Called expression.
 * @param isNew - Whether it is `new callee(...)`.
 * @param context - Where the call appears.
 */
function walkArguments(
  args: readonly ts.Expression[],
  callee: TsExpr,
  isNew: boolean,
  context: Context,
): void {
  args.forEach((argument, index) => {
    const value = unwrap(argument);
    if (isFunctionValue(value)) {
      walkFunction(value, context, {
        inClass: value.kind === SK.ArrowFunction && context.inClass,
        paramValue: (param) => ({
          t: 'param',
          callee,
          arg: index,
          param,
          ...(isNew ? { isNew: true } : {}),
        }),
      });
    } else if (argument.kind === SK.SpreadElement) {
      walk((argument as ts.SpreadElement).expression, context);
    } else {
      walkValue(argument, context);
    }
  });
}

/**
 * Walks a call expression.
 *
 * @param node - Call.
 * @param context - Where it appears.
 */
function walkCall(node: ts.CallExpression, context: Context): void {
  const callee = unwrap(node.expression);
  if (callee.kind === SK.ImportKeyword) {
    const [argument] = node.arguments;
    if (argument !== undefined && ts.isStringLiteralLike(argument)) {
      const line =
        context.sourceFile.getLineAndCharacterOfPosition(node.getStart(context.sourceFile)).line +
        1;
      context.dynamicImports.push([argument.text, line]);
    }
    return;
  }
  if (callee.kind === SK.Identifier && (callee as ts.Identifier).text === REQUIRE_IDENTIFIER) {
    return;
  }
  if (callee.kind === SK.SuperKeyword) {
    addUse(context, 'new', SUPER, node);
    walkArguments(node.arguments, UNKNOWN, true, context);
    return;
  }
  const calleeExpr = toExpr(callee, context);
  addUse(context, 'call', calleeExpr, node);
  if (callee.kind === SK.PropertyAccessExpression) {
    walk((callee as ts.PropertyAccessExpression).expression, context);
  } else if (callee.kind === SK.ElementAccessExpression) {
    walk((callee as ts.ElementAccessExpression).expression, context);
    walk((callee as ts.ElementAccessExpression).argumentExpression, context);
  } else if (callee.kind !== SK.Identifier) {
    walk(callee, context);
  }
  walkArguments(node.arguments, calleeExpr, false, context);
}

/**
 * Walks a `new` expression.
 *
 * @param node - Instantiation.
 * @param context - Where it appears.
 */
function walkNew(node: ts.NewExpression, context: Context): void {
  const classExpr = toExpr(node.expression, context);
  addUse(context, 'new', classExpr, node);
  if (!ts.isIdentifier(unwrap(node.expression))) {
    walk(node.expression, context);
  }
  walkArguments(node.arguments ?? [], classExpr, true, context);
}

/**
 * Walks an assignment: local variables may now hold the value, `this.x = …`
 * is recorded as a field of the class.
 *
 * @param node - Binary expression with `=` (or a compound assignment).
 * @param context - Where it appears.
 */
function walkAssignment(node: ts.BinaryExpression, context: Context): void {
  const left = unwrap(node.left);
  const isPlain = node.operatorToken.kind === SK.EqualsToken;
  if (left.kind === SK.Identifier) {
    if (isPlain) {
      context.scope?.assign((left as ts.Identifier).text, toExpr(node.right, context));
    }
  } else if (left.kind === SK.PropertyAccessExpression) {
    const access = left as ts.PropertyAccessExpression;
    if (isPlain && access.expression.kind === SK.ThisKeyword && context.inClass) {
      const values = context.fields?.get(access.name.text) ?? [];
      values.push(toExpr(node.right, context));
      context.fields?.set(access.name.text, values);
    }
    walk(access.expression, context);
  } else if (left.kind === SK.ElementAccessExpression) {
    walk((left as ts.ElementAccessExpression).expression, context);
    walk((left as ts.ElementAccessExpression).argumentExpression, context);
  } else {
    walk(left, context);
  }
  walkValue(node.right, context);
}

/**
 * Walks a JSX element: a capitalized tag is a component, called by React.
 *
 * @param tagName - Tag of the element.
 * @param attributes - Its attributes.
 * @param node - Element (for the line).
 * @param context - Where it appears.
 */
function walkJsxTag(
  tagName: ts.JsxTagNameExpression,
  attributes: ts.JsxAttributes,
  node: ts.Node,
  context: Context,
): void {
  const isComponent =
    ts.isPropertyAccessExpression(tagName) ||
    (ts.isIdentifier(tagName) && /^[A-Z]/.test(tagName.text));
  if (isComponent) {
    addUse(context, 'call', toExpr(tagName, context), node);
  }
  for (const attribute of attributes.properties) {
    if (ts.isJsxAttribute(attribute) && attribute.initializer !== undefined) {
      const initializer = attribute.initializer;
      if (ts.isJsxExpression(initializer) && initializer.expression !== undefined) {
        walkValue(initializer.expression, context);
      } else {
        walk(initializer, context);
      }
    } else {
      walk(attribute, context);
    }
  }
}

/**
 * Walks a variable declaration: its initializer, then its names.
 *
 * @param node - Declaration.
 * @param context - Where it appears.
 */
function walkVariable(node: ts.VariableDeclaration, context: Context): void {
  if (node.initializer !== undefined) {
    const initializer = unwrap(node.initializer);
    if (isFunctionValue(initializer)) {
      walkFunction(initializer, context, {
        inClass: ts.isArrowFunction(initializer) && context.inClass,
      });
    } else {
      walk(node.initializer, context);
    }
  }
  const scope = context.scope;
  if (scope === null) {
    return;
  }
  const value: TsExpr =
    node.type !== undefined
      ? { t: 'type', type: toType(node.type, context.typeParams, 0) }
      : node.initializer !== undefined && !isFunctionValue(unwrap(node.initializer))
        ? toExpr(node.initializer, context)
        : UNKNOWN;
  bindName(node.name, value, scope);
}

/**
 * Walks a node and its children, recording uses and local variables.
 *
 * @param node - Node.
 * @param context - Where it appears.
 */
function walk(node: ts.Node, context: Context): void {
  const kind = node.kind;
  if (kind >= FIRST_TYPE_NODE && kind <= LAST_TYPE_NODE) {
    return; // Annotations hold no runtime code.
  }
  switch (kind) {
    case SK.Identifier:
    case SK.StringLiteral:
    case SK.NumericLiteral:
    case SK.NoSubstitutionTemplateLiteral:
    case SK.JsxText:
    case SK.JsxClosingElement:
      return;
    case SK.CallExpression:
      walkCall(node as ts.CallExpression, context);
      return;
    case SK.NewExpression:
      walkNew(node as ts.NewExpression, context);
      return;
    case SK.Decorator:
      walkDecorator(node as ts.Decorator, context);
      return;
    case SK.PropertyAccessExpression: {
      const access = node as ts.PropertyAccessExpression;
      addUse(context, 'read', toExpr(access, context), access);
      walk(access.expression, context);
      return;
    }
    case SK.BinaryExpression: {
      const binary = node as ts.BinaryExpression;
      const operator = binary.operatorToken.kind;
      if (operator >= FIRST_ASSIGNMENT && operator <= LAST_ASSIGNMENT) {
        walkAssignment(binary, context);
        return;
      }
      break;
    }
    case SK.VariableDeclaration:
      walkVariable(node as ts.VariableDeclaration, context);
      return;
    case SK.ArrowFunction:
      walkFunction(node as ts.ArrowFunction, context, { inClass: context.inClass });
      return;
    case SK.FunctionExpression:
      walkFunction(node as ts.FunctionExpression, context, { inClass: false });
      return;
    case SK.FunctionDeclaration: {
      const declaration = node as ts.FunctionDeclaration;
      if (declaration.name !== undefined) {
        context.scope?.declare(declaration.name.text, UNKNOWN);
      }
      walkFunction(declaration, context, { inClass: false });
      return;
    }
    case SK.ClassDeclaration:
    case SK.ClassExpression: {
      const declaration = node as ts.ClassLikeDeclaration;
      if (kind === SK.ClassDeclaration && declaration.name !== undefined) {
        context.scope?.declare(declaration.name.text, UNKNOWN);
      }
      walkClassBody(declaration, { ...context, inClass: false, fields: null });
      return;
    }
    case SK.MethodDeclaration:
    case SK.GetAccessor:
    case SK.SetAccessor:
    case SK.Constructor:
      walkFunction(node as ts.SignatureDeclaration, context, { inClass: false });
      return;
    case SK.ReturnStatement: {
      const expression = (node as ts.ReturnStatement).expression;
      if (expression !== undefined) {
        if (context.returns !== null && context.returns.length < MAX_RETURNS) {
          context.returns.push(toExpr(expression, context));
        }
        walk(expression, context);
      }
      return;
    }
    case SK.Block:
    case SK.CaseBlock:
    case SK.ForStatement:
    case SK.ForInStatement:
      walkChildren(node, { ...context, scope: new Scope(context.scope) });
      return;
    case SK.ForOfStatement:
      walkForOf(node as ts.ForOfStatement, context);
      return;
    case SK.CatchClause: {
      const clause = node as ts.CatchClause;
      const inner = { ...context, scope: new Scope(context.scope) };
      if (clause.variableDeclaration !== undefined) {
        for (const name of boundNames(clause.variableDeclaration.name)) {
          inner.scope.declare(name, UNKNOWN);
        }
      }
      walk(clause.block, inner);
      return;
    }
    case SK.ArrayLiteralExpression:
      for (const element of (node as ts.ArrayLiteralExpression).elements) {
        if (element.kind === SK.SpreadElement) {
          walk((element as ts.SpreadElement).expression, context);
        } else {
          walkValue(element, context);
        }
      }
      return;
    case SK.PropertyAssignment:
      walkValue((node as ts.PropertyAssignment).initializer, context);
      return;
    case SK.ShorthandPropertyAssignment: {
      const name = (node as ts.ShorthandPropertyAssignment).name;
      addUse(context, 'ref', toExpr(name, context), node);
      return;
    }
    case SK.JsxSelfClosingElement:
    case SK.JsxOpeningElement: {
      const element = node as ts.JsxSelfClosingElement | ts.JsxOpeningElement;
      walkJsxTag(element.tagName, element.attributes, element, context);
      return;
    }
    default:
      break;
  }
  walkChildren(node, context);
}

/**
 * Walks the children of a node.
 *
 * @param node - Node.
 * @param context - Where they appear.
 */
function walkChildren(node: ts.Node, context: Context): void {
  forEachChild(node, (child) => {
    walk(child, context);
  });
}

/**
 * Walks a decorator: `@dec` calls `dec`, `@dec(args)` calls `dec(args)`.
 *
 * @param node - Decorator.
 * @param context - Where it appears.
 */
function walkDecorator(node: ts.Decorator, context: Context): void {
  const expression = unwrap(node.expression);
  if (expression.kind === SK.CallExpression) {
    walkCall(expression as ts.CallExpression, context);
    return;
  }
  addUse(context, 'call', toExpr(expression, context), node);
  if (expression.kind === SK.PropertyAccessExpression) {
    walk((expression as ts.PropertyAccessExpression).expression, context);
  }
}

/**
 * Walks a `for…of` loop: its variables hold elements of the iterated value.
 *
 * @param node - Loop.
 * @param context - Where it appears.
 */
function walkForOf(node: ts.ForOfStatement, context: Context): void {
  walk(node.expression, context);
  const inner = { ...context, scope: new Scope(context.scope) };
  const element = context.intern.elem(toExpr(node.expression, context));
  const initializer = node.initializer;
  if (initializer.kind === SK.VariableDeclarationList) {
    for (const declaration of (initializer as ts.VariableDeclarationList).declarations) {
      bindName(declaration.name, element, inner.scope);
    }
  } else if (initializer.kind === SK.Identifier) {
    inner.scope.assign((initializer as ts.Identifier).text, element);
  }
  walk(node.statement, inner);
}

/** How a function-like node is walked. */
interface FunctionWalk {
  /** Whether `this` is the instance of the enclosing top-level class. */
  readonly inClass: boolean;
  /** Value of each unannotated parameter without default, by position. */
  readonly paramValue?: (index: number) => TsExpr;
  /** Collects the function's own return expressions. */
  readonly returns?: TsExpr[];
  /** Collects `this.x = …` of the class. */
  readonly fields?: Map<string, TsExpr[]> | null;
}

/**
 * Walks a function-like node: its decorators, parameters and body, in a
 * new scope. Uses go to the enclosing context.
 *
 * @param fn - Function-like node.
 * @param outer - Enclosing context.
 * @param options - How to walk it.
 */
function walkFunction(fn: ts.SignatureDeclaration, outer: Context, options: FunctionWalk): void {
  const scope = new Scope(outer.scope);
  const context: Context = {
    ...outer,
    scope,
    inClass: options.inClass,
    typeParams: withTypeParams(outer.typeParams, fn.typeParameters),
    returns: options.returns ?? null,
    fields: options.fields === undefined ? (options.inClass ? outer.fields : null) : options.fields,
  };
  for (const decorator of ts.canHaveDecorators(fn) ? (ts.getDecorators(fn) ?? []) : []) {
    walk(decorator, context);
  }
  fn.parameters.forEach((param, index) => {
    for (const decorator of ts.getDecorators(param) ?? []) {
      walk(decorator, context);
    }
    if (param.initializer !== undefined) {
      walkValue(param.initializer, context);
    }
    const value: TsExpr =
      param.type !== undefined
        ? { t: 'type', type: toType(param.type, context.typeParams, 0) }
        : param.initializer !== undefined
          ? toExpr(param.initializer, context)
          : (options.paramValue?.(index) ?? UNKNOWN);
    bindName(param.name, value, scope);
  });
  const body = 'body' in fn ? fn.body : undefined;
  if (body === undefined) {
    return;
  }
  if (ts.isBlock(body)) {
    for (const statement of body.statements) {
      walk(statement, context);
    }
    return;
  }
  if (context.returns !== null) {
    context.returns.push(toExpr(body, context));
  }
  walk(body, context);
}

/**
 * Walks the members of a class that is not a graph node (nested classes):
 * their uses go to the enclosing context.
 *
 * @param node - Class.
 * @param context - Enclosing context.
 */
function walkClassBody(node: ts.ClassLikeDeclaration, context: Context): void {
  for (const decorator of ts.getDecorators(node) ?? []) {
    walk(decorator, context);
  }
  for (const member of node.members) {
    walk(member, context);
  }
}

// ---------------------------------------------------------------------------
// Module
// ---------------------------------------------------------------------------

/**
 * Builds the TypeScript model of a file.
 *
 * @param sourceFile - Parsed file.
 * @param sources - Function-like nodes that become graph nodes, in source order.
 * @returns The model.
 */
export function buildTsModel(
  sourceFile: ts.SourceFile,
  sources: readonly TsFunctionSource[],
): TsFileModel {
  const dynamicImports: [string, number][] = [];
  const moduleUses: TsUse[] = [];
  const moduleContext: Context = {
    uses: moduleUses,
    scope: null,
    inClass: false,
    typeParams: NO_TYPE_PARAMS,
    returns: null,
    fields: null,
    intern: new Interner(),
    dynamicImports,
    sourceFile,
  };

  const classes = collectClassDeclarations(sourceFile);
  const classFields = new Map<string, Map<string, TsExpr[]>>();
  const classTypeParams = new Map<string, TypeParams>();
  for (const [name, declaration] of classes) {
    classFields.set(name, new Map());
    classTypeParams.set(name, classTypeParamsOf(declaration.typeParameters));
  }

  const ownNodes = new Set<ts.Node>(
    sources.flatMap((source) =>
      source.setter === undefined ? [source.fn] : [source.fn, source.setter],
    ),
  );
  const functionUses = new Map<ts.SignatureDeclaration, TsUse[]>();
  const functions = sources.map((source): TsFunctionInfo => {
    const uses: TsUse[] = [];
    functionUses.set(source.fn, uses);
    const isClassMember = source.memberOf === 'class';
    const typeParams =
      source.className === undefined
        ? NO_TYPE_PARAMS
        : (classTypeParams.get(source.className) ?? NO_TYPE_PARAMS);
    const fields = isClassMember ? (classFields.get(source.className ?? '') ?? null) : null;
    const returns: TsExpr[] = [];
    const context: Context = { ...moduleContext, uses, typeParams, fields };
    walkFunction(source.fn, context, { inClass: isClassMember, returns, fields });
    if (source.setter !== undefined) {
      walkFunction(source.setter, context, { inClass: isClassMember, fields });
    }
    const ownTypeParams = withTypeParams(typeParams, source.fn.typeParameters);
    const declared =
      source.fn.type === undefined ? undefined : toType(source.fn.type, ownTypeParams, 0);
    const returnsExpr: TsExpr =
      declared === undefined ? anyOf(returns) : { t: 'type', type: declared };
    const params = parameterTypes(source.fn, ownTypeParams);
    return {
      ...(isKnown(returnsExpr) ? { returns: returnsExpr } : {}),
      ...(params === undefined ? {} : { params }),
      ...(source.getter === true ? { getter: true } : {}),
      ...(source.abstract === true ? { abstract: true } : {}),
      uses,
    };
  });

  const variables: Record<string, TsExpr> = {};
  const aliases: Record<string, TsType> = {};
  for (const statement of sourceFile.statements) {
    if (ts.isClassDeclaration(statement)) {
      const name = statement.name?.text ?? 'default';
      const constructor = statement.members.find(
        (member): member is ts.ConstructorDeclaration =>
          ts.isConstructorDeclaration(member) && ownNodes.has(member),
      );
      const fieldContext: Context = {
        ...moduleContext,
        uses:
          constructor === undefined ? moduleUses : (functionUses.get(constructor) ?? moduleUses),
        inClass: true,
        ...(constructor === undefined
          ? { thisValue: { t: 'new', of: { t: 'name', name } } as const }
          : {}),
        typeParams: classTypeParams.get(name) ?? NO_TYPE_PARAMS,
        fields: classFields.get(name) ?? null,
      };
      walkClassDeclaration(statement, ownNodes, moduleContext, fieldContext, name);
      continue;
    }
    if (ts.isTypeAliasDeclaration(statement)) {
      aliases[statement.name.text] = toType(
        statement.type,
        withTypeParams(NO_TYPE_PARAMS, statement.typeParameters),
        0,
      );
      continue;
    }
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        walkModuleVariable(declaration, ownNodes, moduleContext, variables);
      }
      continue;
    }
    if (ts.isFunctionDeclaration(statement) && ownNodes.has(statement)) {
      continue;
    }
    if (ts.isInterfaceDeclaration(statement) || ts.isImportDeclaration(statement)) {
      continue;
    }
    walkModuleStatement(statement, ownNodes, moduleContext);
  }

  return {
    functions,
    module: {
      classes: [...classes].map(([name, declaration]) =>
        buildClass(name, declaration, classFields.get(name) ?? new Map(), moduleContext),
      ),
      variables,
      aliases,
      uses: moduleUses,
    },
    dynamicImports,
  };
}

/**
 * Top-level classes and interfaces of a file, by name.
 *
 * @param sourceFile - Parsed file.
 * @returns The declarations (the first one wins for repeated names).
 */
function collectClassDeclarations(
  sourceFile: ts.SourceFile,
): Map<string, ts.ClassDeclaration | ts.InterfaceDeclaration> {
  const classes = new Map<string, ts.ClassDeclaration | ts.InterfaceDeclaration>();
  for (const statement of sourceFile.statements) {
    if (ts.isClassDeclaration(statement) || ts.isInterfaceDeclaration(statement)) {
      const name = statement.name?.text ?? 'default';
      if (!classes.has(name)) {
        classes.set(name, statement);
      }
    }
  }
  return classes;
}

/**
 * Walks the parts of a top-level class that are not graph nodes: its
 * decorators (module level), property initializers (constructor, or module
 * level without one) and static blocks.
 *
 * @param node - Class.
 * @param ownNodes - Function-like nodes that are graph nodes.
 * @param moduleContext - Module-level context.
 * @param fieldContext - Context of property initializers.
 * @param name - Class name.
 */
function walkClassDeclaration(
  node: ts.ClassDeclaration,
  ownNodes: ReadonlySet<ts.Node>,
  moduleContext: Context,
  fieldContext: Context,
  name: string,
): void {
  for (const decorator of ts.getDecorators(node) ?? []) {
    walk(decorator, moduleContext);
  }
  for (const clause of node.heritageClauses ?? []) {
    for (const type of clause.types) {
      walk(type.expression, moduleContext);
    }
  }
  for (const member of node.members) {
    if (ownNodes.has(member)) {
      continue;
    }
    if (ts.isPropertyDeclaration(member)) {
      for (const decorator of ts.getDecorators(member) ?? []) {
        walk(decorator, moduleContext);
      }
      if (member.initializer !== undefined && !ownNodes.has(unwrap(member.initializer))) {
        // Static initializers run when the class is defined, others in the constructor.
        const isStatic = (ts.getModifiers(member) ?? []).some(
          (modifier) => modifier.kind === ts.SyntaxKind.StaticKeyword,
        );
        const staticContext: Context = {
          ...moduleContext,
          inClass: true,
          thisValue: { t: 'name', name },
        };
        walkValue(member.initializer, isStatic ? staticContext : fieldContext);
      }
    } else if (ts.isClassStaticBlockDeclaration(member)) {
      walk(member.body, { ...moduleContext, scope: new Scope(null) });
    } else if (
      (ts.isMethodDeclaration(member) ||
        ts.isGetAccessorDeclaration(member) ||
        ts.isSetAccessorDeclaration(member)) &&
      member.body !== undefined
    ) {
      // Members without a node of their own (computed names): fold into the module.
      walkFunction(member, moduleContext, { inClass: true, fields: fieldContext.fields });
    }
  }
}

/**
 * Records a module-level variable and walks its initializer.
 *
 * @param declaration - Variable declaration.
 * @param ownNodes - Function-like nodes that are graph nodes.
 * @param moduleContext - Module-level context.
 * @param variables - Module variables (mutated in place).
 */
function walkModuleVariable(
  declaration: ts.VariableDeclaration,
  ownNodes: ReadonlySet<ts.Node>,
  moduleContext: Context,
  variables: Record<string, TsExpr>,
): void {
  const initializer =
    declaration.initializer === undefined ? undefined : unwrap(declaration.initializer);
  if (initializer !== undefined && ownNodes.has(initializer)) {
    return;
  }
  if (initializer !== undefined && requireSpecifier(initializer) !== null) {
    return; // An import binding.
  }
  const name = ts.isIdentifier(declaration.name) ? declaration.name.text : undefined;
  if (initializer !== undefined && ts.isObjectLiteralExpression(initializer)) {
    const hasMethods = initializer.properties.some((property) => ownNodes.has(property));
    if (name !== undefined && hasMethods) {
      variables[name] = { t: 'object', name };
    }
    for (const property of initializer.properties) {
      if (ts.isMethodDeclaration(property) && ownNodes.has(property)) {
        continue;
      }
      if (ts.isPropertyAssignment(property) && ownNodes.has(unwrap(property.initializer))) {
        continue;
      }
      walk(property, moduleContext);
    }
    if (name !== undefined && hasMethods) {
      return;
    }
  } else if (initializer !== undefined) {
    walk(initializer, moduleContext);
  }
  const value: TsExpr =
    declaration.type !== undefined
      ? { t: 'type', type: toType(declaration.type, moduleContext.typeParams, 0) }
      : initializer !== undefined
        ? toExpr(initializer, moduleContext)
        : UNKNOWN;
  if (name !== undefined) {
    if (isKnown(value)) {
      variables[name] = value;
    }
    return;
  }
  const scope = new Scope(null);
  bindName(declaration.name, value, scope);
  for (const bound of boundNames(declaration.name)) {
    const boundValue = scope.lookup(bound);
    if (boundValue !== undefined && isKnown(boundValue)) {
      variables[bound] = boundValue;
    }
  }
}

/**
 * Walks a module-level statement that is not a declaration with nodes.
 *
 * @param statement - Statement.
 * @param ownNodes - Function-like nodes that are graph nodes.
 * @param moduleContext - Module-level context.
 */
function walkModuleStatement(
  statement: ts.Statement,
  ownNodes: ReadonlySet<ts.Node>,
  moduleContext: Context,
): void {
  if (ts.isExportDeclaration(statement) || ts.isImportEqualsDeclaration(statement)) {
    return;
  }
  if (ts.isExportAssignment(statement)) {
    const value = unwrap(statement.expression);
    if (!ownNodes.has(value) && !ts.isIdentifier(value)) {
      walk(statement.expression, moduleContext);
    }
    return;
  }
  if (
    ts.isExpressionStatement(statement) &&
    ts.isBinaryExpression(statement.expression) &&
    statement.expression.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
    isCommonJsExport(statement.expression.left)
  ) {
    // CommonJS exports: `exports.a = function () {}`, `module.exports = { a() {} }`,
    // `module.exports = main` (exporting a name is not a reference to call it).
    const right = unwrap(statement.expression.right);
    if (ownNodes.has(right) || ts.isIdentifier(right) || ts.isPropertyAccessExpression(right)) {
      return;
    }
    if (ts.isObjectLiteralExpression(right)) {
      for (const property of right.properties) {
        const own =
          ownNodes.has(property) ||
          (ts.isPropertyAssignment(property) && ownNodes.has(unwrap(property.initializer)));
        if (!own && !ts.isShorthandPropertyAssignment(property)) {
          walk(property, moduleContext);
        }
      }
      return;
    }
    walk(right, moduleContext);
    return;
  }
  walk(statement, moduleContext);
}

/**
 * Whether an assignment target is a CommonJS export (`module.exports`,
 * `exports.a`, `module.exports.a`).
 *
 * @param target - Left-hand side of an assignment.
 * @returns `true` for CommonJS exports.
 */
function isCommonJsExport(target: ts.Expression): boolean {
  if (!ts.isPropertyAccessExpression(target)) {
    return false;
  }
  const owner = target.expression;
  /**
   * Whether an expression is `module.exports`.
   *
   * @param node - Expression.
   * @returns `true` for `module.exports`.
   */
  const isModuleExports = (node: ts.Expression): boolean =>
    ts.isPropertyAccessExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === 'module' &&
    node.name.text === 'exports';
  return (
    isModuleExports(target) ||
    (ts.isIdentifier(owner) && owner.text === 'exports') ||
    isModuleExports(owner)
  );
}

/**
 * Builds the model of a top-level class or interface.
 *
 * @param name - Class name.
 * @param node - Declaration.
 * @param assigned - `this.x = …` values found in its methods.
 * @param moduleContext - Module-level context.
 * @returns The class model.
 */
function buildClass(
  name: string,
  node: ts.ClassDeclaration | ts.InterfaceDeclaration,
  assigned: ReadonlyMap<string, TsExpr[]>,
  moduleContext: Context,
): TsClass {
  const typeParams = classTypeParamsOf(node.typeParameters);
  const context: Context = { ...moduleContext, uses: [], inClass: true, typeParams };
  const fields: Record<string, TsExpr> = {};
  const bases: TsExpr[] = [];
  const baseArgs: TsType[] = [];
  const implemented: TsType[] = [];
  for (const clause of node.heritageClauses ?? []) {
    for (const type of clause.types) {
      if (ts.isInterfaceDeclaration(node)) {
        bases.push({ t: 'type', type: toType(type, typeParams, 0) });
      } else if (clause.token === ts.SyntaxKind.ExtendsKeyword) {
        bases.push(toExpr(type.expression, { ...context, inClass: false }));
        baseArgs.push(...(type.typeArguments ?? []).map((arg) => toType(arg, typeParams, 0)));
      } else {
        implemented.push(toType(type, typeParams, 0));
      }
    }
  }
  /**
   * Records a declared property.
   *
   * @param key - Property name.
   * @param type - Its annotation.
   * @param initializer - Its initial value.
   */
  const declare = (
    key: string | null,
    type: ts.TypeNode | undefined,
    initializer: ts.Expression | undefined,
  ): void => {
    if (key === null) {
      return;
    }
    const value: TsExpr =
      type !== undefined
        ? { t: 'type', type: toType(type, typeParams, 0) }
        : initializer !== undefined && !isFunctionValue(unwrap(initializer))
          ? toExpr(initializer, context)
          : UNKNOWN;
    if (isKnown(value)) {
      fields[key] = value;
    }
  };
  for (const member of node.members as ts.NodeArray<ts.ClassElement | ts.TypeElement>) {
    if (ts.isPropertyDeclaration(member) || ts.isPropertySignature(member)) {
      declare(
        propertyName(member.name),
        member.type,
        ts.isPropertyDeclaration(member) ? member.initializer : undefined,
      );
    } else if (ts.isConstructorDeclaration(member)) {
      for (const param of member.parameters) {
        const isProperty = (ts.getModifiers(param) ?? []).some(
          (modifier) =>
            modifier.kind === ts.SyntaxKind.ReadonlyKeyword ||
            modifier.kind === ts.SyntaxKind.PublicKeyword ||
            modifier.kind === ts.SyntaxKind.PrivateKeyword ||
            modifier.kind === ts.SyntaxKind.ProtectedKeyword,
        );
        if (isProperty && ts.isIdentifier(param.name)) {
          declare(param.name.text, param.type, param.initializer);
        }
      }
    }
  }
  for (const [key, values] of assigned) {
    const declared = fields[key];
    if (declared?.t !== 'type') {
      const value = anyOf(declared === undefined ? values : [declared, ...values]);
      if (isKnown(value)) {
        fields[key] = value;
      }
    }
  }
  const line =
    moduleContext.sourceFile.getLineAndCharacterOfPosition(node.getStart(moduleContext.sourceFile))
      .line + 1;
  return {
    name,
    kind: ts.isInterfaceDeclaration(node) ? 'interface' : 'class',
    bases,
    ...(baseArgs.length === 0 ? {} : { baseArgs }),
    implements: implemented,
    ...(node.typeParameters === undefined || node.typeParameters.length === 0
      ? {}
      : { typeParams: node.typeParameters.map((param) => param.name.text) }),
    fields,
    line,
  };
}
