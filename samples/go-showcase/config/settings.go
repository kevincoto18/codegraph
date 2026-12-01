// Package config reads the application settings.
package config

import "os"

// Settings holds the application settings.
type Settings struct {
	DatabaseURL string
	SMTPHost    string
	Currency    string
}

// FromEnv reads settings through getenv.
func FromEnv(getenv func(string) string) Settings {
	return Settings{
		DatabaseURL: read(getenv, "DATABASE_URL", "memory://"),
		SMTPHost:    read(getenv, "SMTP_HOST", "localhost"),
		Currency:    "USD",
	}
}

// Load reads settings from the process environment (os.Getenv is a function value).
func Load() Settings {
	return FromEnv(os.Getenv)
}

func read(getenv func(string) string, name, fallback string) string {
	if value := getenv(name); value != "" {
		return value
	}
	return fallback
}

// WithCurrency returns a copy with another currency.
func (s Settings) WithCurrency(currency string) Settings {
	s.Currency = currency
	return s
}
