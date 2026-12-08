using System.Text.Json.Serialization;

namespace Samator.Api;

[JsonConverter(typeof(JsonStringEnumConverter<CylinderStatus>))]
public enum CylinderStatus { Empty, Filled, Delivered, InMaintenance, Retired }

public sealed class Cylinder
{
    public int Id { get; set; }
    public required string SerialNumber { get; set; }
    public required string GasType { get; set; }
    public CylinderStatus Status { get; set; }
    public string? CustomerName { get; set; }
    public DateTime LastUpdated { get; set; }

    [JsonIgnore]
    public string? CustomerSearchKey { get; set; }
}

public sealed record CylinderRequest(string? SerialNumber, string? GasType);
public sealed record StatusRequest(string? Status, string? CustomerName);
