// Package ports declares the interfaces the services depend on.
package ports

import "example.com/shop/domain"

// OrderRepository stores orders.
type OrderRepository interface {
	Save(order *domain.Order) string
	Get(orderID string) (*domain.Order, bool)
	ListPending() []*domain.Order
}

// Notifier sends messages.
type Notifier interface {
	Send(recipient, message string)
}

// PaymentGateway charges customers.
type PaymentGateway interface {
	Charge(customer string, amount domain.Money) (string, error)
}

// SendAll sends message to every recipient through any notifier.
func SendAll(notifier Notifier, recipients []string, message string) {
	for _, recipient := range recipients {
		notifier.Send(recipient, message)
	}
}
