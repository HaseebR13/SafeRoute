using SafeRoute.Core;

namespace SafeRoute.Api;

public static class DispatchReplay
{
    private sealed record Vehicle(string Id, string Node, double Ready);
    private sealed record Call(int Number, string Site, double Reported);
    private sealed record Outcome(int Number, string Site, double Reported, string? Unit, string? Hospital,
        double? Dispatched, double? Response, int? RemainingCoverage);
    private sealed record Candidate(Vehicle Unit, double Eta, double Distance);

    public static CoverageCount Preview(NetworkView world, Unit[] units, string selected)
    {
        var coverage = new FleetCoverage(world.Graph);
        var idle = units.Where(u => u.Available).ToArray();
        var before = coverage.CoveredSites(idle.Select(u => u.Node));
        var after = coverage.CoveredSites(idle.Where(u => u.Id != selected).Select(u => u.Node));
        return new(before.Length, after.Length, coverage.Samples.Length, FleetCoverage.Threshold, before.Except(after).ToArray());
    }

    public static object Compare(NetworkView world, Unit[] units, Facility[] hospitals, string scenario)
    {
        if (scenario is not ("quiet" or "burst")) throw new ArgumentException("Choose quiet or burst.");
        var graph = world.Graph;
        var coverage = new FleetCoverage(graph);
        var samples = coverage.Samples;
        // Alternate between ends of the same ordered sample list in both scenarios.
        var calls = Enumerable.Range(0, 10).Select(i => new Call(i + 1,
            samples[i % 2 == 0 ? i / 2 % samples.Length : samples.Length - 1 - i / 2 % samples.Length].Id,
            i * (scenario == "quiet" ? 15 : 1))).ToArray();

        object Run(string policy)
        {
            var fleet = units.Where(u => u.Available).ToDictionary(u => u.Id, u => new Vehicle(u.Id, u.Node, 0));
            var beds = hospitals.ToDictionary(h => h.Id, h => h.Beds);
            var outcomes = new List<Outcome>();
            double clock = 0;
            foreach (var call in calls)
            {
                clock = Math.Max(clock, call.Reported);
                var hospital = hospitals.Where(h => h.Er && beds[h.Id] > 0 && double.IsFinite(coverage.Minutes(call.Site, h.Node)))
                    .OrderBy(h => coverage.Minutes(call.Site, h.Node)).ThenBy(h => h.Id, StringComparer.Ordinal).FirstOrDefault();
                var reachable = fleet.Values.Where(u => double.IsFinite(coverage.Minutes(u.Node, call.Site))).ToArray();
                if (hospital == null || reachable.Length == 0)
                {
                    outcomes.Add(new(call.Number, call.Site, call.Reported, null, null, null, null, null));
                    continue;
                }
                clock = Math.Max(clock, reachable.Min(u => u.Ready));
                var idle = fleet.Values.Where(u => u.Ready <= clock).ToArray();
                var options = reachable.Where(u => u.Ready <= clock).Select(u => new Candidate(u, coverage.Minutes(u.Node, call.Site),
                    RoadGraph.DistanceKm(graph.Nodes[u.Node], graph.Nodes[call.Site]))).OrderBy(c => c.Eta)
                    .ThenBy(c => c.Unit.Id, StringComparer.Ordinal).ToArray();
                int After(Candidate c) => coverage.Count(idle.Where(u => u.Id != c.Unit.Id).Select(u => u.Node));
                var chosen = policy switch
                {
                    "Nearest by distance" => options.OrderBy(c => c.Distance).First(),
                    "Fastest with coverage" => options.Where(c => c.Eta <= options[0].Eta + 1)
                        .OrderByDescending(After).First(),
                    _ => options[0]
                };
                outcomes.Add(new(call.Number, call.Site, call.Reported, chosen.Unit.Id, hospital.Id, clock,
                    clock - call.Reported + chosen.Eta, After(chosen)));
                beds[hospital.Id]--;
                // Three minutes on scene and three at handoff, then available at the hospital.
                fleet[chosen.Unit.Id] = new(chosen.Unit.Id, hospital.Node,
                    clock + chosen.Eta + coverage.Minutes(call.Site, hospital.Node) + 6);
            }
            var times = outcomes.Where(o => o.Response.HasValue).Select(o => o.Response!.Value).Order().ToArray();
            return new { policy, served = times.Length, unserved = calls.Length - times.Length,
                waited = outcomes.Count(o => o.Dispatched > o.Reported),
                median = times.Length == 0 ? (double?)null : (times[(times.Length - 1) / 2] + times[times.Length / 2]) / 2,
                p90 = times.Length == 0 ? (double?)null : times[(int)Math.Ceiling(.9 * times.Length) - 1],
                outcomes };
        }
        return new { scenario, world.WeightSource, world.WeightTime, world.Revision, samples = samples.Length,
            threshold = FleetCoverage.Threshold, results = new[] { Run("Nearest by distance"), Run("Fastest by road"), Run("Fastest with coverage") } };
    }
}
