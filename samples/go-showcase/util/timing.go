package util

import (
	"fmt"
	"time"
)

// Timed runs work and reports how long it took (generic, with defer).
func Timed[T any](label string, work func() T) T {
	started := time.Now()
	defer func() { report(label, time.Since(started)) }()
	return work()
}

// Retry runs work up to times times.
func Retry[T any](times int, work func() (T, error)) (T, error) {
	var result T
	var err error
	for attempt := 1; attempt <= times; attempt++ {
		if result, err = work(); err == nil {
			return result, nil
		}
		report(fmt.Sprintf("retry %d", attempt), 0)
	}
	return result, err
}

func report(label string, elapsed time.Duration) {
	fmt.Printf("%s: %s\n", label, elapsed)
}
