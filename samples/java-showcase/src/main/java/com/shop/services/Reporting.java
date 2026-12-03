package com.shop.services;

import com.shop.domain.Order;
import com.shop.ports.OrderRepository;
import com.shop.util.Text;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Collectors;

/** Reports; `lines.isEmpty()` is the list method, not `Order.isEmpty()`. */
public final class Reporting {
  private Reporting() {}

  public static Map<String, Integer> statusCounts(OrderRepository repo) {
    Map<String, Integer> counts = new TreeMap<>();
    for (Order order : repo.listPending()) {
      counts.merge(order.status().label(), 1, Integer::sum);
    }
    return counts;
  }

  public static String describe(Order order) {
    String prefix;
    switch (order.status()) {
      case NEW:
        prefix = "new";
        break;
      default:
        prefix = order.status().label().toLowerCase();
    }
    return "[" + prefix + "] " + Text.slugify(order.customer()) + " " + Text.truncate(order.summary(), 20);
  }

  public static String dailyReport(OrderRepository repo) {
    List<String> lines =
        repo.listPending().stream().map(Reporting::describe).collect(Collectors.toList());
    return lines.isEmpty()
        ? "no pending orders"
        : lines.size() + " pending\n" + String.join("\n", lines) + "\n" + Order.Meta.describe();
  }
}
