package adapters

import (
	"fmt"

	"example.com/shop/ports"
)

// EmailNotifier sends e-mail; Log is promoted from the embedded Logger.
type EmailNotifier struct {
	Logger
	host string
	sent []string
}

// NewEmailNotifier creates an e-mail notifier.
func NewEmailNotifier(host string) *EmailNotifier {
	return &EmailNotifier{Logger: Logger{Prefix: "email"}, host: host}
}

// Send sends an e-mail.
func (n *EmailNotifier) Send(recipient, message string) {
	body := n.format(recipient, message)
	n.sent = append(n.sent, body)
	n.Log(fmt.Sprintf("email to %s via %s", recipient, n.host))
}

func (n *EmailNotifier) format(recipient, message string) string {
	return fmt.Sprintf("To: %s\n\n%s", recipient, message)
}

// SMSNotifier embeds *EmailNotifier and calls it explicitly.
type SMSNotifier struct {
	*EmailNotifier
	maxLength int
}

// NewSMSNotifier creates an SMS notifier.
func NewSMSNotifier(host string, maxLength int) *SMSNotifier {
	return &SMSNotifier{EmailNotifier: NewEmailNotifier(host), maxLength: maxLength}
}

// Send shortens the message and sends it as e-mail.
func (n *SMSNotifier) Send(recipient, message string) {
	n.EmailNotifier.Send(recipient, n.shorten(message))
}

func (n *SMSNotifier) shorten(message string) string {
	if len(message) <= n.maxLength {
		return message
	}
	return message[:n.maxLength]
}

// CompositeNotifier fans out through the interface.
type CompositeNotifier struct {
	notifiers []ports.Notifier
}

// NewCompositeNotifier creates a composite notifier.
func NewCompositeNotifier(notifiers ...ports.Notifier) *CompositeNotifier {
	return &CompositeNotifier{notifiers: notifiers}
}

// Send sends through every notifier.
func (c *CompositeNotifier) Send(recipient, message string) {
	for _, notifier := range c.notifiers {
		notifier.Send(recipient, message)
	}
}
