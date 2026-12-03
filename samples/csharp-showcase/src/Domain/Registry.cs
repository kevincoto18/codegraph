using System.Collections.Generic;

namespace Shop.Domain;

/// <summary>Generic registry keyed by name.</summary>
public class Registry<T>
    where T : class
{
    private readonly Dictionary<string, T> items = new();

    public int Count => items.Count;

    public T Register(string key, T item)
    {
        items[key] = item;
        return item;
    }

    public T? Find(string key) => items.TryGetValue(key, out var item) ? item : null;

    public T FindOr(string key, T fallback) => Find(key) ?? fallback;
}
