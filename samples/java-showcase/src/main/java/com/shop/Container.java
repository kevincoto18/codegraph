package com.shop;

import com.shop.adapters.CompositeNotifier;
import com.shop.adapters.EmailNotifier;
import com.shop.adapters.FakeGateway;
import com.shop.adapters.SmsNotifier;
import com.shop.adapters.SqlOrderRepository;
import com.shop.adapters.StripeGateway;
import com.shop.config.Settings;
import com.shop.domain.Registry;
import com.shop.ports.Notifier;
import com.shop.ports.PaymentGateway;
import com.shop.services.OrderService;
import com.shop.services.Pricing;
import java.util.List;

/** Wires the application together (manual dependency injection). */
public class Container {
  private final Settings settings;
  private final SqlOrderRepository repo;
  private final Notifier notifier;
  private final Registry<PaymentGateway> gateways = new Registry<>();

  public Container(Settings settings) {
    this.settings = settings;
    this.repo = new SqlOrderRepository(settings.databaseUrl());
    this.notifier =
        new CompositeNotifier(
            List.of(new EmailNotifier(settings.smtpHost()), new SmsNotifier("sms-gateway", 160)));
  }

  public SqlOrderRepository repo() {
    return repo;
  }

  public Notifier notifier() {
    return notifier;
  }

  public PaymentGateway payments() {
    return gateways.find("default").orElseGet(() -> gateways.register("default", createGateway()));
  }

  private PaymentGateway createGateway() {
    return settings.databaseUrl().startsWith("memory") ? new FakeGateway() : new StripeGateway("sk_test");
  }

  public OrderService buildService() {
    return new OrderService(repo, notifier, payments(), List.of(Pricing.TEN_PERCENT, Pricing.bulkRule(10)));
  }

  public static Container buildDefault() {
    return new Container(Settings.load());
  }
}
