package com.shop.services;

import com.shop.domain.OrderLine;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.function.UnaryOperator;
import java.util.stream.Collectors;

/** Discount rules: lambdas, method references and a field initializer. */
public final class Pricing {
  public static final UnaryOperator<OrderLine> TEN_PERCENT = line -> percentOff(line, 0.10);

  private Pricing() {}

  public static OrderLine percentOff(OrderLine line, double rate) {
    return new OrderLine(line.sku(), line.quantity(), line.unitPrice().scaled(1 - rate));
  }

  public static UnaryOperator<OrderLine> bulkRule(int minQuantity) {
    return line -> line.quantity() >= minQuantity ? percentOff(line, 0.05) : line;
  }

  public static double lineKey(OrderLine line) {
    return line.subtotal().amount();
  }

  public static List<OrderLine> applyDiscounts(
      List<OrderLine> lines, List<UnaryOperator<OrderLine>> rules) {
    return lines.stream()
        .sorted(Comparator.comparingDouble(Pricing::lineKey).reversed())
        .map(
            line -> {
              OrderLine current = line;
              for (UnaryOperator<OrderLine> rule : rules) {
                current = rule.apply(current);
              }
              return current;
            })
        .collect(Collectors.toList());
  }

  public static Optional<OrderLine> cheapest(List<OrderLine> lines) {
    return lines.stream().min(Comparator.comparingDouble(line -> line.subtotal().amount()));
  }
}
