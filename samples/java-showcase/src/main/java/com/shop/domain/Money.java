package com.shop.domain;

import java.util.Objects;

/** An amount in a currency. */
public final class Money {
  private final double amount;
  private final String currency;

  public Money(double amount, String currency) {
    this.amount = amount;
    this.currency = currency;
  }

  public static Money of(double amount) {
    return new Money(amount, "USD");
  }

  public Money add(Money other) {
    checkSameCurrency(this, other);
    return new Money(amount + other.amount, currency);
  }

  public Money scaled(double factor) {
    return new Money(Math.round(amount * factor * 100) / 100.0, currency);
  }

  public double amount() {
    return amount;
  }

  public String currency() {
    return currency;
  }

  private static void checkSameCurrency(Money left, Money right) {
    if (!Objects.equals(left.currency, right.currency)) {
      throw new IllegalArgumentException("currency mismatch");
    }
  }
}
