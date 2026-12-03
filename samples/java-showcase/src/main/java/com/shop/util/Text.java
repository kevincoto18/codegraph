package com.shop.util;

import java.text.Normalizer;

/** Text helpers; `Normalizer.normalize` is the JDK method, not `normalize` below. */
public final class Text {
  private Text() {}

  public static String slugify(String value) {
    return normalize(value).replaceAll("[^a-z0-9]+", "-").replaceAll("^-|-$", "");
  }

  private static String normalize(String value) {
    return Normalizer.normalize(value, Normalizer.Form.NFKD).toLowerCase();
  }

  public static String truncate(String value, int length) {
    return value.length() <= length ? value : value.substring(0, length - 1) + "…";
  }
}
