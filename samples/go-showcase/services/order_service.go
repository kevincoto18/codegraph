package services

import (
	"errors"
	"fmt"

	"example.com/shop/domain"
	"example.com/shop/events"
	"example.com/shop/ports"
	"example.com/shop/util"
)

// Item is one line of an order request.
type Item struct {
	SKU      string
	Quantity int
	Price    float64
}

// Result is what PlaceOrderAsync sends back.
type Result struct {
	Order *domain.Order
	Err   error
}

// OrderService coordinates repositories, payments and notifications.
type OrderService struct {
	repo     ports.OrderRepository
	notifier ports.Notifier
	payments ports.PaymentGateway
	rules    []Rule
}

// NewOrderService wires the service (variadic rules).
func NewOrderService(repo ports.OrderRepository, notifier ports.Notifier, payments ports.PaymentGateway, rules ...Rule) *OrderService {
	return &OrderService{repo: repo, notifier: notifier, payments: payments, rules: rules}
}

// PendingCount counts pending orders.
func (s *OrderService) PendingCount() int {
	return len(s.repo.ListPending())
}

func validate(customer string, items []Item) error {
	if customer == "" || len(items) == 0 {
		return errors.New("an order needs a customer and items")
	}
	return nil
}

// PlaceOrder creates, prices, stores, charges and announces an order.
func (s *OrderService) PlaceOrder(customer string, items []Item) (*domain.Order, error) {
	if err := validate(customer, items); err != nil {
		return nil, err
	}
	order := domain.NewOrder(customer)
	for _, item := range items {
		order.AddLine(item.SKU, item.Quantity, item.Price)
	}
	order.ReplaceLines(ApplyDiscounts(order.Lines(), s.rules))
	orderID := s.repo.Save(order)
	if _, err := s.charge(order, orderID); err != nil {
		return nil, err
	}
	s.notifier.Send(customer, order.Summary())
	events.Publish(events.OrderPlaced{OrderID: orderID, Total: order.Total().Amount})
	order.MarkPaid()
	return order, nil
}

// PlaceOrderAsync places the order in a goroutine.
func (s *OrderService) PlaceOrderAsync(customer string, items []Item) <-chan Result {
	results := make(chan Result, 1)
	go func() {
		order, err := s.PlaceOrder(customer, items)
		results <- Result{Order: order, Err: err}
	}()
	return results
}

func (s *OrderService) charge(order *domain.Order, orderID string) (string, error) {
	return util.Retry(2, func() (string, error) {
		paymentID, err := s.payments.Charge(order.Customer, order.Total())
		return fmt.Sprintf("%s:%s", orderID, paymentID), err
	})
}
