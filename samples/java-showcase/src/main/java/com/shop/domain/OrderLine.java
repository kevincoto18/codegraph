package com.shop.domain;

/** One line of an order. */
public final class OrderLine {
  private final String sku;
  private final int quantity;
  private final Money unitPrice;

  public OrderLine(String sku, int quantity, Money unitPrice) {
    this.sku = sku;
    this.quantity = quantity;
    this.unitPrice = unitPrice;
  }

  public Money subtotal() {
    return unitPrice.scaled(quantity);
  }

  public String sku() {
    return sku;
  }

  public int quantity() {
    return quantity;
  }

  public Money unitPrice() {
    return unitPrice;
  }
}
