// Package domain holds the business types.
package domain

import (
	"errors"
	"math"
)

// ErrCurrency is returned when two amounts have different currencies.
var ErrCurrency = errors.New("currency mismatch")

// Money is an amount in a currency.
type Money struct {
	Amount   float64
	Currency string
}

// Of returns an amount in USD.
func Of(amount float64) Money {
	return Money{Amount: amount, Currency: "USD"}
}

// Add returns the sum of two amounts (a multi-value result).
func (m Money) Add(other Money) (Money, error) {
	if err := checkSameCurrency(m, other); err != nil {
		return Money{}, err
	}
	return Money{Amount: m.Amount + other.Amount, Currency: m.Currency}, nil
}

// Scaled multiplies the amount by factor.
func (m Money) Scaled(factor float64) Money {
	return Money{Amount: math.Round(m.Amount*factor*100) / 100, Currency: m.Currency}
}

func checkSameCurrency(left, right Money) error {
	if left.Currency != right.Currency {
		return ErrCurrency
	}
	return nil
}
