namespace Karvio.SellerReporting;

public sealed record SellerTransaction(
    string SellerId,
    string TransactionId,
    string Type,
    decimal Amount,
    string Currency,
    DateTimeOffset OccurredAt);

public sealed record SellerReport(
    string SellerId,
    string Currency,
    int TransactionCount,
    decimal Sales,
    decimal Refunds,
    decimal Fees,
    decimal NetAmount);

public static class Reporting
{
    private static readonly HashSet<string> AllowedTypes =
        new(StringComparer.OrdinalIgnoreCase) { "sale", "refund", "fee" };

    public static SellerReport Build(IEnumerable<SellerTransaction> input)
    {
        ArgumentNullException.ThrowIfNull(input);
        var rows = input.ToArray();
        if (rows.Length == 0) throw new ArgumentException("At least one transaction is required.");
        if (rows.Length > 5000) throw new ArgumentException("A report can contain at most 5000 transactions.");

        var sellerId = Required(rows[0].SellerId, "sellerId");
        var currency = Required(rows[0].Currency, "currency").ToUpperInvariant();
        if (currency.Length != 3 || !currency.All(char.IsAsciiLetter))
            throw new ArgumentException("Currency must be a three-letter code.");

        foreach (var row in rows)
        {
            if (!StringComparer.Ordinal.Equals(Required(row.SellerId, "sellerId"), sellerId))
                throw new ArgumentException("All transactions must belong to the same seller.");
            if (!StringComparer.OrdinalIgnoreCase.Equals(Required(row.Currency, "currency"), currency))
                throw new ArgumentException("All transactions must use the same currency.");
            _ = Required(row.TransactionId, "transactionId");
            if (!AllowedTypes.Contains(row.Type))
                throw new ArgumentException("Transaction type must be sale, refund, or fee.");
            if (row.Amount <= 0) throw new ArgumentException("Transaction amounts must be positive.");
        }

        var sales = rows.Where(x => x.Type.Equals("sale", StringComparison.OrdinalIgnoreCase)).Sum(x => x.Amount);
        var refunds = rows.Where(x => x.Type.Equals("refund", StringComparison.OrdinalIgnoreCase)).Sum(x => x.Amount);
        var fees = rows.Where(x => x.Type.Equals("fee", StringComparison.OrdinalIgnoreCase)).Sum(x => x.Amount);
        return new SellerReport(sellerId, currency, rows.Length, sales, refunds, fees, sales - refunds - fees);
    }

    public static string ToCsv(SellerReport report)
    {
        ArgumentNullException.ThrowIfNull(report);
        return string.Join("\n", new[]
        {
            "sellerId,currency,transactionCount,sales,refunds,fees,netAmount",
            string.Join(",", Escape(report.SellerId), Escape(report.Currency),
                report.TransactionCount.ToString(System.Globalization.CultureInfo.InvariantCulture),
                report.Sales.ToString(System.Globalization.CultureInfo.InvariantCulture),
                report.Refunds.ToString(System.Globalization.CultureInfo.InvariantCulture),
                report.Fees.ToString(System.Globalization.CultureInfo.InvariantCulture),
                report.NetAmount.ToString(System.Globalization.CultureInfo.InvariantCulture))
        }) + "\n";
    }

    private static string Required(string? value, string field)
    {
        if (string.IsNullOrWhiteSpace(value)) throw new ArgumentException($"{field} is required.");
        return value.Trim();
    }

    private static string Escape(string value) =>
        "\"" + value.Replace("\"", "\"\"", StringComparison.Ordinal) + "\"";
}
