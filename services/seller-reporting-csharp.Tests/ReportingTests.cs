using Karvio.SellerReporting;
using Xunit;

namespace Karvio.SellerReporting.Tests;

public class ReportingTests
{
    private static SellerTransaction Tx(string id, string type, decimal amount) =>
        new("seller-1", id, type, amount, "INR", DateTimeOffset.Parse("2026-12-25T10:00:00Z"));

    [Fact]
    public void BuildsSalesRefundFeeAndNetTotals()
    {
        var report = Reporting.Build([
            Tx("1", "sale", 1500m), Tx("2", "refund", 200m), Tx("3", "fee", 50m)
        ]);
        Assert.Equal(1500m, report.Sales);
        Assert.Equal(200m, report.Refunds);
        Assert.Equal(50m, report.Fees);
        Assert.Equal(1250m, report.NetAmount);
        Assert.Equal(3, report.TransactionCount);
    }

    [Fact]
    public void RejectsMixedSellers()
    {
        var rows = new[] { Tx("1", "sale", 100m), Tx("2", "sale", 200m) };
        rows[1] = rows[1] with { SellerId = "seller-2" };
        Assert.Throws<ArgumentException>(() => Reporting.Build(rows));
    }

    [Fact]
    public void RejectsUnknownTypeAndNonPositiveAmount()
    {
        Assert.Throws<ArgumentException>(() => Reporting.Build([Tx("1", "chargeback", 10m)]));
        Assert.Throws<ArgumentException>(() => Reporting.Build([Tx("2", "sale", 0m)]));
    }

    [Fact]
    public void CsvQuotesSellerIdentifier()
    {
        var report = Reporting.Build([Tx("1", "sale", 100m) with { SellerId = "seller,one" }]);
        Assert.Contains("\"seller,one\"", Reporting.ToCsv(report));
    }
}
