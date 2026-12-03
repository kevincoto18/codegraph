package com.shop.adapters;

/** Sends short messages. */
public class SmsNotifier extends EmailNotifier {
  private final int maxLength;

  public SmsNotifier(String host, int maxLength) {
    super(host);
    this.maxLength = maxLength;
  }

  @Override
  public void send(String recipient, String message) {
    super.send(recipient, shorten(message));
  }

  private String shorten(String message) {
    return message.length() <= maxLength ? message : message.substring(0, maxLength);
  }
}
