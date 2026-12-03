package com.shop.util;

import java.util.function.Supplier;

/** Timing and retry helpers that take lambdas. */
public final class Timing {
  private Timing() {}

  public static <T> T timed(String label, Supplier<T> work) {
    long started = System.nanoTime();
    try {
      return work.get();
    } finally {
      report(label, (System.nanoTime() - started) / 1_000_000);
    }
  }

  public static <T> T retry(int times, Supplier<T> work) {
    for (int attempt = 1; attempt < times; attempt++) {
      try {
        return work.get();
      } catch (RuntimeException error) {
        report("retry " + attempt, 0);
      }
    }
    return work.get();
  }

  private static void report(String label, long millis) {
    System.out.println(label + ": " + millis + "ms");
  }
}
