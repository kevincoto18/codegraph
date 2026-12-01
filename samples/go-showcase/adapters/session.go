// Package adapters implements the ports.
package adapters

import "fmt"

// Session is a database session.
type Session struct {
	url  string
	rows map[string]any
	open bool
}

// NewSession creates a closed session.
func NewSession(url string) *Session {
	return &Session{url: url, rows: map[string]any{}}
}

// Begin opens the session.
func (s *Session) Begin() *Session {
	s.open = true
	return s
}

// Add stores a row.
func (s *Session) Add(key string, row any) {
	s.ensureOpen()
	s.rows[key] = row
}

// Find reads a row.
func (s *Session) Find(key string) (any, bool) {
	s.ensureOpen()
	row, ok := s.rows[key]
	return row, ok
}

// Close closes the session.
func (s *Session) Close() error {
	s.open = false
	return nil
}

func (s *Session) ensureOpen() {
	if !s.open {
		panic(fmt.Sprintf("session closed: %s", s.url))
	}
}
