using System.Text.Json;
using System.Text.RegularExpressions;
using SafeRoute.Core;

namespace SafeRoute.Api;

public sealed class Dispatch(Database database, Traffic traffic)
{
    public static readonly string[] Kinds = ["Road collision", "Medical emergency", "Fire response", "Interfacility transfer", "Other emergency"];
    public static CaseFile Case(Database db, string id) => db.Query("SELECT * FROM incidents WHERE id=?", id)
        .Select(CaseFile.From).SingleOrDefault() ?? throw DomainError.Missing("Incident not found.");
    public static void Version(CaseFile item, int revision)
    {
        if (item.Revision != revision) throw DomainError.Conflict("This incident changed. Review its latest details.");
    }
    private static string Key(string? key) => key is not null && Regex.IsMatch(key, @"\A[a-zA-Z0-9_-]{8,64}\z")
        ? key : throw new ArgumentException("A valid confirmation ID is required.");
    private static string? Receipt(Database db, string actor, string key, string operation)
    {
        var prior = db.Query("SELECT operation,result_id FROM receipts WHERE actor=? AND action_key=?", actor, key).SingleOrDefault();
        if (prior != null && prior.Text("operation") != operation) throw DomainError.Conflict("That confirmation ID belongs to another action.");
        return prior?.Text("result_id");
    }
    private static void Complete(Database db, Actor actor, string key, string operation, string id) =>
        db.Execute("INSERT INTO receipts(actor,action_key,operation,result_id) VALUES(?,?,?,?)", actor.Name, key, operation, id);

    public static void ValidateDraft(Database db, RegisterInput input)
    {
        City.RequireNode(db, input.Node);
        if (!Kinds.Contains(input.Kind)) throw new ArgumentException("Choose an incident type.");
        if (input.Severity is < 1 or > 5) throw new ArgumentException("Severity must be from 1 to 5.");
    }
    public static CaseFile Register(Database db, Actor actor, RegisterInput input)
    {
        if (!actor.Control) throw DomainError.Forbidden();
        ValidateDraft(db, input);
        string key = Key(input.ActionKey), op = $"register/{input.Node}/{input.Kind}/{input.Severity}";
        if (Receipt(db, actor.Name, key, op) is string saved) return Case(db, saved);
        int number = db.Query("SELECT COUNT(*) AS n FROM incidents")[0].Int("n") + 1;
        string id = $"SR-{number:D4}", now = Database.Now();
        db.Execute("INSERT INTO incidents(id,node,kind,severity,state,decision,created,updated,rev) VALUES(?,?,?,?,'Registered','None',?,?,1)",
            id, input.Node, input.Kind, input.Severity, now, now);
        db.Audit(actor.Name, "Registered", id, $"{input.Kind} · severity {input.Severity}");
        Complete(db, actor, key, op, id);
        return Case(db, id);
    }
    public Selection Preview(Database db, string id, string? unit, string? hospital)
    {
        var item = Case(db, id);
        if (item.State is "Closed" or "Cancelled" or "HospitalArrived") throw DomainError.Conflict("This journey cannot be reassigned.");
        return Plans.Choose(db, traffic.Current(db), item, unit, hospital);
    }
    public CaseFile Confirm(Database db, Actor actor, string id, ConfirmInput input)
    {
        if (!actor.Control) throw DomainError.Forbidden();
        string key = Key(input.ActionKey), op = "confirm/" + id + "/" + input.Token;
        if (Receipt(db, actor.Name, key, op) != null) return Case(db, id);
        var item = Case(db, id); Version(item, input.Revision);
        var plan = Preview(db, id, input.UnitId, input.HospitalId);
        if (plan.Status != "ready_for_confirmation" || plan.Token != input.Token)
            throw DomainError.Conflict("The unit, destination or route changed. Review a fresh recommendation.");
        bool replacing = item.State != "Registered";
        bool specific = input.UnitId != null || input.HospitalId != null;
        string reason = input.Reason?.Trim() ?? "";
        if ((specific || (replacing && item.Decision != "Reselect")) && reason.Length is < 3 or > 200)
            throw new ArgumentException("Enter an override reason of 3 to 200 characters.");
        if (!replacing || item.UnitId != plan.UnitId)
        {
            if (replacing) db.Execute("UPDATE units SET available=1 WHERE id=?", item.UnitId);
            db.Execute("UPDATE units SET available=0 WHERE id=?", plan.UnitId);
        }
        bool newBed = item.HospitalId != plan.HospitalId || item.Decision == "Reselect";
        if (newBed)
        {
            ReleaseBed(db, item);
            db.Execute("UPDATE hospitals SET beds=beds-1,updated=? WHERE id=?", Database.Now(), plan.HospitalId);
        }
        string now = Database.Now();
        db.Execute("INSERT INTO dispatch_records(incident_id,revision,confirmed,actor,unit_id,hospital_id,reason,selection_data) VALUES(?,?,?,?,?,?,?,?)",
            id, item.Revision + 1, now, actor.Name, plan.UnitId, plan.HospitalId, reason, JsonSerializer.Serialize(plan));
        db.Execute("UPDATE incidents SET state=?,unit_id=?,hospital_id=?,decision=?,assigned=COALESCE(assigned,?),updated=?,rev=rev+1,route_data=? WHERE id=?",
            replacing ? item.State : "Assigned", plan.UnitId, plan.HospitalId, newBed ? "Awaiting" : item.Decision, now, now, JsonSerializer.Serialize(plan), id);
        db.Audit(actor.Name, specific || replacing ? "Dispatch override" : "Assigned", id, $"{plan.UnitId} → {plan.HospitalId}. {reason}".Trim());
        Complete(db, actor, key, op, id);
        return Case(db, id);
    }
    private static void ReleaseBed(Database db, CaseFile item)
    {
        if (item.HospitalId != null && item.Decision is "Awaiting" or "Accepted")
            db.Execute("UPDATE hospitals SET beds=beds+1,updated=? WHERE id=?", Database.Now(), item.HospitalId);
    }
    public CaseFile Transition(Database db, Actor actor, string id, ChangeState input)
    {
        var item = Case(db, id);
        bool driver = actor.Role == "Driver" && actor.Resource != null && actor.Resource == item.UnitId;
        if (!(input.State is "Closed" or "Cancelled" ? actor.Control : driver)) throw DomainError.Forbidden();
        Version(item, input.Revision);
        string? required = input.State switch
        {
            "EnRoute" => "Assigned",
            "AtScene" => "EnRoute",
            "Transporting" => "AtScene",
            "HospitalArrived" => "Transporting",
            "Closed" => "HospitalArrived",
            "Cancelled" => item.State,
            _ => null
        };
        if (required != item.State || item.State is "Closed" or "Cancelled") throw DomainError.Conflict("That step is unavailable for the current incident state.");
        if (input.State is "Transporting" or "HospitalArrived" or "Closed" && item.Decision != "Accepted")
            throw DomainError.Conflict("The destination hospital must accept the arrival first.");
        if (input.State is "EnRoute" or "Transporting" && item.HospitalId != null)
        {
            var route = Plans.Refresh(db, traffic.Current(db), item);
            var leg = input.State == "EnRoute" ? route.Dijkstra!.ToPatient : route.Dijkstra!.ToHospital;
            if (!leg.Reachable) throw DomainError.Conflict("This leg is blocked. Review the route first.");
        }
        string now = Database.Now();
        if (input.State == "AtScene")
        {
            db.Execute("UPDATE units SET node=?,seen=? WHERE id=?", item.Node, now, item.UnitId);
            db.Execute("UPDATE incidents SET at_scene=? WHERE id=?", now, id);
        }
        if (input.State == "HospitalArrived")
            db.Execute("UPDATE units SET node=(SELECT node FROM hospitals WHERE id=?),seen=? WHERE id=?", item.HospitalId, now, item.UnitId);
        if (input.State is "Closed" or "Cancelled")
        {
            if (item.Active) db.Execute("UPDATE units SET available=1 WHERE id=?", item.UnitId);
            if (input.State == "Cancelled") ReleaseBed(db, item);
        }
        db.Execute("UPDATE incidents SET state=?,updated=?,rev=rev+1 WHERE id=?", input.State, now, id);
        var changed = Case(db, id);
        if (changed.Active && changed.HospitalId != null) Refresh(db, traffic.Current(db), changed);
        db.Audit(actor.Name, input.State!, id, "Incident status updated.");
        return Case(db, id);
    }
    public object HospitalDecision(Database db, Actor actor, string id, DecisionInput input)
    {
        var item = Case(db, id);
        if (actor.Role != "Hospital" || actor.Resource == null || actor.Resource != item.HospitalId) throw DomainError.Forbidden();
        Version(item, input.Revision);
        if (!item.Active || item.State == "HospitalArrived" || item.Decision is not ("Awaiting" or "Accepted"))
            throw DomainError.Conflict("This arrival is no longer awaiting a decision.");
        if (input.Decision == "Accept" && item.Decision == "Awaiting")
        {
            db.Execute("UPDATE incidents SET decision='Accepted',rev=rev+1,updated=? WHERE id=?", Database.Now(), id);
        }
        else if (input.Decision == "Reject")
        {
            ReleaseBed(db, item);
            db.Execute("INSERT INTO declined(incident_id,hospital_id) VALUES(?,?)", id, item.HospitalId);
            db.Execute("UPDATE incidents SET decision='Reselect',hospital_id=NULL,route_data=NULL,rev=rev+1,updated=? WHERE id=?", Database.Now(), id);
        }
        else throw new ArgumentException("Choose a valid arrival decision.");
        db.Audit(actor.Name, input.Decision == "Reject" ? "Destination declined" : "Arrival accepted", id, actor.Resource);
        return new { id, decision = input.Decision };
    }
    public object Capacity(Database db, Actor actor, string id, CapacityInput input)
    {
        if (actor.Role != "Admin" && !(actor.Role == "Hospital" && actor.Resource == id)) throw DomainError.Forbidden();
        var hospital = City.Hospitals(db).SingleOrDefault(h => h.Id == id) ?? throw DomainError.Missing("Unknown facility.");
        if (input.Beds is < 0 or > 1000) throw new ArgumentException("Available beds must be between 0 and 1000.");
        if (input.Updated != hospital.Updated) throw DomainError.Conflict("Capacity changed. Review the latest free bed count.");
        db.Execute("UPDATE hospitals SET beds=?,er=?,updated=? WHERE id=?", input.Beds, input.Er ? 1 : 0, Database.Now(), id);
        db.Audit(actor.Name, "Capacity updated", id, $"{input.Beds} free beds · ER {(input.Er ? "open" : "closed")}");
        return new { id };
    }
    public object Position(Database db, Actor actor, PositionInput input)
    {
        if (actor.Role != "Driver" || actor.Resource == null) throw DomainError.Forbidden();
        City.RequireNode(db, input.Node);
        db.Execute("UPDATE units SET node=?,seen=? WHERE id=?", input.Node, Database.Now(), actor.Resource);
        var active = db.Query("SELECT * FROM incidents WHERE unit_id=? AND state NOT IN ('Closed','Cancelled')", actor.Resource).Select(CaseFile.From).SingleOrDefault();
        if (active?.HospitalId != null) Refresh(db, traffic.Current(db), active);
        // Keep only the latest position. Audit the telemetry event without retaining coordinates.
        db.Audit(actor.Name, "Telemetry", actor.Resource, "Unit position received.");
        return new { node = input.Node };
    }
    public object Block(Database db, Actor actor, RoadChange road)
    {
        if (!actor.Control && actor.Role != "Driver") throw DomainError.Forbidden();
        if (actor.Role == "Driver")
        {
            var item = db.Query("SELECT * FROM incidents WHERE unit_id=? AND state NOT IN ('Closed','Cancelled')", actor.Resource).Select(CaseFile.From).SingleOrDefault();
            var journey = item?.Route?.Dijkstra;
            bool onLeg(RouteResult leg) => leg.Path.Zip(leg.Path.Skip(1)).Any(p => p.First == road.From && p.Second == road.To);
            if (!road.Blocked || journey == null || !(onLeg(journey.ToPatient) || onLeg(journey.ToHospital))) throw DomainError.Forbidden();
        }
        if (db.Query("SELECT blocked FROM roads WHERE origin=? AND destination=?", road.From, road.To).Count == 0)
            throw new ArgumentException("Choose an existing directed road.");
        db.Execute("UPDATE roads SET blocked=? WHERE origin=? AND destination=?", road.Blocked ? 1 : 0, road.From, road.To);
        db.Execute("UPDATE settings SET val=? WHERE id='graph_revision'", Guid.NewGuid().ToString("N"));
        Recalculate(db, traffic.Current(db));
        db.Audit(actor.Name, road.Blocked ? "Road closed" : "Road reopened", road.From + "/" + road.To, "Recalculated assigned routes.");
        return new { road.From, road.To, road.Blocked };
    }
    public static void Refresh(Database db, NetworkView world, CaseFile item) =>
        db.Execute("UPDATE incidents SET route_data=? WHERE id=?", JsonSerializer.Serialize(Plans.Refresh(db, world, item)), item.Id);
    public static void Recalculate(Database db, NetworkView world)
    {
        foreach (var item in db.Query("SELECT * FROM incidents WHERE state NOT IN ('Registered','Closed','Cancelled') AND hospital_id IS NOT NULL").Select(CaseFile.From))
            Refresh(db, world, item);
    }
    public static CaseFile[] Queue(IEnumerable<CaseFile> incidents)
    {
        var heap = new MinHeap<CaseFile>();
        foreach (var item in incidents.Where(i => i.State == "Registered").OrderBy(i => i.Created, StringComparer.Ordinal).ThenBy(i => i.Id, StringComparer.Ordinal))
            heap.Push(item, -item.Severity);
        var list = new List<CaseFile>();
        while (heap.Count > 0) list.Add(heap.Pop());
        return list.ToArray();
    }
    public object Board(Database db, Actor actor)
    {
        var units = City.Units(db); var sites = City.Hospitals(db);
        var world = traffic.Current(db);
        var rows = actor.Control ? db.Query("SELECT * FROM incidents ORDER BY created DESC,id DESC") :
            actor.Role == "Driver" ? db.Query("SELECT * FROM incidents WHERE unit_id=? ORDER BY created DESC,id DESC", actor.Resource) :
            db.Query("SELECT * FROM incidents WHERE hospital_id=? ORDER BY created DESC,id DESC", actor.Resource);
        var cases = rows.Select(CaseFile.From).ToArray();
        object visible = actor.Role == "Hospital" ? cases.Select(c => new
        {
            c.Id,
            c.Severity,
            c.State,
            c.Decision,
            c.Revision,
            c.Updated,
            etaMinutes = Eta(c)
        }).ToArray() : cases;
        var visibleUnits = actor.Control ? units : actor.Role == "Driver" ? units.Where(u => u.Id == actor.Resource) : [];
        var visibleSites = actor.Control ? sites : actor.Role == "Hospital" ? sites.Where(h => h.Id == actor.Resource) :
            sites.Where(h => cases.Any(c => c.Active && c.HospitalId == h.Id));
        return new
        {
            now = Database.Now(),
            database = database.Provider,
            weightSource = world.WeightSource,
            weightTime = world.WeightTime,
            model = world.Model,
            graphRevision = world.Revision,
            units = visibleUnits,
            hospitals = visibleSites,
            incidents = visible,
            queue = actor.Control ? Queue(cases).Select(c => c.Id) : [],
            kinds = Kinds,
            events = actor.Control ? Events(db, 16) : []
        };
    }
    private static double? Eta(CaseFile item)
    {
        var legs = item.Route?.Dijkstra;
        if (legs?.ToHospital.Minutes is not double hospital) return null;
        if (item.State is "AtScene" or "Transporting") return hospital;
        if (item.State is "HospitalArrived" or "Closed") return 0;
        return legs.ToPatient.Minutes + hospital;
    }
    public static object[] Events(Database db, int limit) => db.Query("SELECT * FROM audit_log ORDER BY stamp DESC,id DESC LIMIT " + limit)
        .Select(r => (object)new { time = r.Text("stamp"), actor = r.Text("actor"), topic = r.Text("topic"), reference = r.Text("ref_id"), detail = r.Text("detail") }).ToArray();
}
