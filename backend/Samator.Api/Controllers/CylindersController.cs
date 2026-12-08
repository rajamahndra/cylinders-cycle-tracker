using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Samator.Api.Data;

namespace Samator.Api.Controllers;

[ApiController]
[Authorize]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
[Route("api/cylinders")]
public sealed class CylindersController(CylinderDb db) : ControllerBase
{
    private static readonly Regex SerialFormat = new(@"\ACYL-[0-9]{6}\z");
    private static readonly string[] GasTypes = ["Oxygen", "Nitrogen", "Argon", "Carbon Dioxide", "Acetylene", "Hydrogen"];
    private static readonly string[] StatusNames = Enum.GetNames<CylinderStatus>();
    private static readonly TimeZoneInfo InventoryTimeZone = TimeZoneInfo.FindSystemTimeZoneById("Asia/Jakarta");
    private static readonly Dictionary<CylinderStatus, CylinderStatus[]> Transitions = new()
    {
        [CylinderStatus.Empty] = [CylinderStatus.Filled, CylinderStatus.InMaintenance, CylinderStatus.Retired],
        [CylinderStatus.Filled] = [CylinderStatus.Delivered, CylinderStatus.InMaintenance, CylinderStatus.Retired],
        [CylinderStatus.Delivered] = [CylinderStatus.Empty],
        [CylinderStatus.InMaintenance] = [CylinderStatus.Empty, CylinderStatus.Retired],
        [CylinderStatus.Retired] = []
    };

    [HttpGet]
    public async Task<IActionResult> List(
        string? search, string? status, DateOnly? updatedFrom, DateOnly? updatedTo,
        int page = 1, int pageSize = 10, CancellationToken ct = default)
    {
        if (page < 1) ModelState.AddModelError("page", "Page must be at least 1.");
        if (pageSize is < 1 or > 50) ModelState.AddModelError("pageSize", "Page size must be between 1 and 50.");
        if (!string.IsNullOrEmpty(status) && !StatusNames.Contains(status))
            ModelState.AddModelError("status", "Select a valid cylinder status.");
        if (updatedFrom > updatedTo)
            ModelState.AddModelError("updatedTo", "End date must not precede start date.");
        if (!ModelState.IsValid) return ValidationProblem(ModelState);

        var query = db.Cylinders.AsNoTracking();
        if (!string.IsNullOrEmpty(status))
        {
            var filter = Enum.Parse<CylinderStatus>(status);
            query = query.Where(c => c.Status == filter);
        }
        var term = search?.Trim().ToUpperInvariant();
        if (!string.IsNullOrEmpty(term))
            query = query.Where(c => c.SerialNumber.Contains(term) ||
                (c.CustomerSearchKey != null && c.CustomerSearchKey.Contains(term)));

        if (updatedFrom is { } from)
        {
            var startUtc = TimeZoneInfo.ConvertTimeToUtc(from.ToDateTime(TimeOnly.MinValue), InventoryTimeZone);
            query = query.Where(c => c.LastUpdated >= startUtc);
        }
        if (updatedTo is { } to && to < DateOnly.MaxValue)
        {
            var endUtc = TimeZoneInfo.ConvertTimeToUtc(to.AddDays(1).ToDateTime(TimeOnly.MinValue), InventoryTimeZone);
            query = query.Where(c => c.LastUpdated < endUtc);
        }

        var totalCount = await query.CountAsync(ct);
        var offset = ((long)page - 1) * pageSize;
        var items = offset >= totalCount ? [] : await query.OrderByDescending(c => c.LastUpdated)
            .ThenBy(c => c.Id).Skip((int)offset).Take(pageSize).ToListAsync(ct);
        return Ok(new { items, page, pageSize, totalCount });
    }

    [HttpGet("summary")]
    public async Task<IActionResult> Summary(CancellationToken ct)
    {
        var counts = await db.Cylinders.GroupBy(c => c.Status)
            .Select(group => new { Status = group.Key, Count = group.Count() }).ToListAsync(ct);
        return Ok(new { totalCount = counts.Sum(row => row.Count), byStatus = counts.ToDictionary(row => row.Status.ToString(), row => row.Count) });
    }

    [HttpGet("{id:int}")]
    public async Task<IActionResult> Get(int id, CancellationToken ct)
    {
        var cylinder = await db.Cylinders.AsNoTracking().SingleOrDefaultAsync(c => c.Id == id, ct);
        return cylinder is null ? MissingCylinder() : Ok(cylinder);
    }

    [HttpPost]
    public async Task<IActionResult> Create(CylinderRequest request, CancellationToken ct)
    {
        var serial = ValidateMetadata(request);
        if (!ModelState.IsValid) return ValidationProblem(ModelState);

        var cylinder = new Cylinder
        {
            SerialNumber = serial,
            GasType = request.GasType!,
            Status = CylinderStatus.Empty,
            LastUpdated = DateTime.UtcNow
        };
        db.Cylinders.Add(cylinder);
        return await SaveAsync(ct) ?? CreatedAtAction(nameof(Get), new { id = cylinder.Id }, cylinder);
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> Update(int id, CylinderRequest request, CancellationToken ct)
    {
        var cylinder = await db.Cylinders.FindAsync([id], ct);
        if (cylinder is null) return MissingCylinder();

        var serial = ValidateMetadata(request);
        if (!ModelState.IsValid) return ValidationProblem(ModelState);
        cylinder.SerialNumber = serial;
        cylinder.GasType = request.GasType!;
        cylinder.LastUpdated = DateTime.UtcNow;
        return await SaveAsync(ct) ?? Ok(cylinder);
    }

    [HttpPost("{id:int}/status")]
    public async Task<IActionResult> ChangeStatus(int id, StatusRequest request, CancellationToken ct)
    {
        var cylinder = await db.Cylinders.FindAsync([id], ct);
        if (cylinder is null) return MissingCylinder();

        if (!StatusNames.Contains(request.Status))
        {
            ModelState.AddModelError("status", "Select a valid cylinder status.");
            return ValidationProblem(ModelState);
        }
        var next = Enum.Parse<CylinderStatus>(request.Status!);
        if (!Transitions[cylinder.Status].Contains(next))
            ModelState.AddModelError("status", $"Cannot change status from {cylinder.Status} to {next}.");

        var customer = next == CylinderStatus.Delivered ? request.CustomerName?.Trim() : null;
        if (next == CylinderStatus.Delivered && (string.IsNullOrEmpty(customer) || customer.Length > 120))
            ModelState.AddModelError("customerName", "Customer name is required for Delivered and must be at most 120 characters.");
        if (!ModelState.IsValid) return ValidationProblem(ModelState);

        cylinder.Status = next;
        cylinder.CustomerName = customer;
        cylinder.CustomerSearchKey = customer?.ToUpperInvariant();
        cylinder.LastUpdated = DateTime.UtcNow;
        return await SaveAsync(ct) ?? Ok(cylinder);
    }

    private string ValidateMetadata(CylinderRequest request)
    {
        var serial = request.SerialNumber?.Trim().ToUpperInvariant() ?? "";
        if (!SerialFormat.IsMatch(serial))
            ModelState.AddModelError("serialNumber", "Serial number must use the format CYL- followed by six digits.");
        if (!GasTypes.Contains(request.GasType))
            ModelState.AddModelError("gasType", "Select a valid gas type.");
        return serial;
    }

    private ObjectResult MissingCylinder() => Problem(statusCode: 404, title: "Cylinder not found.");

    private async Task<IActionResult?> SaveAsync(CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
            return null;
        }
        catch (DbUpdateConcurrencyException)
        {
            return Problem(statusCode: 409, title: "Cylinder changed in another request. Reload and try again.");
        }
        catch (DbUpdateException ex) when (ex.InnerException is SqliteException { SqliteExtendedErrorCode: 2067 })
        {
            return Problem(statusCode: 409, title: "Serial number already exists.");
        }
    }
}
