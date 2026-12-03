/** Settings read from the environment. */
export class Settings {
  constructor(
    readonly databaseUrl = 'memory://',
    readonly smtpHost = 'localhost',
    readonly currency = 'USD',
  ) {}

  static fromEnv(env: Record<string, string | undefined> = {}): Settings {
    return new Settings(
      read(env, 'DATABASE_URL', 'memory://'),
      read(env, 'SMTP_HOST', 'localhost'),
    );
  }

  withCurrency(currency: string): Settings {
    return new Settings(this.databaseUrl, this.smtpHost, currency);
  }
}

function read(env: Record<string, string | undefined>, name: string, fallback: string): string {
  return env[name] ?? fallback;
}

export function loadSettings(): Settings {
  return Settings.fromEnv();
}
