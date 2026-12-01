package com.shop.services;

import com.shop.Container;
import com.shop.domain.Order;
import com.shop.domain.OrderLine;
import com.shop.events.EventBus;
import com.shop.events.OrderPlaced;
import com.shop.ports.Notifier;
import com.shop.ports.OrderRepository;
import com.shop.ports.PaymentGateway;
import com.shop.util.Timing;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.function.UnaryOperator;

/** Coordinates repositories, payments and notifications (constructor injection). */
public class OrderService {
  private final OrderRepository repo;
  private final Notifier notifier;
  private final PaymentGateway payments;
  private final List<UnaryOperator<OrderLine>> rules;

  public OrderService(
      OrderRepository repo,
      Notifier notifier,
      PaymentGateway payments,
      List<UnaryOperator<OrderLine>> rules) {
    this.repo = repo;
    this.notifier = notifier;
    this.payments = payments;
    this.rules = rules;
  }

  public static OrderService create(Container container) {
    return new OrderService(container.repo(), container.notifier(), container.payments(), List.of());
  }

  private static void validate(String customer, List<Item> items) {
    if (customer.isEmpty() || items.isEmpty()) {
      throw new IllegalArgumentException("an order needs a customer and items");
    }
  }

  public int pendingCount() {
    return repo.listPending().size();
  }

  public Order placeOrder(String customer, List<Item> items) {
    validate(customer, items);
    var order = new Order(customer);
    for (Item item : items) {
      order.addLine(item.sku(), item.quantity(), item.price());
    }
    order.replaceLines(Pricing.applyDiscounts(order.lines(), rules));
    String orderId = repo.save(order);
    charge(order, orderId);
    notifier.send(customer, order.summary());
    EventBus.publish(new OrderPlaced(orderId, order.total().amount()));
    return order;
  }

  public CompletableFuture<Order> placeOrderAsync(String customer, List<Item> items) {
    return reserveStock(items).thenApply(ignored -> placeOrder(customer, items));
  }

  private String charge(Order order, String orderId) {
    return Timing.retry(2, () -> orderId + ":" + payments.charge(order.customer(), order.total()));
  }

  private CompletableFuture<Void> reserveStock(List<Item> items) {
    return CompletableFuture.runAsync(() -> items.size());
  }

  /** One line of an order request. */
  public static final class Item {
    private final String sku;
    private final int quantity;
    private final double price;

    public Item(String sku, int quantity, double price) {
      this.sku = sku;
      this.quantity = quantity;
      this.price = price;
    }

    public String sku() {
      return sku;
    }

    public int quantity() {
      return quantity;
    }

    public double price() {
      return price;
    }
  }
}
