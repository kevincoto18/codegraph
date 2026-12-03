package com.shop.adapters;

import com.shop.domain.Money;
import com.shop.ports.PaymentGateway;
import java.util.Map;
import java.util.UUID;

/** A real-looking payment gateway. */
public class StripeGateway extends PaymentGateway {
  private final String apiKey;

  public StripeGateway(String apiKey) {
    this.apiKey = apiKey;
  }

  @Override
  public String charge(String customer, Money amount) {
    Map<String, Object> payload = payload(customer, amount);
    return request("/charges", payload);
  }

  private Map<String, Object> payload(String customer, Money amount) {
    return Map.of("customer", customer, "amount", amount.amount(), "key", apiKey);
  }

  private String request(String path, Map<String, Object> payload) {
    log("POST " + path + " " + payload);
    return UUID.randomUUID().toString();
  }
}
