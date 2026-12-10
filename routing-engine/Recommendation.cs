namespace SafeRoute.Core;

public sealed record Ambulance(string Id, string NodeId, bool Available);
public sealed record Hospital(string Id, string Name, string NodeId, int AvailableBeds, bool ErOpen);
public sealed record Recommendation(string Status, string? AmbulanceId, string? HospitalId,
    RouteResult? ToPatient, RouteResult? ToHospital, string Explanation);

public static class DispatchPlanner
{
    // A read-only recommendation. Assignment and bed reservation belong to a later transaction.
    public static Recommendation Recommend(RoadGraph graph, string incidentNode,
        IEnumerable<Ambulance> ambulances, IEnumerable<Hospital> hospitals, string algorithm = "dijkstra")
    {
        if (!graph.Nodes.ContainsKey(incidentNode)) throw new ArgumentException("Unknown incident node.");
        if (algorithm is not ("dijkstra" or "astar")) throw new ArgumentException("Unknown algorithm.");
        var ambulance = ambulances.Where(a => a.Available)
            .Select(a => (Unit: a, Route: Router.Find(graph, a.NodeId, incidentNode, algorithm)))
            .Where(x => x.Route.Reachable).OrderBy(x => x.Route.Minutes).ThenBy(x => x.Unit.Id, StringComparer.Ordinal).FirstOrDefault();
        if (ambulance.Unit is null) return new("no_ambulance", null, null, null, null, "No available ambulance can reach this incident.");
        var hospital = hospitals.Where(h => h.AvailableBeds > 0 && h.ErOpen)
            .Select(h => (Site: h, Route: Router.Find(graph, incidentNode, h.NodeId, algorithm)))
            .Where(x => x.Route.Reachable).OrderBy(x => x.Route.Minutes).ThenBy(x => x.Site.Id, StringComparer.Ordinal).FirstOrDefault();
        if (hospital.Site is null) return new("no_hospital", ambulance.Unit.Id, null, ambulance.Route, null,
            "No reachable hospital has both an open ER and an available bed.");
        return new("ready_for_confirmation", ambulance.Unit.Id, hospital.Site.Id, ambulance.Route, hospital.Route,
            "Lowest travel-time available ambulance and lowest travel-time eligible hospital. Demo data; no assignment has been made.");
    }
}
