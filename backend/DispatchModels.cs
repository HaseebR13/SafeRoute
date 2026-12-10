using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using SafeRoute.Core;

namespace SafeRoute.Api;

public sealed record RegisterInput(string? Node, string? Kind, int Severity, string? ActionKey);
public sealed record ConfirmInput(string? Token, string? ActionKey, string? UnitId, string? HospitalId, string? Reason, int Revision);
public sealed record ChangeState(string? State, int Revision);
public sealed record DecisionInput(string Decision, int Revision);
public sealed record CapacityInput(int Beds, bool Er, string? Updated);
public sealed record PositionInput(string Node);
public sealed record ResourceInput(string Label, string Node, int Beds = 0, bool Er = true);
public sealed record RoadChange(string From, string To, bool Blocked);
public sealed record ModelInput(string Model);
public sealed record AvailabilityInput(bool Available);
public sealed record Journey(RouteResult ToPatient, RouteResult ToHospital);
public sealed record Selection(string Status, string Message, string? UnitId, string? HospitalId, int? AvailableBeds,
    Journey? Dijkstra, Journey? Astar, string WeightSource, string AsOf, string? Token, CoverageCount? Coverage = null);
public sealed record CaseFile(string Id, string Node, string Kind, int Severity, string State, string? UnitId, string? HospitalId,
    string Decision, string Created, string Updated, string? Assigned, string? AtScene, int Revision, Selection? Route)
{
    public bool Active => State is not ("Registered" or "Closed" or "Cancelled");
    public static CaseFile From(Row row) => new(row.Text("id"), row.Text("node"), row.Text("kind"), row.Int("severity"),
        row.Text("state"), row.Optional("unit_id"), row.Optional("hospital_id"), row.Text("decision"), row.Text("created"),
        row.Text("updated"), row.Optional("assigned"), row.Optional("at_scene"), row.Int("rev"),
        row.Optional("route_data") is string data ? JsonSerializer.Deserialize<Selection>(data) : null);
}

public static class Plans
{
    public static Selection Choose(Database db, NetworkView world, CaseFile incident, string? preferUnit = null, string? preferHospital = null)
    {
        bool first = incident.State == "Registered";
        var units = City.Units(db).Where(u => first ? u.Available : u.Id == incident.UnitId || (incident.State == "Assigned" && preferUnit == u.Id && u.Available));
        var hospitals = City.Hospitals(db);
        var refused = db.Query("SELECT hospital_id FROM declined WHERE incident_id=?", incident.Id).Select(r => r.Text("hospital_id")).ToHashSet();
        var options = hospitals.Where(h => h.Er && (h.Beds > 0 || (h.Id == incident.HospitalId && incident.Decision != "Reselect")) && !refused.Contains(h.Id));
        if (preferUnit != null) units = units.Where(u => u.Id == preferUnit);
        if (preferHospital != null) options = options.Where(h => h.Id == preferHospital);
        bool secondLeg = incident.State is "Transporting" or "HospitalArrived";
        var queue = new MinHeap<(Unit Unit, RouteResult Route)>();
        foreach (var unit in units.OrderBy(u => u.Id, StringComparer.Ordinal))
        {
            var route = Router.Find(world.Graph, unit.Node, secondLeg ? unit.Node : incident.Node);
            if (route.Reachable) queue.Push((unit, route), route.Minutes!.Value);
        }
        Selection Unavailable(string state, string message) => new(state, message, null, null, null, null, null, world.WeightSource, world.WeightTime, null);
        if (queue.Count == 0) return Unavailable("no_ambulance", "No available unit can reach the incident.");
        var (chosen, toPatient) = queue.Pop();
        string origin = secondLeg ? chosen.Node : incident.Node;
        var ordered = options.Select(h => (Hospital: h, Route: Router.Find(world.Graph, origin, h.Node)))
            .Where(x => x.Route.Reachable).OrderBy(x => x.Route.Minutes).ThenBy(x => x.Hospital.Id, StringComparer.Ordinal).ToList();
        if (ordered.Count == 0) return Unavailable("no_hospital", "No reachable facility has an open ER and a free bed.");
        var (hospital, toHospital) = ordered[0];
        var astar = new Journey(Router.Find(world.Graph, chosen.Node, secondLeg ? chosen.Node : incident.Node, "astar"),
            Router.Find(world.Graph, origin, hospital.Node, "astar"));
        // Bind confirmation to the actual path and costs. Runtime measurements vary on every call.
        var fingerprint = JsonSerializer.Serialize(new
        {
            incident.Id,
            incident.Revision,
            Unit = chosen.Id,
            Hospital = hospital.Id,
            From = toPatient.Path,
            To = toHospital.Path,
            First = toPatient.Minutes,
            Second = toHospital.Minutes,
            world.Model
        });
        var token = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(fingerprint)));
        string message = preferUnit != null || preferHospital != null ? "Dispatcher selection checked for availability and a reachable route." : "Available unit and eligible hospital ranked by travel time.";
        return new("ready_for_confirmation", message, chosen.Id, hospital.Id, hospital.Beds,
            new(toPatient, toHospital), astar, world.WeightSource, world.WeightTime, token);
    }

    // A confirmed journey uses the assigned unit and reserved bed even if there are no more free beds.
    public static Selection Refresh(Database db, NetworkView world, CaseFile incident)
    {
        var unit = City.Units(db).Single(u => u.Id == incident.UnitId);
        var hospital = City.Hospitals(db).Single(h => h.Id == incident.HospitalId);
        bool transporting = incident.State is "Transporting" or "HospitalArrived";
        Journey Pair(string algorithm) => new(Router.Find(world.Graph, unit.Node, transporting ? unit.Node : incident.Node, algorithm),
            Router.Find(world.Graph, transporting ? unit.Node : incident.Node, hospital.Node, algorithm));
        var primary = Pair("dijkstra");
        bool open = primary.ToPatient.Reachable && primary.ToHospital.Reachable;
        return new(open ? "assigned" : "route_blocked", open ? "Current route to the confirmed destination." : "A leg is unreachable. Review road closures or choose another destination.",
            unit.Id, hospital.Id, incident.Route?.AvailableBeds, primary, Pair("astar"), world.WeightSource, world.WeightTime, null);
    }
}
