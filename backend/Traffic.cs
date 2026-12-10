using System.Diagnostics;
using System.Globalization;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using SafeRoute.Core;

namespace SafeRoute.Api;

public sealed record NetworkView(CityMap Map, RoadGraph Graph, string Model, string WeightSource, string WeightTime, string Revision);
public sealed class Traffic : IDisposable
{
    public static string Artifact(string name) => Path.Combine(AppContext.BaseDirectory, "services", name);
    public JsonElement Evaluation { get; } = JsonDocument.Parse(File.ReadAllText(Artifact("traffic_model.json"))).RootElement.GetProperty("report").Clone();
    public JsonElement NetworkLab { get; } = JsonDocument.Parse(File.ReadAllText(Artifact("network_report.json"))).RootElement.Clone();
    private readonly HttpClient client = new(new HttpClientHandler { UseProxy = false }) { Timeout = TimeSpan.FromMilliseconds(1500) };
    private Process? service;
    private Uri? address;
    private DateTime nextAttempt;
    private string? cacheKey;
    private NetworkView? cache;
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);
    private readonly Dictionary<string, (string[] Times, SpeedIntervals Index)> intervals = [];
    public void Initialize(Database db)
    {
        if (db.Query("SELECT series FROM observations LIMIT 1").Count == 0)
        {
            var entries = File.ReadLines(Artifact("traffic.csv")).Skip(1).Select(line =>
            {
                var bits = line.Split(',');
                return new object?[] { bits[0], int.Parse(bits[1]), bits[2], int.Parse(bits[3]), double.Parse(bits[4], CultureInfo.InvariantCulture), bits[5] };
            });
            db.Many("INSERT INTO observations(series,sample,stamp,vehicle_count,speed,source_type) VALUES(?,?,?,?,?,?)", entries);
        }
        foreach (var group in db.Query("SELECT series,stamp,speed FROM observations ORDER BY series,sample").GroupBy(r => r.Text("series")))
            intervals[group.Key] = (group.Select(r => r.Text("stamp")).ToArray(), new SpeedIntervals(group.Select(r => r.Number("speed")).ToArray()));
    }

    public object Series() => intervals.Select(x => new { name = x.Key, count = x.Value.Times.Length, start = x.Value.Times[0], end = x.Value.Times[^1] });
    public object Range(string series, int first, int last)
    {
        if (!intervals.TryGetValue(series, out var item)) throw new ArgumentException("Unknown road segment.");
        var average = item.Index.Mean(first, last);
        return new { series, first, last, start = item.Times[first], end = item.Times[last], samples = last - first + 1, averageKph = average, source = "simulated" };
    }
    private Uri Address()
    {
        if (address != null && service?.HasExited == false) return address;
        if (Environment.GetEnvironmentVariable("SAFEROUTE_PREDICTION") == "off") throw new IOException("Prediction service disabled.");
        service?.Dispose();
        var info = Database.Python("prediction.py", "0", "--managed");
        service = Process.Start(info)!;
        service.ErrorDataReceived += (_, e) => { if (e.Data != null) Console.Error.WriteLine(e.Data); };
        service.BeginErrorReadLine();
        var line = service.StandardOutput.ReadLineAsync().WaitAsync(TimeSpan.FromSeconds(3)).GetAwaiter().GetResult();
        if (!int.TryParse(line, out int port)) throw new IOException("Prediction service failed to start.");
        address = new Uri($"http://127.0.0.1:{port}/weights");
        return address;
    }
    public NetworkView Current(Database db)
    {
        var settings = db.Query("SELECT id,val FROM settings").ToDictionary(s => s.Text("id"), s => s.Text("val"));
        var now = DateTime.UtcNow;
        var slot = new DateTime(now.Year, now.Month, now.Day, now.Hour, now.Minute / 5 * 5, 0, DateTimeKind.Utc);
        string model = settings["model"], revision = settings["graph_revision"], key = $"{revision}/{model}/{slot.Ticks}";
        if (key == cacheKey && cache != null && (cache.WeightSource != "Static fallback" || now < nextAttempt)) return cache;
        var map = cache?.Revision == revision ? cache.Map : City.Map(db);
        var seeds = map.Roads;
        Dictionary<string, double>? speeds = null;
        string source = "Static speeds";
        if (model != "static")
        {
            try
            {
                var payload = JsonSerializer.Serialize(new { timestamp = slot.ToString("O"), model, edges = seeds }, Web);
                using var request = new HttpRequestMessage(HttpMethod.Post, Address()) { Content = new StringContent(payload, Encoding.UTF8, "application/json") };
                using var response = client.Send(request);
                response.EnsureSuccessStatusCode();
                using var data = JsonDocument.Parse(response.Content.ReadAsStream());
                var values = data.RootElement.EnumerateArray().ToDictionary(x => x.GetProperty("edge_id").GetString()!, x => x.GetProperty("pred_speed_kmh").GetDouble());
                if (seeds.Any(e => !values.TryGetValue(e.From + "/" + e.To, out double speed) || !double.IsFinite(speed) || speed <= 0)) throw new InvalidDataException("Incomplete speed forecast.");
                speeds = values;
                source = model == "forest" ? "Random Forest" : "Historical mean";
            }
            catch (Exception e) when (e is IOException or HttpRequestException or TaskCanceledException or TimeoutException or JsonException or KeyNotFoundException or ArgumentException or InvalidOperationException or System.ComponentModel.Win32Exception)
            {
                source = "Static fallback"; nextAttempt = now.AddSeconds(30);
            }
        }
        var roads = seeds.Select(e => new RoadEdge(e.From, e.To, e.LengthKm, speeds?[e.From + "/" + e.To] ?? e.SpeedKph, e.Blocked));
        cache = new(map, new RoadGraph(map.Sites.Select(s => new RoadNode(s.Id, s.Latitude, s.Longitude)), roads), model, source, slot.ToString("O"), revision);
        cacheKey = key;
        return cache;
    }
    public void Dispose()
    {
        client.Dispose();
        if (service == null) return;
        if (!service.HasExited) { service.StandardInput.Close(); if (!service.WaitForExit(900)) service.Kill(true); }
        service.Dispose();
    }
}
