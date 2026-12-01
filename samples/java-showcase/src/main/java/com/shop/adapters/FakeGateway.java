package com.shop.adapters;

import com.shop.domain.Money;
import com.shop.ports.PaymentGateway;
import java.util.ArrayList;
import java.util.List;

/** A gateway that only records charges. */
public class FakeGateway extends PaymentGateway {
  private final List<Money> charges = new ArrayList<>();

  @Override
  public String charge(String customer, Money amount) {
    charges.add(amount);
    return "fake-" + charges.size();
  }
}
