package adapters

import "fmt"

// Logger is embedded to give types a promoted Log method.
type Logger struct {
	Prefix string
}

// Log prints a message.
func (l Logger) Log(message string) {
	fmt.Printf("%s: %s\n", l.Prefix, message)
}
