package com.shop.config;

import java.util.Map;

/** Settings read from the environment. */
public final class Settings {
  private final String databaseUrl;
  private final String smtpHost;
  private final String currency;

  public Settings(String databaseUrl, String smtpHost, String currency) {
    this.databaseUrl = databaseUrl;
    this.smtpHost = smtpHost;
    this.currency = currency;
  }

  public static Settings fromEnv(Map<String, String> env) {
    return new Settings(read(env, "DATABASE_URL", "memory://"), read(env, "SMTP_HOST", "localhost"), "USD");
  }

  public static Settings load() {
    return fromEnv(System.getenv());
  }

  private static String read(Map<String, String> env, String name, String fallback) {
    return env.getOrDefault(name, fallback);
  }

  public Settings withCurrency(String newCurrency) {
    return new Settings(databaseUrl, smtpHost, newCurrency);
  }

  public String databaseUrl() {
    return databaseUrl;
  }

  public String smtpHost() {
    return smtpHost;
  }

  public String currency() {
    return currency;
  }
}
