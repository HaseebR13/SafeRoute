using System.Security.Claims;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Identity;

namespace SafeRoute.Api;

public sealed record Account(string Username, string Role, string PasswordHash);
public sealed record AccountView(string Username, string Role, string? ResourceId, bool Active, int Revision);
public sealed record Credentials(string? Username, string? Password);
public sealed record NewAccount(string? Username, string? Password, string? Role, string? ResourceId = null);
public sealed record EditAccount(string Role, bool Active, string? ResourceId, string? Password, int Revision);
public sealed record Actor(string Name, string Role, string? Resource)
{
    public bool Control => Role is "Admin" or "Dispatcher";
    public static Actor From(ClaimsPrincipal principal) => new(principal.Identity!.Name!,
        principal.FindFirstValue(ClaimTypes.Role)!, principal.FindFirstValue("resource"));
}

public sealed class DomainError(int status, string message) : Exception(message)
{
    public int Status { get; } = status;
    public static DomainError Conflict(string message) => new(409, message);
    public static DomainError Missing(string message) => new(404, message);
    public static DomainError Forbidden() => new(403, "This account does not have access to that action.");
}

public sealed class AccountStore(Database database)
{
    private readonly PasswordHasher<Account> hasher = new();
    private readonly Account dummy = new("", "", "");
    private readonly string dummyHash = new PasswordHasher<Account>().HashPassword(new("", "", ""), Guid.NewGuid().ToString());
    public void Initialize(Database db, string directory, string? initialPassword)
    {
        if (db.Query("SELECT username FROM accounts LIMIT 1").Count != 0) return;
        var path = Path.Combine(directory, "accounts.json");
        if (File.Exists(path))
        {
            var existing = JsonSerializer.Deserialize<Account[]>(File.ReadAllText(path)) ?? throw new InvalidDataException("Cannot read existing accounts.");
            foreach (var account in existing)
                db.Execute("INSERT INTO accounts(username,role,hash_value) VALUES(?,?,?)", account.Username, account.Role, account.PasswordHash);
            if (existing.Length > 0) { db.Audit("system", "Migration", "accounts", $"Imported {existing.Length} existing accounts."); return; }
        }
        ValidatePassword(initialPassword);
        Insert(db, "admin", initialPassword!, "Admin", null);
        db.Audit("system", "Setup", "admin", "Created the initial administrator.");
    }
    private static AccountView View(Row row) => new(row.Text("username"), row.Text("role"), row.Optional("resource_id"), row.Flag("active"), row.Int("revision"));
    public AccountView? Get(string name) => database.Read(db => db.Query("SELECT * FROM accounts WHERE username=?", name).Select(View).SingleOrDefault());
    public AccountView[] List() => database.Read(db => db.Query("SELECT * FROM accounts ORDER BY username").Select(View).ToArray());

    private static void ValidatePassword(string? password)
    {
        if (password is null || password.Length is < 12 or > 128 || string.IsNullOrWhiteSpace(password))
            throw new ArgumentException("Choose a password of 12 to 128 characters.");
    }
    private static void ValidateRole(Database db, string? role, string? resource)
    {
        if (role is not ("Admin" or "Dispatcher" or "Driver" or "Hospital")) throw new ArgumentException("Choose a supported role.");
        if (resource is null) return;
        var table = role switch { "Driver" => "units", "Hospital" => "hospitals", _ => throw new ArgumentException("Only driver and hospital accounts link to a resource.") };
        if (db.Query($"SELECT id FROM {table} WHERE id=?", resource).Count == 0) throw new ArgumentException("Choose an existing resource for this role.");
    }
    private void Insert(Database db, string name, string password, string role, string? resource)
    {
        db.Execute("INSERT INTO accounts(username,role,hash_value,resource_id) VALUES(?,?,?,?)", name, role, hasher.HashPassword(new(name, role, ""), password), resource);
    }
    public AccountView Create(NewAccount input, Actor actor) => database.Write(db =>
    {
        string name = input.Username?.Trim().ToLowerInvariant() ?? "";
        if (!Regex.IsMatch(name, @"\A[a-z0-9][a-z0-9._-]{2,39}\z")) throw new ArgumentException("Use a username with 3 to 40 letters, digits, dots, underscores or hyphens.");
        ValidatePassword(input.Password);
        ValidateRole(db, input.Role, input.ResourceId);
        if (db.Query("SELECT username FROM accounts WHERE username=?", name).Count > 0) throw new ArgumentException("Username already exists.");
        Insert(db, name, input.Password!, input.Role!, input.ResourceId);
        db.Audit(actor.Name, "Account created", name, input.Role!);
        return new AccountView(name, input.Role!, input.ResourceId, true, 1);
    });
    public AccountView Edit(string name, EditAccount input, Actor actor) => database.Write(db =>
    {
        var current = db.Query("SELECT * FROM accounts WHERE username=?", name).Select(View).SingleOrDefault() ?? throw DomainError.Missing("Account not found.");
        if (input.Revision != current.Revision) throw DomainError.Conflict("The account changed. Refresh and try again.");
        ValidateRole(db, input.Role, input.ResourceId);
        if (name == actor.Name && (!input.Active || input.Role != "Admin")) throw DomainError.Conflict("Keep your current administrator account active.");
        if (!string.IsNullOrEmpty(input.Password))
        {
            ValidatePassword(input.Password);
            db.Execute("UPDATE accounts SET hash_value=? WHERE username=?", hasher.HashPassword(new(name, input.Role, ""), input.Password), name);
        }
        db.Execute("UPDATE accounts SET role=?,active=?,resource_id=?,revision=revision+1 WHERE username=?", input.Role, input.Active ? 1 : 0, input.ResourceId, name);
        db.Audit(actor.Name, "Account updated", name, $"{input.Role} · {(input.Active ? "active" : "inactive")}");
        return new AccountView(name, input.Role, input.ResourceId, input.Active, current.Revision + 1);
    });
    public AccountView? Authenticate(Credentials input)
    {
        if (input.Password is null || input.Password.Length > 128) return null;
        var row = database.Read(db => db.Query("SELECT * FROM accounts WHERE username=?", input.Username?.Trim().ToLowerInvariant()).SingleOrDefault());
        var result = hasher.VerifyHashedPassword(dummy, row?.Text("hash_value") ?? dummyHash, input.Password);
        return row is not null && row.Flag("active") && result != PasswordVerificationResult.Failed ? View(row) : null;
    }
}
