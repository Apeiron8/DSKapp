# DSKapp — Doğa Spor Kulübü Yoklama Takip Sistemi

Spor kulübü antrenörlerinin havuz başında mobil veya masaüstü cihazlardan hızlı, güvenli ve gerçek zamanlı yoklama alabilmesi için geliştirilmiş **Full-Stack** web uygulaması.

## 🚀 Öne Çıkan Özellikler
- **JWT Kimlik Doğrulama & Rol Bazlı Yetkilendirme:** `Admin` (tam yetki, öğrenci silme dahil) ve `Antrenor` (kadro görüntüleme, öğrenci ekleme, yoklama alma) rolleri.
- **Gerçek Zamanlı Veritabanı Entegrasyonu:** Tüm öğrenci ve tarih bazlı yoklama kayıtları **PostgreSQL** üzerinde kalıcı olarak saklanır.
- **Toplu Yoklama İşlemleri:** Tek tıkla *"Tümünü Geldi Yap"* veya *"Seçimleri Temizle"* (nötr durum).
- **Mobil Öncelikli (Responsive) Arayüz:** Masaüstünde tablo, `720px` altındaki mobil ekranlarda büyük dokunma alanlı kart görünümü.
- **CSV / Excel Dışa Aktarım:** Seçili tarih ve seansın yoklama raporu tek tıkla UTF-8 CSV olarak indirilebilir.

## 🛠️ Teknoloji Yığını
- **Backend:** ASP.NET Core 10 Web API (Minimal API), Entity Framework Core, JWT Bearer Auth
- **Veritabanı:** PostgreSQL 16 (Docker Compose ile)
- **Frontend:** React (Vite), Responsive CSS

## ⚙️ Kurulum ve Çalıştırma

### 1. Veritabanını Başlat (Docker)
Proje ana dizininde PostgreSQL konteynerini ayağa kaldırın:
```bash
docker compose up -d