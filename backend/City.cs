using SafeRoute.Core;

namespace SafeRoute.Api;

public sealed record Site(string Id, string Label, double Latitude, double Longitude);
public sealed record Street(string From, string To, double LengthKm, double SpeedKph, bool Blocked);
public sealed record Unit(string Id, string Label, string Node, bool Available, string Seen);
public sealed record Facility(string Id, string Label, string Node, int Beds, bool Er, string Updated);
public sealed record CityMap(Site[] Sites, Street[] Roads, Dictionary<string, double[][]>? Shapes = null);

public static class City
{
    public static void Seed(Database db)
    {
        if (db.Query("SELECT id FROM sites LIMIT 1").Count > 0) return;
        if (Environment.GetEnvironmentVariable("SAFEROUTE_AREA") == "liberty")
        {
            Liberty.Seed(db);
            return;
        }
        string[] labels = ["Central depot", "Main Boulevard", "Liberty Market", "East Emergency Centre", "West Medical Centre", "Isolated crossing"];
        var sites = DemoData.Nodes.Select((n, i) => new Site(n.Id, labels[i], n.Latitude, n.Longitude)).ToList();
        var streets = DemoData.Edges.ToList();
        string Grid(int y, int x) => $"g{y:D2}-{x:D2}";
        string[] sectors = ["Garden Town", "Gulberg", "Model Town", "Canal District", "Civic Centre"];
        const int size = 15;
        for (int y = 0; y < size; y++)
            for (int x = 0; x < size; x++)
            {
                var district = sectors[(x / 3 + y / 5) % sectors.Length];
                double lat = 31.535 + y * .00265 + Math.Sin(x * .5) * .00055;
                double lon = 74.319 + x * .00335 + Math.Sin(y * .6) * .00055;
                sites.Add(new(Grid(y, x), $"{district} · {y + 1} / {x + 1}", lat, lon));
            }
        var lookup = sites.ToDictionary(n => n.Id, n => new RoadNode(n.Id, n.Latitude, n.Longitude));
        void Connect(string a, string b, double speed, double min = 0)
        {
            double km = Math.Max(min, Math.Round(RoadGraph.DistanceKm(lookup[a], lookup[b]) * 1.12 + .018, 4));
            streets.Add(new(a, b, km, speed)); streets.Add(new(b, a, km, speed));
        }
        for (int y = 0; y < size; y++)
            for (int x = 0; x < size; x++)
            {
                if (x + 1 < size) Connect(Grid(y, x), Grid(y, x + 1), y % 4 == 0 ? 48 : 30);
                if (y + 1 < size) Connect(Grid(y, x), Grid(y + 1, x), x % 4 == 0 ? 42 : 24);
            }
        Connect("depot", Grid(5, 6), 30, 2.4);
        Connect("junction", Grid(6, 9), 36, 2.4);
        Connect("incident", Grid(9, 9), 30, 2.4);
        Connect("hospital-east", Grid(10, 12), 36, 2.4);
        Connect("hospital-west", Grid(10, 6), 24, 2.4);
        string now = Database.Now();
        db.Many("INSERT INTO sites(id,label,latitude,longitude) VALUES(?,?,?,?)", sites.Select(n => new object?[] { n.Id, n.Label, n.Latitude, n.Longitude }));
        db.Many("INSERT INTO roads(origin,destination,km,kph,blocked) VALUES(?,?,?,?,0)", streets.Select(e => new object?[] { e.From, e.To, e.LengthKm, e.SpeedKph }));
        db.Many("INSERT INTO units(id,label,node,available,seen) VALUES(?,?,?,?,?)", new object?[][] {
            ["AMB-01","Central response","depot",1,now], ["AMB-02","West response","hospital-west",0,now],
            ["AMB-03","Garden response",Grid(2,2),1,now], ["AMB-04","Canal response",Grid(13,13),1,now] });
        db.Many("INSERT INTO hospitals(id,label,node,beds,er,updated) VALUES(?,?,?,?,?,?)", new object?[][] {
            ["H-01","East Emergency Centre","hospital-east",0,1,now], ["H-02","West Medical Centre","hospital-west",4,1,now],
            ["H-03","Garden General",Grid(1,3),6,1,now], ["H-04","Canal Hospital",Grid(12,13),3,1,now] });
        db.Execute("INSERT INTO settings(id,val) VALUES('model','forest')");
        db.Execute("INSERT INTO settings(id,val) VALUES('graph_revision','1')");
        db.Audit("system", "Setup", "workspace", "Initialized the simulated Lahore service area.");
    }

    public static CityMap Map(Database db) => new(
        db.Query("SELECT * FROM sites ORDER BY id").Select(r => new Site(r.Text("id"), r.Text("label"), r.Number("latitude"), r.Number("longitude"))).ToArray(),
        db.Query("SELECT * FROM roads ORDER BY origin,destination").Select(r => new Street(r.Text("origin"), r.Text("destination"), r.Number("km"), r.Number("kph"), r.Flag("blocked"))).ToArray(),
        Liberty.Enabled(db) ? Liberty.Geometry : null);

    public static Unit[] Units(Database db) => db.Query("SELECT * FROM units ORDER BY id").Select(r =>
        new Unit(r.Text("id"), r.Text("label"), r.Text("node"), r.Flag("available"), r.Text("seen"))).ToArray();
    public static Facility[] Hospitals(Database db) => db.Query("SELECT * FROM hospitals ORDER BY id").Select(r =>
        new Facility(r.Text("id"), r.Text("label"), r.Text("node"), r.Int("beds"), r.Flag("er"), r.Text("updated"))).ToArray();

    public static void RequireNode(Database db, string? node)
    {
        if (string.IsNullOrWhiteSpace(node) || db.Query("SELECT id FROM sites WHERE id=?", node).Count == 0)
            throw new ArgumentException("Choose a location on the service map.");
    }
}
