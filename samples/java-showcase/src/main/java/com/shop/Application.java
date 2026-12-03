package com.shop;

import com.shop.domain.Order;
import com.shop.services.OrderService;
import com.shop.services.Reporting;
import java.util.List;

/** Application object and command line entry point. */
public class Application {
  private final Container container;
  private final OrderService service;

  public Application(Container container) {
    this.container = container;
    this.service = container.buildService();
  }

  public String place(String customer, List<OrderService.Item> items) {
    Order order = service.placeOrder(customer, items);
    return order.summary();
  }

  public String report() {
    return Reporting.dailyReport(container.repo());
  }

  public Container container() {
    return container;
  }

  public OrderService service() {
    return service;
  }

  public static Application create() {
    return new Application(Container.buildDefault());
  }

  public static void main(String[] args) {
    Application app = create();
    if (args.length > 1 && args[0].equals("order")) {
      System.out.println(app.place(args[1], List.of(new OrderService.Item("book", 1, 10))));
    } else {
      System.out.println(app.report());
    }
  }
}
