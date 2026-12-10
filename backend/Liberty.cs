using System.Text.Json;
using SafeRoute.Core;

namespace SafeRoute.Api;

public static class Liberty
{
    private sealed record HospitalPoint(string Label, string Node);
    private sealed record Edge(string From, string To, double LengthKm, double SpeedKph, double[][]? Shape);
    private sealed record Extract(Site[] Sites, Edge[] Roads, HospitalPoint[] Hospitals, string[] UnitNodes);
    private static readonly Lazy<Extract> Data = new(() =>
        JsonSerializer.Deserialize<Extract>(File.ReadAllText(Traffic.Artifact("liberty-market.json")),
            new JsonSerializerOptions(JsonSerializerDefaults.Web))!);
    private static readonly Lazy<Dictionary<string, double[][]>> Shapes = new(() => Data.Value.Roads
        .Where(e => e.Shape != null).ToDictionary(e => e.From + "/" + e.To, e => e.Shape!));
    public static Dictionary<string, double[][]> Geometry => Shapes.Value;
    public static bool Enabled(Database db) => db.Query("SELECT val FROM settings WHERE id='area'").FirstOrDefault()?.Text("val") == "liberty";

    public static void Seed(Database db)
    {
        var data = Data.Value;
        var nodes = data.Sites.ToDictionary(s => s.Id, s => new RoadNode(s.Id, s.Latitude, s.Longitude));
        db.Many("INSERT INTO sites(id,label,latitude,longitude) VALUES(?,?,?,?)",
            data.Sites.Select(s => new object?[] { s.Id, s.Label, s.Latitude, s.Longitude }));
        db.Many("INSERT INTO roads(origin,destination,km,kph,blocked) VALUES(?,?,?,?,0)",
            data.Roads.Select(e => new object?[] { e.From, e.To,
                Math.Max(e.LengthKm, RoadGraph.DistanceKm(nodes[e.From], nodes[e.To]) + 1e-9), e.SpeedKph }));
        string now = Database.Now();
        db.Many("INSERT INTO units(id,label,node,available,seen) VALUES(?,?,?,1,?)", data.UnitNodes.Select((node, i) =>
            new object?[] { $"AMB-{i + 1:D2}", $"Liberty response {i + 1}", node, now }));
        db.Many("INSERT INTO hospitals(id,label,node,beds,er,updated) VALUES(?,?,?,4,1,?)", data.Hospitals.Select((h, i) =>
            new object?[] { $"H-{i + 1:D2}", h.Label, h.Node, now }));
        db.Execute("INSERT INTO settings(id,val) VALUES('area','liberty'),('model','static'),('graph_revision','1')");
        db.Audit("system", "Setup", "workspace", "Loaded Liberty Market streets and simulated dispatch resources.");
    }
}
