// Package services holds the use cases.
package services

import (
	"sort"

	"example.com/shop/domain"
)

// Rule transforms an order line; `rule(current)` calls a function value.
type Rule func(domain.OrderLine) domain.OrderLine

// TenPercent is a package-level variable initialised with a function literal.
var TenPercent Rule = func(line domain.OrderLine) domain.OrderLine {
	return PercentOff(line, 0.10)
}

// PercentOff discounts a line.
func PercentOff(line domain.OrderLine, rate float64) domain.OrderLine {
	line.UnitPrice = line.UnitPrice.Scaled(1 - rate)
	return line
}

// BulkRule returns a closure.
func BulkRule(minQuantity int) Rule {
	return func(line domain.OrderLine) domain.OrderLine {
		if line.Quantity >= minQuantity {
			return PercentOff(line, 0.05)
		}
		return line
	}
}

// LineKey sorts lines by subtotal.
func LineKey(line domain.OrderLine) float64 {
	return line.Subtotal().Amount
}

// ApplyDiscounts sorts the lines (LineKey is passed as a value) and applies the rules.
func ApplyDiscounts(lines []domain.OrderLine, rules []Rule) []domain.OrderLine {
	sorted := sortBy(lines, LineKey)
	result := make([]domain.OrderLine, 0, len(sorted))
	for _, line := range sorted {
		current := line
		for _, rule := range rules {
			current = rule(current)
		}
		result = append(result, current)
	}
	return result
}

// Cheapest returns the line with the lowest subtotal.
func Cheapest(lines []domain.OrderLine) (domain.OrderLine, bool) {
	if len(lines) == 0 {
		return domain.OrderLine{}, false
	}
	best := lines[0]
	for _, line := range lines[1:] {
		if line.Subtotal().Amount < best.Subtotal().Amount {
			best = line
		}
	}
	return best, true
}

func sortBy(lines []domain.OrderLine, key func(domain.OrderLine) float64) []domain.OrderLine {
	sorted := append([]domain.OrderLine(nil), lines...)
	sort.Slice(sorted, func(i, j int) bool { return key(sorted[i]) > key(sorted[j]) })
	return sorted
}
