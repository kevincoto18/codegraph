package com.shop.domain;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Iterator;
import java.util.List;

/** An order; `lines.add()` is the list method, not `Money.add()`. */
public class Order implements Iterable<OrderLine> {
  private final String customer;
  private final List<OrderLine> lines = new ArrayList<>();
  private OrderStatus status = OrderStatus.NEW;

  public Order(String customer) {
    this.customer = customer;
  }

  public static Order create(String customer, OrderLine... lines) {
    Order order = new Order(customer);
    order.lines.addAll(Arrays.asList(lines));
    return order;
  }

  public OrderLine addLine(String sku, int quantity, double price) {
    OrderLine line = new OrderLine(sku, quantity, Money.of(price));
    lines.add(line);
    return line;
  }

  public Money total() {
    Money amount = Money.of(0);
    for (OrderLine line : lines) {
      amount = amount.add(line.subtotal());
    }
    return amount;
  }

  public String summary() {
    return customer + ": " + status.label() + " " + total().amount();
  }

  public boolean isEmpty() {
    return lines.isEmpty();
  }

  public String customer() {
    return customer;
  }

  public OrderStatus status() {
    return status;
  }

  public List<OrderLine> lines() {
    return lines;
  }

  public void replaceLines(List<OrderLine> newLines) {
    lines.clear();
    lines.addAll(newLines);
  }

  @Override
  public Iterator<OrderLine> iterator() {
    return lines.iterator();
  }

  /** Table metadata (a nested class). */
  public static final class Meta {
    public static final String TABLE = "orders";

    private Meta() {}

    public static String describe() {
      return "table " + TABLE;
    }
  }
}
