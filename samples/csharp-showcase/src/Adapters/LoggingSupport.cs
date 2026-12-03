using System;

namespace Shop.Adapters;

/// <summary>Base class that provides logging.</summary>
public abstract class LoggingSupport
{
    protected void Log(string message) => Console.WriteLine($"{GetType().Name}: {message}");
}
