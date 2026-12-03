// Package util has small helpers; `strings.ToLower` is not normalize.
package util

import (
	"regexp"
	"strings"
)

var nonSlug = regexp.MustCompile(`[^a-z0-9]+`)

// Slugify turns a value into a URL slug.
func Slugify(value string) string {
	return strings.Trim(nonSlug.ReplaceAllString(normalize(value), "-"), "-")
}

func normalize(value string) string {
	return strings.ToLower(strings.TrimSpace(value))
}

// Truncate shortens value to length runes.
func Truncate(value string, length int) string {
	runes := []rune(value)
	if len(runes) <= length {
		return value
	}
	return string(runes[:length-1]) + "…"
}
