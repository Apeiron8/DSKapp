using Microsoft.EntityFrameworkCore;

public class KulupDbContext : DbContext
{
    public KulupDbContext(DbContextOptions<KulupDbContext> options) : base(options) { }

    public DbSet<Ogrenci> Ogrenciler => Set<Ogrenci>();
    public DbSet<YoklamaKayit> YoklamaKayitlari => Set<YoklamaKayit>();
}