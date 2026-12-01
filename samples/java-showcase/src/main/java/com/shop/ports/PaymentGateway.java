package com.shop.ports;

import com.shop.domain.Money;

/** Charges customers. */
public abstract class PaymentGateway {
  public abstract String charge(String customer, Money amount);

  public void refund(String paymentId) {
    log("refund " + paymentId);
  }

  protected void log(String message) {
    System.out.println(message);
  }
}
