using System;
using System.Collections.Generic;

namespace Shop.Adapters;

/// <summary>A disposable database session.</summary>
public sealed class Session : IDisposable
{
    private readonly string url;
    private readonly Dictionary<string, object> rows = new();
    private bool open;

    public Session(string url)
    {
        this.url = url;
    }

    public Session Begin()
    {
        open = true;
        return this;
    }

    public void Add(string key, object row)
    {
        EnsureOpen();
        rows[key] = row;
    }

    public object? Find(string key)
    {
        EnsureOpen();
        return rows.TryGetValue(key, out var row) ? row : null;
    }

    public void Dispose() => open = false;

    private void EnsureOpen()
    {
        if (!open)
        {
            throw new InvalidOperationException($"session closed: {url}");
        }
    }
}
