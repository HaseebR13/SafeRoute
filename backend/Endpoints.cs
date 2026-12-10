using System.Security.Claims;
using System.Text;
using SafeRoute.Core;

namespace SafeRoute.Api;

public static class Endpoints
{
    public static void MapSafeRoute(this WebApplication app)
    {
        var db = app.Services.GetRequiredService<Database>();
        var access = app.Services.GetRequiredService<AccountStore>();
        var traffic = app.Services.GetRequiredService<Traffic>();
        var dispatch = app.Services.GetRequiredService<Dispatch>();
        var assistant = app.Services.GetRequiredService<DispatchAssistant>();
        var signed = app.MapGroup("/api").RequireAuthorization();
        var control = app.MapGroup("/api").RequireAuthorization(p => p.RequireRole("Admin", "Dispatcher"));
        var admin = app.MapGroup("/api/admin").RequireAuthorization(p => p.RequireRole("Admin"));
        Actor Who(ClaimsPrincipal user) => Actor.From(user);
        signed.MapGet("/board", (ClaimsPrincipal user) => db.Read(d => dispatch.Board(d, Who(user))));
        signed.MapGet("/map", () => db.Read(d => traffic.Current(d).Map));
        signed.MapPost("/incidents/{id}/state", (string id, ChangeState input, ClaimsPrincipal user) => db.Write(d => dispatch.Transition(d, Who(user), id, input)));
        signed.MapPost("/incidents/{id}/decision", (string id, DecisionInput input, ClaimsPrincipal user) => db.Write(d => dispatch.HospitalDecision(d, Who(user), id, input)));
        signed.MapPost("/hospitals/{id}/capacity", (string id, CapacityInput input, ClaimsPrincipal user) => db.Write(d => dispatch.Capacity(d, Who(user), id, input)));
        signed.MapPost("/driver/position", (PositionInput input, ClaimsPrincipal user) => db.Write(d => dispatch.Position(d, Who(user), input)));
        signed.MapPost("/roads", (RoadChange input, ClaimsPrincipal user) => db.Write(d => dispatch.Block(d, Who(user), input)));
        control.MapPost("/incidents", (RegisterInput input, ClaimsPrincipal user) => db.Write(d => Dispatch.Register(d, Who(user), input)));
        control.MapGet("/incidents/{id}/dispatches", (string id) => db.Read(d => d.Query("SELECT * FROM dispatch_records WHERE incident_id=? ORDER BY revision DESC", id)
            .Select(r => new { confirmed = r.Text("confirmed"), actor = r.Text("actor"), reason = r.Text("reason"), plan = System.Text.Json.JsonSerializer.Deserialize<Selection>(r.Text("selection_data")) }).ToArray()));
        control.MapGet("/incidents/{id}/plan", (string id, string? unitId, string? hospitalId) => db.Read(d =>
        {
            var plan = dispatch.Preview(d, id, unitId, hospitalId);
            return plan.UnitId != null && Dispatch.Case(d, id).State == "Registered"
                ? plan with { Coverage = DispatchReplay.Preview(traffic.Current(d), City.Units(d), plan.UnitId) } : plan;
        }));
        control.MapGet("/analytics/dispatch-replay", (string scenario) =>
        {
            var snapshot = db.Read(d => (World: traffic.Current(d), Units: City.Units(d), Hospitals: City.Hospitals(d)));
            return DispatchReplay.Compare(snapshot.World, snapshot.Units, snapshot.Hospitals, scenario);
        });
        control.MapPost("/incidents/{id}/confirm", (string id, ConfirmInput input, ClaimsPrincipal user) => db.Write(d => dispatch.Confirm(d, Who(user), id, input)));
        control.MapGet("/demo", () => db.Read(d =>
        {
            var world = traffic.Current(d); return new
            {
                source = "simulated",
                nodes = world.Graph.Nodes.Values,
                edges = world.Map.Roads,
                ambulances = City.Units(d).Select(u => new Ambulance(u.Id, u.Node, u.Available)),
                hospitals = City.Hospitals(d).Select(h => new Hospital(h.Id, h.Label, h.Node, h.Beds, h.Er))
            };
        }));
        control.MapGet("/routes", (string from, string to, string? algorithm) => db.Read(d => Router.Find(traffic.Current(d).Graph, from, to, algorithm ?? "dijkstra")));
        control.MapGet("/recommendations", (string incidentNode, string? algorithm) => db.Read(d => DispatchPlanner.Recommend(traffic.Current(d).Graph, incidentNode,
            City.Units(d).Select(u => new Ambulance(u.Id, u.Node, u.Available)), City.Hospitals(d).Select(h => new Hospital(h.Id, h.Label, h.Node, h.Beds, h.Er)), algorithm ?? "dijkstra")));
        control.MapGet("/chat", (ClaimsPrincipal user) => db.Read(d => assistant.History(d, Who(user))));
        control.MapPost("/chat", (ChatInput input, ClaimsPrincipal user) => db.Write(d => assistant.Ask(d, Who(user), input.Text)));
        control.MapPost("/chat/{id}/confirm", (string id, ClaimsPrincipal user) => db.Write(d => assistant.Decide(d, Who(user), id, confirm: true)));
        control.MapPost("/chat/{id}/cancel", (string id, ClaimsPrincipal user) => db.Write(d => assistant.Decide(d, Who(user), id, confirm: false)));
        control.MapGet("/analytics", () => new { evaluation = traffic.Evaluation, network = traffic.NetworkLab, series = traffic.Series() });
        control.MapGet("/analytics/interval", (string series, int first, int last) => traffic.Range(series, first, last));
        control.MapGet("/analytics/benchmark", (int size) => AnalysisLab.Benchmark(size));
        control.MapGet("/reports/incidents.csv", () => Results.File(Encoding.UTF8.GetBytes(db.Read(AnalysisLab.History)), "text/csv", "saferoute-incidents.csv"));
        control.MapGet("/audit", () => db.Read(d => Dispatch.Events(d, 200)));
        admin.MapPost("/graph", (MapPatch input, ClaimsPrincipal user) => db.Write(d => MapEdits.Apply(d, traffic, Who(user), input)));
        admin.MapGet("/users", () => access.List());
        admin.MapPost("/users", (NewAccount input, ClaimsPrincipal user) => access.Create(input, Who(user)));
        admin.MapPost("/users/{name}", (string name, EditAccount input, ClaimsPrincipal user) => access.Edit(name, input, Who(user)));
        admin.MapPost("/model", (ModelInput input, ClaimsPrincipal user) => db.Write(d =>
        {
            if (input.Model is not ("forest" or "baseline" or "static")) throw new ArgumentException("Choose a supported model.");
            d.Execute("UPDATE settings SET val=? WHERE id='model'", input.Model);
            var world = traffic.Current(d); Dispatch.Recalculate(d, world);
            d.Audit(Who(user).Name, "Model changed", "traffic", input.Model); return new { model = input.Model, source = world.WeightSource };
        }));
        admin.MapPost("/resources/{kind}", (string kind, ResourceInput input, ClaimsPrincipal user) => db.Write(d =>
        {
            City.RequireNode(d, input.Node);
            var label = input.Label?.Trim();
            if (label == null || label.Length is < 2 or > 80) throw new ArgumentException("Enter a name of 2 to 80 characters.");
            string id, now = Database.Now();
            if (kind == "units")
            {
                id = $"AMB-{City.Units(d).Length + 1:D2}";
                d.Execute("INSERT INTO units(id,label,node,available,seen) VALUES(?,?,?,1,?)", id, label, input.Node, now);
            }
            else if (kind == "hospitals")
            {
                if (input.Beds is < 0 or > 1000) throw new ArgumentException("Enter a valid bed count.");
                id = $"H-{City.Hospitals(d).Length + 1:D2}";
                d.Execute("INSERT INTO hospitals(id,label,node,beds,er,updated) VALUES(?,?,?,?,?,?)", id, label, input.Node, input.Beds, input.Er ? 1 : 0, now);
            }
            else throw DomainError.Missing("Unknown resource type.");
            d.Audit(Who(user).Name, "Resource added", id, label); return new { id };
        }));
        admin.MapPost("/units/{id}/availability", (string id, AvailabilityInput input, ClaimsPrincipal user) => db.Write(d =>
        {
            if (d.Query("SELECT id FROM units WHERE id=?", id).Count == 0) throw DomainError.Missing("Unit not found.");
            if (d.Query("SELECT id FROM incidents WHERE unit_id=? AND state NOT IN ('Closed','Cancelled')", id).Count > 0)
                throw DomainError.Conflict("This unit has an active assignment.");
            d.Execute("UPDATE units SET available=? WHERE id=?", input.Available ? 1 : 0, id);
            d.Audit(Who(user).Name, "Unit availability", id, input.Available ? "Available" : "Off duty"); return new { id };
        }));
    }
}

public sealed class WeightRefresh(Database db, Traffic traffic, ILogger<WeightRefresh> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken token)
    {
        string? previous = null;
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(2));
        while (await timer.WaitForNextTickAsync(token))
        {
            try
            {
                var world = db.Read(traffic.Current);
                string key = $"{world.Revision}/{world.Model}/{world.WeightTime}/{world.WeightSource}";
                if (key == previous) continue;
                db.Write(d => { Dispatch.Recalculate(d, traffic.Current(d)); return true; });
                previous = key;
            }
            catch (Exception error) { log.LogWarning(error, "Could not update active routes."); }
        }
    }
}
