using System.Text;
using System.Text.RegularExpressions;

namespace Shop.Utils;

/// <summary>String helpers; `value.Normalize(...)` is the string method, not <see cref="Normalize"/>.</summary>
public static class Text
{
    public static string Slugify(string value) => Regex.Replace(Normalize(value), "[^a-z0-9]+", "-").Trim('-');

    public static string Truncate(this string value, int length) =>
        value.Length <= length ? value : value.Substring(0, length - 1) + "…";

    private static string Normalize(string value) => value.Normalize(NormalizationForm.FormKD).ToLowerInvariant();
}
