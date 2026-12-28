using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;

var builder = WebApplication.CreateBuilder(args);

var connectionString =
    builder.Configuration.GetConnectionString("DefaultConnection")
    ?? "Host=localhost;Port=5432;Database=kulup_db;Username=postgres;Password=dskapp_dev_pass";

builder.Services.AddDbContext<KulupDbContext>(options =>
    options.UseNpgsql(connectionString));

builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
        policy.AllowAnyOrigin()
              .AllowAnyHeader()
              .AllowAnyMethod());
});

// JWT Ayarları
var jwtKey = builder.Configuration["Jwt:Key"] ?? "DSKapp_Super_Gizli_Anahtar_2026_EnAz32Karakter!";
var jwtIssuer = builder.Configuration["Jwt:Issuer"] ?? "DSKappApi";
var jwtAudience = builder.Configuration["Jwt:Audience"] ?? "DSKappWeb";

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = jwtIssuer,
            ValidAudience = jwtAudience,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey))
        };
    });

builder.Services.AddAuthorization(options =>
{
    options.AddPolicy("AdminOnly", policy => policy.RequireRole("Admin"));
});

var app = builder.Build();

app.UseCors();
app.UseAuthentication();
app.UseAuthorization();

// Giriş (Login) ucu — JWT üretir
app.MapPost("/login", (LoginIstek istek) =>
{
    // İlk aşama için örnek kullanıcılar (ileride PostgreSQL Kullanicilar tablosuna taşınabilir)
    (string Role, string Ad)? kullanici = (istek.KullaniciAdi, istek.Sifre) switch
    {
        ("admin", "dsk123") => ("Admin", "Kulüp Yöneticisi"),
        ("antrenor", "havuz123") => ("Antrenor", "Havuz Antrenörü"),
        _ => null
    };

    if (kullanici is null)
        return Results.Unauthorized();

    var claims = new[]
    {
        new Claim(ClaimTypes.Name, istek.KullaniciAdi),
        new Claim(ClaimTypes.Role, kullanici.Value.Role),
        new Claim("adSoyad", kullanici.Value.Ad)
    };

    var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey));
    var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

    var token = new JwtSecurityToken(
        issuer: jwtIssuer,
        audience: jwtAudience,
        claims: claims,
        expires: DateTime.UtcNow.AddHours(12),
        signingCredentials: creds
    );

    var tokenStr = new JwtSecurityTokenHandler().WriteToken(token);
    return Results.Ok(new
    {
        token = tokenStr,
        kullaniciAdi = istek.KullaniciAdi,
        adSoyad = kullanici.Value.Ad,
        rol = kullanici.Value.Role
    });
});

// Öğrenci / kadro uçları (Giriş yapmış herkes görebilir/ekleyebilir; silme sadece Admin)
app.MapGet("/ogrenciler", async (string? grup, KulupDbContext db) =>
{
    var sorgu = db.Ogrenciler.AsQueryable();
    if (!string.IsNullOrWhiteSpace(grup) && grup != "Tümü")
        sorgu = sorgu.Where(x => x.Grup == grup);

    return await sorgu.OrderBy(x => x.Id).ToListAsync();
}).RequireAuthorization();

app.MapPost("/ogrenciler", async (Ogrenci ogrenci, KulupDbContext db) =>
{
    db.Ogrenciler.Add(ogrenci);
    await db.SaveChangesAsync();
    return Results.Created($"/ogrenciler/{ogrenci.Id}", ogrenci);
}).RequireAuthorization();

app.MapPatch("/ogrenciler/{id:int}/durum", async (int id, DurumGuncelleDto dto, KulupDbContext db) =>
{
    var ogrenci = await db.Ogrenciler.FindAsync(id);
    if (ogrenci is null) return Results.NotFound();
    ogrenci.Durum = dto.Durum;
    await db.SaveChangesAsync();
    return Results.Ok(ogrenci);
}).RequireAuthorization();

app.MapDelete("/ogrenciler/{id:int}", async (int id, KulupDbContext db) =>
{
    var ogrenci = await db.Ogrenciler.FindAsync(id);
    if (ogrenci is null) return Results.NotFound();
    db.Ogrenciler.Remove(ogrenci);
    await db.SaveChangesAsync();
    return Results.NoContent();
}).RequireAuthorization("AdminOnly");

// Ortak yoklama uçları (PostgreSQL YoklamaKayitlari)
app.MapGet("/yoklamalar", async (string tarih, string? seans, KulupDbContext db) =>
{
    var sorgu = db.YoklamaKayitlari.Where(x => x.Tarih == tarih);
    if (!string.IsNullOrWhiteSpace(seans) && seans != "Tümü")
        sorgu = sorgu.Where(x => x.Seans == seans);

    return await sorgu.ToListAsync();
}).RequireAuthorization();

app.MapPut("/yoklamalar", async (YoklamaIstek istek, KulupDbContext db) =>
{
    var mevcut = await db.YoklamaKayitlari
        .FirstOrDefaultAsync(x => x.OgrenciId == istek.OgrenciId && x.Tarih == istek.Tarih);

    if (string.IsNullOrWhiteSpace(istek.Durum))
    {
        if (mevcut is not null)
        {
            db.YoklamaKayitlari.Remove(mevcut);
            await db.SaveChangesAsync();
        }
        return Results.NoContent();
    }

    if (mevcut is null)
    {
        db.YoklamaKayitlari.Add(new YoklamaKayit
        {
            OgrenciId = istek.OgrenciId,
            Seans = istek.Seans,
            Tarih = istek.Tarih,
            Durum = istek.Durum,
            Not = istek.Not
        });
    }
    else
    {
        mevcut.Seans = istek.Seans;
        mevcut.Durum = istek.Durum;
        mevcut.Not = istek.Not;
    }

    await db.SaveChangesAsync();
    return Results.Ok();
}).RequireAuthorization();

app.MapPut("/yoklamalar/toplu", async (TopluYoklamaIstek istek, KulupDbContext db) =>
{
    var mevcutlar = await db.YoklamaKayitlari
        .Where(x => x.Tarih == istek.Tarih && istek.OgrenciIds.Contains(x.OgrenciId))
        .ToListAsync();

    if (string.IsNullOrWhiteSpace(istek.Durum))
    {
        db.YoklamaKayitlari.RemoveRange(mevcutlar);
    }
    else
    {
        var map = mevcutlar.ToDictionary(x => x.OgrenciId);
        foreach (var id in istek.OgrenciIds)
        {
            if (map.TryGetValue(id, out var kayit))
            {
                kayit.Seans = istek.Seans;
                kayit.Durum = istek.Durum;
            }
            else
            {
                db.YoklamaKayitlari.Add(new YoklamaKayit
                {
                    OgrenciId = id,
                    Seans = istek.Seans,
                    Tarih = istek.Tarih,
                    Durum = istek.Durum
                });
            }
        }
    }

    await db.SaveChangesAsync();
    return Results.Ok();
}).RequireAuthorization();

app.Run();

record LoginIstek(string KullaniciAdi, string Sifre);
record DurumGuncelleDto(string Durum);
record YoklamaIstek(int OgrenciId, string Seans, string Tarih, string? Durum, string? Not);
record TopluYoklamaIstek(List<int> OgrenciIds, string Seans, string Tarih, string? Durum);