using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace SafeRoute.Api;

public sealed record ChatInput(string? Text);
public sealed record ChatAction(string Type, string? IncidentId, RegisterInput? Draft, ConfirmInput? Dispatch);
public sealed record ChatReply(string Kind, string Text, string At, string? ProposalId = null);

public sealed class DispatchAssistant(Dispatch dispatch)
{
    private static string NewKey() => Guid.NewGuid().ToString("N");
    private static string[] References(string text, string pattern) => Regex.Matches(text, pattern, RegexOptions.IgnoreCase)
        .Select(m => m.Value.ToUpperInvariant()).Distinct().ToArray();
    private static (string Status, DateTimeOffset ExpiresAt) ProposalState(Row row, DateTimeOffset now)
    {
        var expiresAt = DateTimeOffset.Parse(row.Text("created"), CultureInfo.InvariantCulture).AddMinutes(15);
        string status = row.Optional("result_id") != null ? "confirmed"
            : row.Optional("cancelled_at") != null ? "cancelled"
            : now >= expiresAt ? "expired" : "pending";
        return (status, expiresAt);
    }
    public object History(Database db, Actor actor)
    {
        var now = DateTimeOffset.UtcNow;
        return db.Query("""
            SELECT l.sender,l.body,l.stamp,l.kind,l.proposal_id,p.created,p.result_id,c.cancelled_at
            FROM chat_lines l
            LEFT JOIN chat_proposals p ON p.id=l.proposal_id AND p.owner=l.owner
            LEFT JOIN chat_proposal_cancellations c ON c.proposal_id=p.id
            WHERE l.owner=? ORDER BY l.stamp DESC,l.id DESC LIMIT 40
            """, actor.Name).AsEnumerable().Reverse().Select(r =>
        {
            (string Status, DateTimeOffset ExpiresAt)? state = r.Optional("created") == null ? null : ProposalState(r, now);
            return new { sender = r.Text("sender"), text = r.Text("body"), at = r.Text("stamp"),
                kind = r.Text("kind"), proposalId = r.Optional("proposal_id"),
                proposalStatus = state?.Status, expiresAt = state?.ExpiresAt };
        }).ToArray();
    }
    private static void Line(Database db, string actor, string sender, string text, string kind, string? proposal = null) =>
        db.Execute("INSERT INTO chat_lines(id,owner,stamp,sender,body,kind,proposal_id) VALUES(?,?,?,?,?,?,?)",
            NewKey(), actor, Database.Now(), sender, text, kind, proposal);

    public ChatReply Ask(Database db, Actor actor, string? text)
    {
        if (!actor.Control) throw DomainError.Forbidden();
        text = text?.Trim();
        if (string.IsNullOrEmpty(text) || text.Length > 600) throw new ArgumentException("Enter a message of 1 to 600 characters.");
        string now = Database.Now();
        Line(db, actor.Name, "user", text, "question");
        ChatReply Reply(string kind, string body, ChatAction? action = null)
        {
            string? key = null;
            if (action != null)
            {
                key = NewKey();
                db.Execute("INSERT INTO chat_proposals(id,owner,payload,created) VALUES(?,?,?,?)", key, actor.Name, JsonSerializer.Serialize(action), now);
            }
            Line(db, actor.Name, "assistant", body, kind, key);
            db.Audit(actor.Name, "Assistant " + kind, key ?? "chat", "Dispatch assistant interaction.");
            return new(kind, body, now, key);
        }
        var incidentIds = References(text, @"\bSR-\d{4,}\b");
        string query = text.ToLowerInvariant();
        if (incidentIds.Length > 1)
            return Reply("clarification", "Send the request with one incident ID so I can look up the right case.");
        if (incidentIds is [var id])
        {
            var item = Dispatch.Case(db, id);
            bool explanation = Regex.IsMatch(query, @"\b(why|explain)\b");
            if (!explanation && Regex.IsMatch(query, @"\b(assign|dispatch|redirect|change destination)\b"))
            {
                var units = References(text, @"\bAMB-\d+\b");
                var destinations = References(text, @"\bH-\d+\b");
                if (units.Length > 1 || destinations.Length > 1)
                    return Reply("clarification", $"Send the assignment for {id} with one ambulance and one destination, or ask for the recommendation.");
                var unit = units.SingleOrDefault();
                var hospital = destinations.SingleOrDefault();
                var plan = dispatch.Preview(db, id, unit, hospital);
                if (plan.Token == null) return Reply("answer", plan.Message);
                var command = new ConfirmInput(plan.Token, NewKey(), unit, hospital, "Requested through dispatch assistant", item.Revision);
                return Reply("proposal", $"Assign {plan.UnitId} to {id} with destination {plan.HospitalId}. To scene {plan.Dijkstra!.ToPatient.Minutes:0.0} min, onward {plan.Dijkstra.ToHospital.Minutes:0.0} min. Confirm this dispatch?", new("assign", id, null, command));
            }
            if (explanation || query.Contains("route"))
            {
                var record = db.Query("SELECT selection_data FROM dispatch_records WHERE incident_id=? ORDER BY revision DESC LIMIT 1", id).SingleOrDefault();
                var route = record == null ? item.Route : JsonSerializer.Deserialize<Selection>(record.Text("selection_data"));
                if (route?.Dijkstra == null) return Reply("answer", $"{id} has no recorded route. Its state is {item.State}.");
                return Reply("answer", $"The last recorded plan for {id} selected {route.UnitId} and {route.HospitalId}. Pickup was estimated at {route.Dijkstra.ToPatient.Minutes:0.0} min and the hospital leg at {route.Dijkstra.ToHospital.Minutes:0.0} min. Dijkstra expanded {route.Dijkstra.ToPatient.NodesExpanded + route.Dijkstra.ToHospital.NodesExpanded} nodes and A* expanded {route.Astar!.ToPatient.NodesExpanded + route.Astar.ToHospital.NodesExpanded}. The plan recorded {route.AvailableBeds} free beds and used {route.WeightSource} weights from {route.AsOf}.");
            }
            return Reply("answer", $"{item.Id} · {item.State} · severity {item.Severity}. Unit {item.UnitId ?? "unassigned"}, hospital {item.HospitalId ?? "unassigned"}. Last update {item.Updated}.");
        }
        if (Regex.IsMatch(query, @"\b(fleet|ambulances|units|amb-\d+)\b") && !query.Contains("draft"))
        {
            string? filter = Regex.Match(query, @"amb-\d+").Value.ToUpperInvariant();
            var units = City.Units(db).Where(u => filter == "" || u.Id == filter);
            string Status(Unit u) => DateTime.UtcNow - DateTime.Parse(u.Seen, null, DateTimeStyles.AdjustToUniversal) > TimeSpan.FromSeconds(30) ? "last known" : "current";
            var lines = units.Select(u => $"{u.Id}: {(u.Available ? "available" : "unavailable")} at {u.Node} ({Status(u)}, {u.Seen}).").ToArray();
            return Reply("answer", lines.Length == 0 ? "No matching unit." : string.Join("\n", lines));
        }
        if (Regex.IsMatch(query, @"\b(beds|capacity|hospitals|h-\d+)\b") && !query.Contains("draft"))
        {
            string filter = Regex.Match(query, @"h-\d+").Value.ToUpperInvariant();
            var lines = City.Hospitals(db).Where(h => filter == "" || h.Id == filter).Select(h => $"{h.Id} {h.Label}: {h.Beds} free beds, ER {(h.Er ? "open" : "closed")}. Last reported {h.Updated}.").ToArray();
            return Reply("answer", lines.Length == 0 ? "No matching facility." : string.Join("\n", lines));
        }
        if (query.Contains("queue") || query == "incidents")
        {
            var queue = Dispatch.Queue(db.Query("SELECT * FROM incidents WHERE state='Registered'").Select(CaseFile.From));
            return Reply("answer", queue.Length == 0 ? "The incident queue is empty." : string.Join("\n", queue.Take(12).Select(i => $"{i.Id} · severity {i.Severity} · {i.Kind} at {i.Node}.")));
        }
        var prior = db.Query("SELECT val FROM chat_context WHERE owner=?", actor.Name).SingleOrDefault()?.Text("val");
        if (query == "reset" || query == "clear draft")
        {
            db.Execute("DELETE FROM chat_context WHERE owner=?", actor.Name);
            return Reply("answer", "Draft cleared.");
        }
        if (prior == null && !Regex.IsMatch(query, @"\b(draft|register|create|incident|collision|crash|accident|medical|illness|transfer|fire)\b"))
            return Reply("help", "I can check fleet or hospital status, show the queue, explain a recorded incident route, or draft an incident with a location, type and severity.");
        var sites = db.Query("SELECT id,label FROM sites").ToDictionary(s => s.Text("id"), s => s.Text("label"));
        bool newDraft = Regex.IsMatch(query, @"^(?:please\s+)?(?:draft|register|create|new draft)\b");
        var fields = IncidentDraft.Restore(newDraft ? null : prior, sites).Update(text, sites);
        db.Execute("DELETE FROM chat_context WHERE owner=?", actor.Name);
        if (fields.Node == null || fields.Kind == null || fields.Severity == null)
        {
            db.Execute("INSERT INTO chat_context(owner,val) VALUES(?,?)", actor.Name, JsonSerializer.Serialize(fields));
            var missing = new List<string>();
            if (fields.Node == null) missing.Add("a single map location (e.g. Liberty Market)");
            if (fields.Kind == null) missing.Add("one incident type (e.g. road collision)");
            if (fields.Severity == null) missing.Add("one severity from 1 to 5");
            return Reply("clarification", "Please reply with " + string.Join(" and ", missing) + ".");
        }
        var draft = new RegisterInput(fields.Node, fields.Kind, fields.Severity.Value, NewKey());
        Dispatch.ValidateDraft(db, draft);
        return Reply("proposal", $"{draft.Kind} at {sites[fields.Node]}, severity {draft.Severity}. Confirm to register this incident.", new("register", null, draft, null));
    }
    public ChatReply Decide(Database db, Actor actor, string key, bool confirm)
    {
        if (!actor.Control) throw DomainError.Forbidden();
        var row = db.Query("""
            SELECT p.payload,p.created,p.result_id,c.cancelled_at
            FROM chat_proposals p LEFT JOIN chat_proposal_cancellations c ON c.proposal_id=p.id
            WHERE p.id=? AND p.owner=?
            """, key, actor.Name).SingleOrDefault() ?? throw DomainError.Missing("Proposal not found.");
        switch (ProposalState(row, DateTimeOffset.UtcNow).Status)
        {
            case "confirmed":
                if (confirm) return new("completed", $"Already confirmed for {row.Text("result_id")}.", Database.Now());
                throw DomainError.Conflict("This proposal has already been confirmed.");
            case "cancelled":
                if (!confirm) return new("cancelled", "Proposal cancelled.", row.Text("cancelled_at"));
                throw DomainError.Conflict("This proposal was cancelled.");
            case "expired":
                throw DomainError.Conflict("This proposal expired. Ask for a fresh proposal.");
        }
        if (!confirm)
        {
            string now = Database.Now();
            db.Execute("INSERT INTO chat_proposal_cancellations(proposal_id,cancelled_at) VALUES(?,?)", key, now);
            db.Audit(actor.Name, "Assistant cancellation", key, "Cancelled pending proposal.");
            return new("cancelled", "Proposal cancelled.", now);
        }
        var action = JsonSerializer.Deserialize<ChatAction>(row.Text("payload"))!;
        var item = action.Type == "register" ? Dispatch.Register(db, actor, action.Draft!) : dispatch.Confirm(db, actor, action.IncidentId!, action.Dispatch!);
        db.Execute("UPDATE chat_proposals SET result_id=? WHERE id=?", item.Id, key);
        string message = $"{item.Id} is {item.State}.";
        Line(db, actor.Name, "assistant", message, "completed");
        db.Audit(actor.Name, "Assistant confirmation", item.Id, action.Type);
        return new("completed", message, Database.Now());
    }
}
