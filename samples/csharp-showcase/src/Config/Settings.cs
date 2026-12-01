using System.Collections.Generic;

namespace Shop.Config;

/// <summary>Application settings read from the environment.</summary>
public sealed class Settings
{
    public Settings(string databaseUrl, string smtpHost, string currency)
    {
        DatabaseUrl = databaseUrl;
        SmtpHost = smtpHost;
        Currency = currency;
    }

    public string DatabaseUrl { get; }

    public string SmtpHost { get; }

    public string Currency { get; }

    public static Settings FromEnv(IDictionary<string, string> env) =>
        new Settings(Read(env, "DATABASE_URL", "memory://"), Read(env, "SMTP_HOST", "localhost"), "USD");

    public static Settings Load() => FromEnv(new Dictionary<string, string>());

    private static string Read(IDictionary<string, string> env, string name, string fallback) =>
        env.TryGetValue(name, out var value) ? value : fallback;

    public Settings WithCurrency(string currency) => new Settings(DatabaseUrl, SmtpHost, currency);
}
