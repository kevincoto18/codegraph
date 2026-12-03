package adapters

import (
	"fmt"

	"example.com/shop/domain"
	"example.com/shop/ports"
)

// Compile-time check: not a call.
var _ ports.OrderRepository = (*SQLOrderRepository)(nil)

// SQLOrderRepository stores orders; `r.cache[id]` is a map index, not Get.
type SQLOrderRepository struct {
	url   string
	cache map[string]*domain.Order
	ids   []string
}

// NewSQLOrderRepository creates a repository.
func NewSQLOrderRepository(url string) *SQLOrderRepository {
	return &SQLOrderRepository{url: url, cache: map[string]*domain.Order{}}
}

// Save stores order inside a session closed with defer.
func (r *SQLOrderRepository) Save(order *domain.Order) string {
	orderID := fmt.Sprintf("%s-%d", order.Customer, len(r.ids)+1)
	session := r.openSession()
	defer session.Close()
	session.Add(orderID, order)
	r.cache[orderID] = order
	r.ids = append(r.ids, orderID)
	return orderID
}

// Get returns a stored order.
func (r *SQLOrderRepository) Get(orderID string) (*domain.Order, bool) {
	order, ok := r.cache[orderID]
	return order, ok
}

// ListPending returns the orders still new.
func (r *SQLOrderRepository) ListPending() []*domain.Order {
	all := make([]*domain.Order, 0, len(r.ids))
	for _, id := range r.ids {
		all = append(all, r.cache[id])
	}
	return filter(all, func(order *domain.Order) bool {
		return order.Status == domain.New && !order.IsEmpty()
	})
}

func (r *SQLOrderRepository) openSession() *Session {
	return NewSession(r.url).Begin()
}

func filter[T any](items []T, keep func(T) bool) []T {
	var kept []T
	for _, item := range items {
		if keep(item) {
			kept = append(kept, item)
		}
	}
	return kept
}
