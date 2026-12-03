/** A fake database session. */
export class Session {
  private open = false;
  readonly rows = new Map<string, unknown>();

  constructor(readonly url: string) {}

  begin(): this {
    this.open = true;
    return this;
  }

  add(key: string, row: unknown): void {
    this.ensureOpen();
    this.rows.set(key, row);
  }

  find(key: string): unknown {
    this.ensureOpen();
    return this.rows.get(key);
  }

  close(): void {
    this.open = false;
  }

  private ensureOpen(): void {
    if (!this.open) {
      throw new Error('session closed');
    }
  }
}

export function withSession<T>(url: string, work: (session: Session) => T): T {
  const session = new Session(url).begin();
  try {
    return work(session);
  } finally {
    session.close();
  }
}
