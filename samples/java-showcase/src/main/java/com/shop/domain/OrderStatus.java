package com.shop.domain;

/** Status of an order; `name()` is the built-in enum method. */
public enum OrderStatus {
  NEW,
  PAID,
  SHIPPED;

  public String label() {
    String name = name().toLowerCase();
    return Character.toUpperCase(name.charAt(0)) + name.substring(1);
  }

  public boolean isFinal() {
    return this == SHIPPED;
  }
}
