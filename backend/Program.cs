using System.Security.Claims;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using SafeRoute.Api;

var builder = WebApplication.CreateBuilder(args);
builder.Logging.ClearProviders();
builder.Logging.AddConsole();
var directory = Path.GetFullPath(builder.Configuration["SAFEROUTE_DATA_DIR"] ?? Path.Combine(builder.Environment.ContentRootPath, "App_Data"));
builder.Services.AddSingleton(_ => new Database(directory));
builder.Services.AddSingleton<AccountStore>();
builder.Services.AddSingleton<Traffic>();
builder.Services.AddSingleton<Dispatch>();
builder.Services.AddSingleton<DispatchAssistant>();
builder.Services.AddHostedService<WeightRefresh>();
builder.Services.AddDataProtection().SetApplicationName("SafeRoute").PersistKeysToFileSystem(new DirectoryInfo(Path.Combine(directory, "keys")));
builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme).AddCookie(options =>
{
    options.Cookie.Name = "SafeRoute.Session";
    options.Cookie.HttpOnly = true; options.Cookie.SameSite = SameSiteMode.Strict;
    options.ExpireTimeSpan = TimeSpan.FromHours(2); options.SlidingExpiration = false;
    options.Events.OnRedirectToLogin = ctx => { ctx.Response.StatusCode = 401; return Task.CompletedTask; };
    options.Events.OnRedirectToAccessDenied = ctx => { ctx.Response.StatusCode = 403; return Task.CompletedTask; };
    options.Events.OnValidatePrincipal = ctx =>
    {
        var name = ctx.Principal?.Identity?.Name;
        var account = name == null ? null : ctx.HttpContext.RequestServices.GetRequiredService<AccountStore>().Get(name);
        if (account?.Active != true || account.Revision.ToString() != ctx.Principal?.FindFirstValue("revision")) ctx.RejectPrincipal();
        return Task.CompletedTask;
    };
});
builder.Services.AddAuthorization();
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = 429;
    options.AddPolicy("login", ctx => RateLimitPartition.GetFixedWindowLimiter(ctx.Connection.RemoteIpAddress?.ToString() ?? "local",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 10, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
});
builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = 64 * 1024);
var app = builder.Build();
var database = app.Services.GetRequiredService<Database>();
var accounts = app.Services.GetRequiredService<AccountStore>();
var traffic = app.Services.GetRequiredService<Traffic>();
database.Write(db =>
{
    City.Seed(db);
    accounts.Initialize(db, directory, builder.Configuration["SAFEROUTE_ADMIN_PASSWORD"]);
    traffic.Initialize(db);
    return true;
});
app.Use(async (ctx, next) =>
{
    ctx.Response.Headers.XContentTypeOptions = "nosniff";
    ctx.Response.Headers["Referrer-Policy"] = "same-origin";
    ctx.Response.Headers["X-Frame-Options"] = "DENY";
    if (ctx.Request.Path.StartsWithSegments("/api")) ctx.Response.Headers.CacheControl = "no-store";
    try
    {
        if (HttpMethods.IsPost(ctx.Request.Method) && ctx.Request.Headers["X-SafeRoute-Request"] != "1")
            throw new DomainError(400, "Missing X-SafeRoute-Request header.");
        await next();
    }
    catch (Exception ex) when (ex is DomainError or ArgumentException)
    {
        ctx.Response.StatusCode = ex is DomainError de ? de.Status : 400;
        await ctx.Response.WriteAsJsonAsync(new { error = ex.Message });
    }
});
app.UseDefaultFiles(); app.UseStaticFiles();
app.UseAuthentication(); app.UseAuthorization(); app.UseRateLimiter();

app.MapGet("/health", () => Results.Ok(new { status = "ok", application = "SafeRoute" }));
var area = database.Read(Liberty.Enabled) ? "liberty" : "demo";
app.MapGet("/api", () => Results.Ok(new { project = "SafeRoute", dataSource = "simulated", area, version = "1.0" }));
app.MapPost("/api/auth/login", async (Credentials input, HttpContext ctx) =>
{
    var account = accounts.Authenticate(input);
    if (account == null) return Results.Json(new { error = "Invalid username or password." }, statusCode: 401);
    var claims = new List<Claim> { new(ClaimTypes.Name, account.Username), new(ClaimTypes.Role, account.Role), new("revision", account.Revision.ToString()) };
    if (account.ResourceId != null) claims.Add(new("resource", account.ResourceId));
    await ctx.SignInAsync(new ClaimsPrincipal(new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme)));
    database.Write(db => { db.Audit(account.Username, "Signed in", account.Username, account.Role); return true; });
    return Results.Ok(account);
}).RequireRateLimiting("login");
app.MapPost("/api/auth/logout", async (HttpContext ctx) =>
{
    database.Write(db => { db.Audit(ctx.User.Identity!.Name!, "Signed out", "session", "Session ended."); return true; });
    await ctx.SignOutAsync(); return Results.NoContent();
}).RequireAuthorization();
app.MapGet("/api/auth/me", (ClaimsPrincipal who) => Results.Ok(accounts.Get(who.Identity!.Name!))).RequireAuthorization();
app.MapSafeRoute();
app.Run();
