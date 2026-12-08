using System.Text.Json;
using Microsoft.EntityFrameworkCore;

namespace Samator.Api.Data;

public sealed class CylinderDb(DbContextOptions<CylinderDb> options) : DbContext(options)
{
    public DbSet<Cylinder> Cylinders => Set<Cylinder>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        var cylinder = modelBuilder.Entity<Cylinder>();
        cylinder.Property(c => c.SerialNumber).HasMaxLength(10).UseCollation("NOCASE");
        cylinder.HasIndex(c => c.SerialNumber).IsUnique();
        cylinder.HasIndex(c => new { c.LastUpdated, c.Id }).IsDescending(true, false);
        cylinder.Property(c => c.Status).HasConversion<string>();
        cylinder.Property(c => c.CustomerName).HasMaxLength(120);
        cylinder.Property(c => c.LastUpdated)
            .HasConversion(t => t, t => DateTime.SpecifyKind(t, DateTimeKind.Utc))
            .IsConcurrencyToken();
    }

    public async Task InitializeAsync()
    {
        // ponytail: initial schema only; switch to EF migrations before changing the deployed schema.
        await Database.EnsureCreatedAsync();
        if (await Cylinders.AnyAsync()) return;

        await using var file = File.OpenRead(Path.Combine(AppContext.BaseDirectory, "Data", "cylinders.json"));
        var seed = await JsonSerializer.DeserializeAsync<Cylinder[]>(file, new JsonSerializerOptions(JsonSerializerDefaults.Web))
            ?? throw new InvalidDataException("Cylinder seed data must be a JSON array.");
        for (var i = 0; i < seed.Length; i++)
        {
            seed[i].Id = i + 1;
            seed[i].SerialNumber = seed[i].SerialNumber.ToUpperInvariant();
            seed[i].CustomerSearchKey = seed[i].CustomerName?.ToUpperInvariant();
        }

        Cylinders.AddRange(seed);
        await SaveChangesAsync();
    }
}
