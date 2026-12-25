using Karvio.SellerReporting;

var builder = WebApplication.CreateBuilder(args);
var app = builder.Build();

app.MapGet("/health", () => Results.Ok(new { status = "ok", service = "seller-reporting-csharp" }));

app.MapPost("/api/v1/seller-reports/summary", (List<SellerTransaction>? transactions) =>
{
    try { return Results.Ok(Reporting.Build(transactions ?? [])); }
    catch (ArgumentException ex) { return Results.BadRequest(new { error = ex.Message }); }
});

app.MapPost("/api/v1/seller-reports/csv", (List<SellerTransaction>? transactions) =>
{
    try
    {
        var report = Reporting.Build(transactions ?? []);
        return Results.Text(Reporting.ToCsv(report), "text/csv; charset=utf-8");
    }
    catch (ArgumentException ex) { return Results.BadRequest(new { error = ex.Message }); }
});

app.Run();

public partial class Program { }
