package services

import (
	"testing"

	"example.com/shop/domain"
)

type fakeRepository struct {
	saved []*domain.Order
}

func (r *fakeRepository) Save(order *domain.Order) string {
	r.saved = append(r.saved, order)
	return "id"
}

func (r *fakeRepository) Get(orderID string) (*domain.Order, bool) {
	return nil, false
}

func (r *fakeRepository) ListPending() []*domain.Order {
	return r.saved
}

type fakeNotifier struct {
	messages []string
}

func (n *fakeNotifier) Send(recipient, message string) {
	n.messages = append(n.messages, recipient+": "+message)
}

// FakeGateway has the same name as adapters.FakeGateway, in another package.
type FakeGateway struct{}

func (FakeGateway) Charge(customer string, amount domain.Money) (string, error) {
	return customer + amount.Scaled(1).Currency, nil
}

func TestPlaceOrder(t *testing.T) {
	service := NewOrderService(&fakeRepository{}, &fakeNotifier{}, FakeGateway{})
	order, err := service.PlaceOrder("ada", []Item{{SKU: "book", Quantity: 2, Price: 10}})
	if err != nil || order.Total().Amount != 20 || service.PendingCount() != 1 {
		t.Fatalf("unexpected order: %v", err)
	}
}

func TestEmptyOrder(t *testing.T) {
	if !domain.NewOrder("nobody").IsEmpty() {
		t.Fatal("expected an empty order")
	}
}
