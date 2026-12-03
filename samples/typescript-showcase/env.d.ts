/** Minimal Node.js globals, so the sample type-checks without @types/node. */
declare const console: { log(...values: unknown[]): void };
declare function require(path: string): any;
declare const module: { exports: unknown };
declare const exports: Record<string, unknown>;
