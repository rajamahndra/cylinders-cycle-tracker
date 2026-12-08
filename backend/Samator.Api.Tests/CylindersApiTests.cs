using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace Samator.Api.Tests;

public sealed class CylindersApiTests
{
    [Fact]
    public async Task Status_enforces_transitions_and_customer_rules()
    {
        using var factory = new ApiFactory();
        using var client = await factory.CreateSignedInClient();

        var retired = await client.PostAsJsonAsync("/api/cylinders/37/status", new { status = "Filled" });
        Assert.Equal(HttpStatusCode.BadRequest, retired.StatusCode);
        var noCustomer = await client.PostAsJsonAsync("/api/cylinders/5/status", new { status = "Delivered" });
        Assert.Equal(HttpStatusCode.BadRequest, noCustomer.StatusCode);
        var longCustomer = await client.PostAsJsonAsync("/api/cylinders/5/status",
            new { status = "Delivered", customerName = new string('x', 121) });
        Assert.Equal(HttpStatusCode.BadRequest, longCustomer.StatusCode);

        var delivered = await client.PostAsJsonAsync("/api/cylinders/5/status",
            new { status = "Delivered", customerName = "  Café O'Brien  " });
        delivered.EnsureSuccessStatusCode();
        var cylinder = await delivered.Content.ReadFromJsonAsync<Cylinder>();
        Assert.NotNull(cylinder);
        Assert.Equal(CylinderStatus.Delivered, cylinder.Status);
        Assert.Equal("Café O'Brien", cylinder.CustomerName);
        Assert.Equal(DateTimeKind.Utc, cylinder.LastUpdated.Kind);
        Assert.Single((await List(client, "?search=Caf%C3%A9%20O%27Brien&status=Delivered")).Items);

        var returned = await client.PostAsJsonAsync("/api/cylinders/5/status",
            new { status = "Empty", customerName = "Ignored" });
        returned.EnsureSuccessStatusCode();
        cylinder = await client.GetFromJsonAsync<Cylinder>("/api/cylinders/5");
        Assert.NotNull(cylinder);
        Assert.Equal(CylinderStatus.Empty, cylinder.Status);
        Assert.Null(cylinder.CustomerName);
        Assert.Empty((await List(client, "?search=Caf%C3%A9%20O%27Brien")).Items);
    }

    [Fact]
    public async Task Create_and_edit_enforce_unique_serials_and_preserve_status()
    {
        using var factory = new ApiFactory();
        using var client = await factory.CreateSignedInClient();

        var duplicate = await client.PostAsJsonAsync("/api/cylinders", new { serialNumber = "cyl-000123", gasType = "Oxygen" });
        Assert.Equal(HttpStatusCode.Conflict, duplicate.StatusCode);
        Assert.Equal("application/problem+json", duplicate.Content.Headers.ContentType?.MediaType);
        var invalid = await client.PostAsJsonAsync("/api/cylinders", new { serialNumber = "CYL-12345", gasType = "Air" });
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
        var errors = (await invalid.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errors");
        Assert.True(errors.TryGetProperty("serialNumber", out _));
        Assert.True(errors.TryGetProperty("gasType", out _));

        var created = await client.PostAsJsonAsync("/api/cylinders", new { serialNumber = " cyl-000125 ", gasType = "Carbon Dioxide" });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        Assert.NotNull(created.Headers.Location);
        var cylinder = await client.GetFromJsonAsync<Cylinder>(created.Headers.Location);
        Assert.NotNull(cylinder);
        Assert.True(cylinder.Id > 87);
        Assert.Equal("CYL-000125", cylinder.SerialNumber);
        Assert.Equal("Carbon Dioxide", cylinder.GasType);
        Assert.Equal(CylinderStatus.Empty, cylinder.Status);
        Assert.Null(cylinder.CustomerName);

        duplicate = await client.PutAsJsonAsync("/api/cylinders/32", new { serialNumber = "cyl-000123", gasType = "Argon" });
        Assert.Equal(HttpStatusCode.Conflict, duplicate.StatusCode);
        var before = await client.GetFromJsonAsync<Cylinder>("/api/cylinders/32");
        var edited = await client.PutAsJsonAsync("/api/cylinders/32",
            new { serialNumber = "cyl-000126", gasType = "Argon", status = "Retired" });
        edited.EnsureSuccessStatusCode();
        var after = await edited.Content.ReadFromJsonAsync<Cylinder>();
        Assert.NotNull(before);
        Assert.NotNull(after);
        Assert.Equal("CYL-000126", after.SerialNumber);
        Assert.Equal("Argon", after.GasType);
        Assert.Equal(CylinderStatus.Delivered, after.Status);
        Assert.Equal(before.CustomerName, after.CustomerName);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/api/cylinders/1000")).StatusCode);
    }

    [Fact]
    public async Task List_validates_paging_and_supports_stable_sort_and_literal_search()
    {
        using var factory = new ApiFactory();
        using var client = await factory.CreateSignedInClient();

        foreach (var query in new[] { "?page=0", "?pageSize=0", "?pageSize=51", "?status=1" })
            Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync("/api/cylinders" + query)).StatusCode);

        var summary = await client.GetFromJsonAsync<JsonElement>("/api/cylinders/summary");
        Assert.Equal(87, summary.GetProperty("totalCount").GetInt32());
        Assert.Equal(32, summary.GetProperty("byStatus").GetProperty("Delivered").GetInt32());

        var first = await List(client, "");
        Assert.Equal(87, first.TotalCount);
        Assert.Equal(1, first.Page);
        Assert.Equal(10, first.PageSize);
        Assert.Equal(10, first.Items.Length);
        Assert.Empty((await List(client, "?page=2147483647&pageSize=50")).Items);
        var records = (await List(client, "?pageSize=50")).Items
            .Concat((await List(client, "?page=2&pageSize=50")).Items).ToArray();
        Assert.Equal(87, records.Select(c => c.Id).Distinct().Count());
        Assert.Equal(records.OrderByDescending(c => c.LastUpdated).ThenBy(c => c.Id).Select(c => c.Id),
            records.Select(c => c.Id));

        var customers = await List(client, "?search=o%27brien&status=Delivered");
        Assert.NotEmpty(customers.Items);
        Assert.All(customers.Items, c =>
        {
            Assert.Equal(CylinderStatus.Delivered, c.Status);
            Assert.Contains("O'Brien", c.CustomerName);
        });
        Assert.NotEmpty((await List(client, "?search=%C3%B6stara")).Items);
        Assert.Empty((await List(client, "?search=%25")).Items);
        Assert.Equal("CYL-000123", Assert.Single((await List(client, "?search=cyl-000123")).Items).SerialNumber);
    }

    [Fact]
    public async Task List_filters_by_inclusive_Jakarta_dates_before_paging()
    {
        using var factory = new ApiFactory();
        using var client = await factory.CreateSignedInClient();

        foreach (var query in new[] { "?updatedFrom=2026-02-30", "?updatedFrom=2026-08-22&updatedTo=2026-08-21" })
            Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync("/api/cylinders" + query)).StatusCode);

        const string period = "?updatedFrom=2026-08-21&updatedTo=2026-08-21";
        var first = await List(client, period + "&pageSize=1");
        Assert.Equal(4, first.TotalCount);
        Assert.Single(first.Items);
        var results = await List(client, period);
        Assert.Contains(results.Items, c => c.SerialNumber == "CYL-256590"); // Aug 20 UTC, Aug 21 WIB
        Assert.DoesNotContain(results.Items, c => c.SerialNumber == "CYL-743723"); // Aug 21 UTC, Aug 22 WIB
        Assert.Equal("CYL-256590", Assert.Single((await List(client, period + "&status=Delivered&search=256590")).Items).SerialNumber);
    }

    [Fact]
    public async Task Login_protects_inventory_and_logout_clears_session()
    {
        using var factory = new ApiFactory();
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost"), AllowAutoRedirect = false });
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/cylinders")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsJsonAsync("/api/auth/login", new { username = "tester", password = "wrong" })).StatusCode);
        await ApiFactory.SignIn(client);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/auth/session")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/cylinders")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsJsonAsync("/api/auth/logout", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/cylinders")).StatusCode);
    }

    private static async Task<CylinderPage> List(HttpClient client, string query) =>
        (await client.GetFromJsonAsync<CylinderPage>("/api/cylinders" + query))!;

    private sealed record CylinderPage(Cylinder[] Items, int Page, int PageSize, int TotalCount);

    private sealed class ApiFactory : WebApplicationFactory<Program>
    {
        private readonly SqliteConnection keeper = new($"Data Source={Guid.NewGuid():N};Mode=Memory;Cache=Shared;Pooling=False");

        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            keeper.Open();
            builder.ConfigureAppConfiguration((_, config) => config.AddInMemoryCollection(
                new Dictionary<string, string?>
                {
                    ["ConnectionStrings:Cylinders"] = keeper.ConnectionString,
                    ["Auth:Username"] = "tester",
                    ["Auth:Password"] = "test-only-password"
                }));
        }

        internal async Task<HttpClient> CreateSignedInClient()
        {
            var client = CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });
            await SignIn(client);
            return client;
        }

        internal static async Task SignIn(HttpClient client) =>
            (await client.PostAsJsonAsync("/api/auth/login", new { username = "tester", password = "test-only-password" })).EnsureSuccessStatusCode();

        protected override void Dispose(bool disposing)
        {
            base.Dispose(disposing);
            if (disposing) keeper.Dispose();
        }
    }
}
