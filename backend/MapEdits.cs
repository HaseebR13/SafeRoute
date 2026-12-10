using System.Text.RegularExpressions;
using SafeRoute.Core;

namespace SafeRoute.Api;

public sealed record MapPatch(Site[]? Sites, Street[]? Roads);

public static class MapEdits
{
    // Incremental import keeps every node referenced by an incident or resource.
    public static object Apply(Database db, Traffic traffic, Actor actor, MapPatch patch)
    {
        var sites = patch.Sites ?? [];
        var roads = patch.Roads ?? [];
        if (sites.Length + roads.Length is 0 or > 200)
            throw new ArgumentException("Import 1 to 200 locations and roads at a time.");
        if (sites.Any(s => s == null || s.Id == null || !Regex.IsMatch(s.Id, @"\A[a-z][a-z0-9-]{1,39}\z")
            || string.IsNullOrWhiteSpace(s.Label) || s.Label.Length > 100))
            throw new ArgumentException("Each location needs a unique lowercase ID and a name of up to 100 characters.");
        if (roads.Any(r => r == null || string.IsNullOrEmpty(r.From) || string.IsNullOrEmpty(r.To) || r.From == r.To))
            throw new ArgumentException("Each road needs two different endpoints.");
        if (sites.Select(s => s.Id).Distinct().Count() != sites.Length ||
            roads.Select(r => (r.From, r.To)).Distinct().Count() != roads.Length)
            throw new ArgumentException("The import contains duplicate locations or directed roads.");

        var current = City.Map(db);
        var locations = current.Sites.ToDictionary(s => s.Id);
        var edges = current.Roads.ToDictionary(r => (r.From, r.To));
        foreach (var site in sites) locations[site.Id] = site;
        foreach (var road in roads) edges[(road.From, road.To)] = road;
        if (locations.Count > 10000) throw new ArgumentException("The service graph supports up to 10,000 locations.");
        // Reuse the routing engine's validation, including existing roads connected to moved locations.
        _ = new RoadGraph(locations.Values.Select(s => new RoadNode(s.Id, s.Latitude, s.Longitude)),
            edges.Values.Select(r => new RoadEdge(r.From, r.To, r.LengthKm, r.SpeedKph, r.Blocked)));

        var oldSites = current.Sites.Select(s => s.Id).ToHashSet();
        var oldRoads = current.Roads.Select(r => (r.From, r.To)).ToHashSet();
        foreach (var site in sites)
        {
            if (oldSites.Contains(site.Id))
                db.Execute("UPDATE sites SET label=?,latitude=?,longitude=? WHERE id=?", site.Label, site.Latitude, site.Longitude, site.Id);
            else
                db.Execute("INSERT INTO sites(id,label,latitude,longitude) VALUES(?,?,?,?)", site.Id, site.Label, site.Latitude, site.Longitude);
        }
        foreach (var road in roads)
        {
            if (oldRoads.Contains((road.From, road.To)))
                db.Execute("UPDATE roads SET km=?,kph=?,blocked=? WHERE origin=? AND destination=?", road.LengthKm, road.SpeedKph, road.Blocked ? 1 : 0, road.From, road.To);
            else
                db.Execute("INSERT INTO roads(origin,destination,km,kph,blocked) VALUES(?,?,?,?,?)", road.From, road.To, road.LengthKm, road.SpeedKph, road.Blocked ? 1 : 0);
        }
        db.Execute("UPDATE settings SET val=? WHERE id='graph_revision'", Guid.NewGuid().ToString("N"));
        Dispatch.Recalculate(db, traffic.Current(db));
        db.Audit(actor.Name, "Map updated", "service area", $"Imported {sites.Length} locations and {roads.Length} directed roads.");
        return new { sites = sites.Length, roads = roads.Length };
    }
}
