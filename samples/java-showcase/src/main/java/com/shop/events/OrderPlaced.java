package com.shop.events;

/** Event published when an order is placed. */
public final class OrderPlaced {
  private final String orderId;
  private final double total;

  public OrderPlaced(String orderId, double total) {
    this.orderId = orderId;
    this.total = total;
  }

  public String orderId() {
    return orderId;
  }

  public double total() {
    return total;
  }
}
