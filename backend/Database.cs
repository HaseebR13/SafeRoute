using System.Diagnostics;
using System.Globalization;
using System.Text;
using System.Text.Json;

namespace SafeRoute.Api;

public sealed class Row(Dictionary<string, JsonElement> fields)
{
    public string Text(string key) => fields[key].GetString() ?? "";
    public string? Optional(string key) => fields[key].ValueKind == JsonValueKind.Null ? null : Text(key);
    public int Int(string key) => fields[key].GetInt32();
    public double Number(string key) => fields[key].GetDouble();
    public bool Flag(string key) => Int(key) != 0;
}

public sealed class Database : IDisposable
{
    private readonly Process worker;
    private readonly object gate = new();
    public string Provider { get; }

    public static ProcessStartInfo Python(string script, params string[] arguments)
    {
        var start = new ProcessStartInfo(Environment.GetEnvironmentVariable("SAFEROUTE_PYTHON") ?? "python")
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardInputEncoding = new UTF8Encoding(false),
            StandardOutputEncoding = Encoding.UTF8
        };
        start.ArgumentList.Add("-u");
        start.ArgumentList.Add(Path.Combine(AppContext.BaseDirectory, "services", script));
        foreach (var arg in arguments) start.ArgumentList.Add(arg);
        return start;
    }

    public Database(string directory)
    {
        Directory.CreateDirectory(directory);
        worker = Process.Start(Python("storage.py", Path.GetFullPath(directory)))!;
        worker.ErrorDataReceived += (_, e) => { if (e.Data != null) Console.Error.WriteLine(e.Data); };
        worker.BeginErrorReadLine();
        var ready = worker.StandardOutput.ReadLine();
        if (ready is null) { worker.Dispose(); throw new InvalidOperationException("Database connection failed. Check the selected database and Python installation."); }
        using var hello = JsonDocument.Parse(ready);
        Provider = hello.RootElement.GetProperty("ready").GetString()!;
    }

    public T Read<T>(Func<Database, T> work) => Transaction(false, work);
    public T Write<T>(Func<Database, T> work) => Transaction(true, work);

    private T Transaction<T>(bool write, Func<Database, T> work)
    {
        lock (gate)
        {
            Call(new { op = "begin", write });
            try
            {
                var result = work(this);
                Call(new { op = "commit" });
                return result;
            }
            catch
            {
                Call(new { op = "rollback" });
                throw;
            }
        }
    }

    public List<Row> Query(string sql, params object?[] args) =>
        Call(new { op = "query", sql, args }).Select(fields => new Row(fields)).ToList();

    public void Execute(string sql, params object?[] args) => Call(new { op = "exec", sql, args });
    public void Many(string sql, IEnumerable<object?[]> args) => Call(new { op = "many", sql, args });

    private List<Dictionary<string, JsonElement>> Call(object command)
    {
        worker.StandardInput.WriteLine(JsonSerializer.Serialize(command));
        string line = worker.StandardOutput.ReadLine() ?? throw new IOException("Database process stopped.");
        using var response = JsonDocument.Parse(line);
        if (response.RootElement.TryGetProperty("error", out var error)) throw new InvalidOperationException(error.GetString());
        return response.RootElement.GetProperty("rows").Deserialize<List<Dictionary<string, JsonElement>>>()!;
    }

    public static string Now() => DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss.fffZ", CultureInfo.InvariantCulture);
    public void Audit(string actor, string topic, string reference, string detail) =>
        Execute("INSERT INTO audit_log(id,stamp,actor,topic,ref_id,detail) VALUES(?,?,?,?,?,?)",
            Guid.NewGuid().ToString("N"), Now(), actor, topic, reference, detail);

    public void Dispose()
    {
        worker.StandardInput.Close();
        if (!worker.WaitForExit(1500)) worker.Kill(true);
        worker.Dispose();
    }
}
