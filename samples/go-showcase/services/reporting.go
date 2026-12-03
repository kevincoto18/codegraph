package services

import (
	"fmt"
	"strings"

	"example.com/shop/domain"
	"example.com/shop/ports"
	"example.com/shop/util"
)

// StatusCounts counts pending orders by status.
func StatusCounts(repo ports.OrderRepository) map[string]int {
	counts := map[string]int{}
	for _, order := range repo.ListPending() {
		counts[order.Status.Label()]++
	}
	return counts
}

// Describe formats one order.
func Describe(order *domain.Order) string {
	var prefix string
	switch order.Status {
	case domain.New:
		prefix = "new"
	default:
		prefix = strings.ToLower(order.Status.Label())
	}
	return fmt.Sprintf("[%s] %s %s", prefix, util.Slugify(order.Customer), util.Truncate(order.Summary(), 20))
}

// DailyReport lists the pending orders (Describe is passed as a value).
func DailyReport(repo ports.OrderRepository) string {
	lines := mapOrders(repo.ListPending(), Describe)
	if len(lines) == 0 {
		return "no pending orders"
	}
	return fmt.Sprintf("%d pending\n%s", len(lines), strings.Join(lines, "\n"))
}

func mapOrders(orders []*domain.Order, describe func(*domain.Order) string) []string {
	out := make([]string, 0, len(orders))
	for _, order := range orders {
		out = append(out, describe(order))
	}
	return out
}
