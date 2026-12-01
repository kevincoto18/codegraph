package com.shop.adapters;

import com.shop.domain.Order;
import com.shop.domain.OrderStatus;
import com.shop.ports.OrderRepository;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Collectors;

/** Order repository backed by the fake session; `cache.get()` is the map method. */
public class SqlOrderRepository implements OrderRepository {
  private final String url;
  private final Map<String, Order> cache = new LinkedHashMap<>();

  public SqlOrderRepository(String url) {
    this.url = url;
  }

  @Override
  public String save(Order order) {
    String orderId = order.customer() + "-" + (cache.size() + 1);
    try (Session session = openSession()) {
      session.add(orderId, order);
    }
    cache.put(orderId, order);
    return orderId;
  }

  @Override
  public Optional<Order> get(String orderId) {
    return Optional.ofNullable(cache.get(orderId));
  }

  @Override
  public List<Order> listPending() {
    return cache.values().stream()
        .filter(order -> order.status() == OrderStatus.NEW)
        .collect(Collectors.toList());
  }

  private Session openSession() {
    return new Session(url).begin();
  }
}
