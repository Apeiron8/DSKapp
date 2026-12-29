import { useCallback, useEffect, useMemo, useState } from "react";
import "./App.css";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:5226";
const LOGIN_URL = `${API_BASE}/login`;
const OGRENCILER_URL = `${API_BASE}/ogrenciler`;
const YOKLAMALAR_URL = `${API_BASE}/yoklamalar`;

const DURUMLAR = ["Geldi", "Gelmedi", "Mazeretli"];
const KULUP_ADI = "Doğa Spor Kulübü";
const AUTH_KEY = "dsk_jwt_auth_v1";

const SEANSLAR = [
  "Salı 20.00-22.00 Performans",
  "Çarşamba 18.00-20.00 Eğitim",
  "Çarşamba 20.00-22.00 Performans",
  "Perşembe 20.00-22.00",
  "Cuma 18.00-20.00 Eğitim",
  "Cuma 20.00-22.00 Performans",
  "Cumartesi 13.00-15.30 Performans",
  "Cumartesi 15.30-16.30 Altyapı",
  "Pazar 13.00-15.30 Performans",
  "Pazar 15.30-16.30 Altyapı",
];

const ESKI_SEANS_ESLESME = {
  "Pzt-Crs 17:00": "Çarşamba 18.00-20.00 Eğitim",
  "Pzt-Çrş 17:00": "Çarşamba 18.00-20.00 Eğitim",
  "Salı-Perş 18:00": "Perşembe 20.00-22.00",
};

function seansNormalizeEt(grupAdi) {
  if (!grupAdi) return SEANSLAR[0];
  if (ESKI_SEANS_ESLESME[grupAdi]) return ESKI_SEANS_ESLESME[grupAdi];
  const tarihSiz = grupAdi.replace(/\s*\([^)]*\)\s*$/, "").trim();
  if (SEANSLAR.includes(tarihSiz)) return tarihSiz;
  return grupAdi;
}

function isoToDdmmyyyy(isoStr) {
  if (!isoStr || !/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) return isoStr || "";
  const [y, m, d] = isoStr.split("-");
  return `${d}-${m}-${y}`;
}

function tarihKaydir(tarihStr, gunFarki) {
  const [y, m, d] = tarihStr.split("-").map(Number);
  const t = new Date(y, m - 1, d + gunFarki);
  const yy = t.getFullYear();
  const mm = String(t.getMonth() + 1).padStart(2, "0");
  const dd = String(t.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function authOku() {
  try {
    const raw = localStorage.getItem(AUTH_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function durumSinifi(secili, d) {
  if (!secili) return "";
  if (d === "Geldi") return "active-geldi";
  if (d === "Gelmedi") return "active-gelmedi";
  if (d === "Mazeretli") return "active-mazeretli";
  return "";
}

export default function App() {
  const bugunStr = new Date().toLocaleDateString("en-CA"); // yerel tarih, YYYY-AA-GG

  const [auth, setAuth] = useState(() => authOku());
  const [kullaniciAdi, setKullaniciAdi] = useState("");
  const [sifre, setSifre] = useState("");
  const [girisYukleniyor, setGirisYukleniyor] = useState(false);

  const [yoklamaTarihi, setYoklamaTarihi] = useState(bugunStr);
  const [seciliSeans, setSeciliSeans] = useState(SEANSLAR[0]);
  const [kadro, setKadro] = useState([]);
  const [gunlukMap, setGunlukMap] = useState({});
  const [yukleniyor, setYukleniyor] = useState(false);
  const [ad, setAd] = useState("");
  const [durum, setDurum] = useState("");
  const [arama, setArama] = useState("");
  const [eskiSeanslariGoster, setEskiSeanslariGoster] = useState(false);
  const [topluIslemSuruyor, setTopluIslemSuruyor] = useState(false);
  const [hata, setHata] = useState("");
  const [mesaj, setMesaj] = useState("");

  const tarihEtiketi = isoToDdmmyyyy(yoklamaTarihi);
  const isAdmin = auth?.rol === "Admin";

  function geciciMesaj(text) {
    setMesaj(text);
    window.clearTimeout(window.__yoklamaToastTimer);
    window.__yoklamaToastTimer = window.setTimeout(() => setMesaj(""), 2200);
  }

  const cikisYap = useCallback((sebep = "") => {
    localStorage.removeItem(AUTH_KEY);
    setAuth(null);
    setKadro([]);
    setGunlukMap({});
    setHata(sebep);
    setMesaj("");
  }, []);

  const authFetch = useCallback(
    async (url, options = {}) => {
      const headers = {
        ...(options.headers || {}),
        ...(auth?.token ? { Authorization: `Bearer ${auth.token}` } : {}),
      };
      const res = await fetch(url, { ...options, headers });
      if (res.status === 401) {
        cikisYap("Oturum süreniz doldu, lütfen tekrar giriş yapın.");
        throw new Error("Unauthorized");
      }
      return res;
    },
    [auth?.token, cikisYap]
  );

  async function girisYap(e) {
    e.preventDefault();
    if (!kullaniciAdi.trim() || !sifre) return;
    setHata("");
    setGirisYukleniyor(true);

    try {
      const res = await fetch(LOGIN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kullaniciAdi: kullaniciAdi.trim(),
          sifre,
        }),
      });

      if (!res.ok) {
        setHata("Kullanıcı adı veya şifre hatalı.");
        return;
      }

      const data = await res.json();
      localStorage.setItem(AUTH_KEY, JSON.stringify(data));
      setAuth(data);
      setSifre("");
    } catch {
      setHata("API'ye bağlanılamadı. dotnet run (5226) açık mı?");
    } finally {
      setGirisYukleniyor(false);
    }
  }

  const kadroyuYukle = useCallback(async () => {
    if (!auth?.token) return;
    try {
      setHata("");
      const res = await authFetch(OGRENCILER_URL);
      if (!res.ok) throw new Error("Kadro alınamadı");
      const data = await res.json();
      setKadro(data);
    } catch (err) {
      if (err.message !== "Unauthorized") {
        setHata("API'ye bağlanılamadı. dotnet run (5226) açık mı?");
      }
    }
  }, [auth?.token, authFetch]);

  const gunlukYoklamayiYukle = useCallback(
    async (tarih) => {
      if (!auth?.token) return;
      try {
        setYukleniyor(true);
        setHata("");
        const res = await authFetch(
          `${YOKLAMALAR_URL}?tarih=${encodeURIComponent(tarih)}`
        );
        if (!res.ok) throw new Error("Yoklamalar alınamadı");
        const data = await res.json();

        const yeniMap = {};
        for (const kayit of Array.isArray(data) ? data : []) {
          if (DURUMLAR.includes(kayit.durum)) {
            yeniMap[kayit.ogrenciId] = kayit.durum;
          }
        }
        setGunlukMap(yeniMap);
      } catch (err) {
        if (err.message !== "Unauthorized") {
          setGunlukMap({});
          setHata("Tarihli yoklama kayıtları API'den alınamadı.");
        }
      } finally {
        setYukleniyor(false);
      }
    },
    [auth?.token, authFetch]
  );

  useEffect(() => {
    if (auth?.token) {
      kadroyuYukle();
    }
  }, [auth?.token, kadroyuYukle]);

  useEffect(() => {
    if (auth?.token) {
      gunlukYoklamayiYukle(yoklamaTarihi);
    }
  }, [auth?.token, yoklamaTarihi, gunlukYoklamayiYukle]);

  const ekstraSeanslar = useMemo(() => {
    const bilinen = new Set(SEANSLAR);
    const dbGruplari = kadro.map((o) => seansNormalizeEt(o.grup)).filter(Boolean);
    return Array.from(new Set(dbGruplari)).filter((g) => !bilinen.has(g));
  }, [kadro]);

  const secilebilirSeanslar = useMemo(() => {
    return eskiSeanslariGoster ? [...SEANSLAR, ...ekstraSeanslar] : SEANSLAR;
  }, [eskiSeanslariGoster, ekstraSeanslar]);

  const seansOgrencileri = useMemo(() => {
    const liste =
      seciliSeans === "Tümü"
        ? kadro
        : kadro.filter((o) => seansNormalizeEt(o.grup) === seciliSeans);

    return liste.map((o) => {
      const kayitli = gunlukMap[o.id];
      const gunDurum = DURUMLAR.includes(kayitli) ? kayitli : null;
      return {
        ...o,
        grup: seansNormalizeEt(o.grup),
        gunDurum,
      };
    });
  }, [kadro, seciliSeans, gunlukMap]);

  const filtrelenmisOgrenciler = useMemo(() => {
    const q = arama.trim().toLocaleLowerCase("tr-TR");
    if (!q) return seansOgrencileri;
    return seansOgrencileri.filter((o) =>
      String(o.ad ?? "").toLocaleLowerCase("tr-TR").includes(q)
    );
  }, [seansOgrencileri, arama]);

  const ozet = useMemo(() => {
    return {
      toplam: seansOgrencileri.length,
      geldi: seansOgrencileri.filter((o) => o.gunDurum === "Geldi").length,
      gelmedi: seansOgrencileri.filter((o) => o.gunDurum === "Gelmedi").length,
      mazeretli: seansOgrencileri.filter((o) => o.gunDurum === "Mazeretli").length,
      bekleyen: seansOgrencileri.filter((o) => o.gunDurum === null).length,
    };
  }, [seansOgrencileri]);

  async function ekle(e) {
    e.preventDefault();
    if (!ad.trim()) return;
    setHata("");

    const hedefSeans = seciliSeans === "Tümü" ? SEANSLAR[0] : seciliSeans;
    const baslangicDurum = DURUMLAR.includes(durum) ? durum : "Gelmedi";

    try {
      const res = await authFetch(OGRENCILER_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ad: ad.trim(),
          grup: hedefSeans,
          durum: baslangicDurum,
        }),
      });

      if (!res.ok) {
        setHata("Öğrenci kadroya eklenemedi.");
        return;
      }

      const yeniKayit = await res.json();

      if (DURUMLAR.includes(durum) && yeniKayit?.id) {
        await authFetch(YOKLAMALAR_URL, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ogrenciId: yeniKayit.id,
            seans: hedefSeans,
            tarih: yoklamaTarihi,
            durum,
            not: null,
          }),
        });
      }

      setAd("");
      setDurum("");
      geciciMesaj(`${hedefSeans} kadrosuna eklendi.`);
      await kadroyuYukle();
      await gunlukYoklamayiYukle(yoklamaTarihi);
    } catch {
      // 401 zaten cikisYap() çağırır
    }
  }

  async function durumGuncelle(id, yeniDurum) {
    setHata("");
    const ogrenci = seansOgrencileri.find((o) => o.id === id);
    const mevcut = ogrenci?.gunDurum ?? null;
    const hedef = mevcut === yeniDurum ? null : yeniDurum;
    const seansAdi =
      ogrenci?.grup || (seciliSeans === "Tümü" ? SEANSLAR[0] : seciliSeans);

    const oncekiMap = gunlukMap;
    setGunlukMap((prev) => {
      const kopya = { ...prev };
      if (hedef === null) delete kopya[id];
      else kopya[id] = hedef;
      return kopya;
    });

    try {
      const res = await authFetch(YOKLAMALAR_URL, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ogrenciId: id,
          seans: seansAdi,
          tarih: yoklamaTarihi,
          durum: hedef,
          not: null,
        }),
      });

      if (!res.ok) throw new Error("Kaydedilemedi");
      geciciMesaj(
        hedef === null
          ? "Seçim temizlendi (nötr)."
          : `"${hedef}" veritabanına kaydedildi.`
      );
    } catch (err) {
      setGunlukMap(oncekiMap);
      if (err.message !== "Unauthorized") {
        setHata("Yoklama PostgreSQL'e kaydedilemedi.");
      }
    }
  }

  async function topluDurumYap(hedefDurum) {
    if (filtrelenmisOgrenciler.length === 0) return;
    setHata("");
    setTopluIslemSuruyor(true);

    try {
      const seansAdi = seciliSeans === "Tümü" ? SEANSLAR[0] : seciliSeans;
      const res = await authFetch(`${YOKLAMALAR_URL}/toplu`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ogrenciIds: filtrelenmisOgrenciler.map((o) => o.id),
          seans: seansAdi,
          tarih: yoklamaTarihi,
          durum: hedefDurum,
        }),
      });

      if (!res.ok) throw new Error("Toplu işlem başarısız");
      await gunlukYoklamayiYukle(yoklamaTarihi);
      geciciMesaj(
        hedefDurum === null
          ? `${tarihEtiketi} seçimleri temizlendi (nötr).`
          : `${filtrelenmisOgrenciler.length} kişi "${hedefDurum}" kaydedildi.`
      );
    } catch (err) {
      if (err.message !== "Unauthorized") {
        setHata("Toplu işlem sırasında API hatası oluştu.");
      }
    } finally {
      setTopluIslemSuruyor(false);
    }
  }

  async function sil(o) {
    const onay = window.confirm(
      `"${o.ad}" öğrencisini bu seans kadrosundan tamamen silmek istiyor musun?`
    );
    if (!onay) return;

    setHata("");
    try {
      const res = await authFetch(`${OGRENCILER_URL}/${o.id}`, { method: "DELETE" });
      if (res.status === 403) {
        setHata("Öğrenci silme yetkisi sadece Admin rolündedir.");
        return;
      }
      if (!res.ok) {
        setHata("Kayıt silinemedi.");
        return;
      }
      geciciMesaj("Kadrodan silindi.");
      await kadroyuYukle();
      await gunlukYoklamayiYukle(yoklamaTarihi);
    } catch {
      // 401 zaten cikisYap() çağırır
    }
  }

    async function excelPaylas() {
    const satirlar = [
      [`Yoklama Raporu - ${seciliSeans} - Tarih: ${tarihEtiketi}`],
      ["Tarih", "Seans", "ID", "Ad", "Durum"],
      ...filtrelenmisOgrenciler.map((o) => [
        tarihEtiketi,
        o.grup,
        o.id,
        o.ad,
        o.gunDurum ?? "İşaretlenmemiş",
      ]),
    ];

    const csv = satirlar
      .map((r) =>
        r.map((v) => `"${String(v ?? "").replaceAll('"', '""')}"`).join(";")
      )
      .join("\r\n");

    const dosyaAdi = `yoklama-${tarihEtiketi}-${seciliSeans.replaceAll(" ", "_")}.csv`;
    const dosya = new File(["\uFEFF" + csv], dosyaAdi, { type: "text/csv" });

    // Telefonda paylaşım menüsünü aç
    if (navigator.canShare?.({ files: [dosya] })) {
      try {
        await navigator.share({ files: [dosya] });
        return;
      } catch (err) {
        if (err.name === "AbortError") return; // kullanıcı vazgeçti
      }
    }

    // Paylaşım desteklenmiyorsa indir
    const url = URL.createObjectURL(dosya);
    const a = document.createElement("a");
    a.href = url;
    a.download = dosyaAdi;
    a.click();
    URL.revokeObjectURL(url);
    geciciMesaj("CSV indirildi.");
  }

  if (!auth?.token) {
    return (
      <main
        className="dsk-container"
        style={{
          maxWidth: 420,
          marginTop: 72,
          padding: 24,
          background: "var(--surface)",
          border: "1px solid var(--border)",
          borderRadius: 12,
        }}
      >
        <div className="dsk-brand" style={{ marginBottom: 20 }}>
          <img
            src="/kulup-logo.png"
            alt={`${KULUP_ADI} logosu`}
            width={44}
            height={44}
            className="dsk-logo"
          />
          <div>
            <h1 style={{ margin: 0, fontSize: 22 }}>{KULUP_ADI}</h1>
            <div style={{ fontSize: 13, color: "var(--muted)" }}>
              Yoklama Paneli Girişi
            </div>
          </div>
        </div>

        <form
          onSubmit={girisYap}
          style={{ display: "flex", flexDirection: "column", gap: 12 }}
        >
          <input
            className="dsk-input"
            placeholder="Kullanıcı adı (admin / antrenor)"
            value={kullaniciAdi}
            onChange={(e) => setKullaniciAdi(e.target.value)}
            autoComplete="username"
          />
          <input
            className="dsk-input"
            type="password"
            placeholder="Şifre"
            value={sifre}
            onChange={(e) => setSifre(e.target.value)}
            autoComplete="current-password"
          />
          <button
            type="submit"
            disabled={girisYukleniyor}
            className="dsk-btn dsk-btn-green"
            style={{ padding: "10px 14px" }}
          >
            {girisYukleniyor ? "Giriş yapılıyor..." : "Giriş Yap"}
          </button>
        </form>

        {hata && (
          <p style={{ color: "#f87171", fontWeight: 600, marginTop: 12 }}>{hata}</p>
        )}

        <div
          style={{
            marginTop: 16,
            fontSize: 12,
            color: "var(--muted)",
            lineHeight: 1.5,
          }}
        >
          Test hesapları: <b>admin / dsk123</b> (tam yetki) ·{" "}
          <b>antrenor / havuz123</b> (silme hariç)
        </div>
      </main>
    );
  }

  return (
    <main className="dsk-container">
      <div className="dsk-header">
        <div className="dsk-brand">
          <img
            src="/kulup-logo.png"
            alt={`${KULUP_ADI} logosu`}
            width={44}
            height={44}
            className="dsk-logo"
          />
          <div>
            <h1 style={{ margin: 0, fontSize: 26, lineHeight: 1.1 }}>{KULUP_ADI}</h1>
            <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>
              {auth.adSoyad} ({auth.rol}) {yukleniyor ? "• Yükleniyor..." : ""}
            </div>
          </div>
        </div>

        <div className="dsk-actions">
          <button
            type="button"
            className="dsk-btn"
            onClick={() => setYoklamaTarihi((t) => tarihKaydir(t, -1))}
          >
            ← Dün
          </button>
          <input
            type="date"
            className="dsk-input"
            value={yoklamaTarihi}
            onChange={(e) => e.target.value && setYoklamaTarihi(e.target.value)}
          />
          <span style={{ fontSize: 13, fontWeight: 600, opacity: 0.85 }}>
            {tarihEtiketi}
          </span>
          <button
            type="button"
            className="dsk-btn"
            onClick={() => setYoklamaTarihi((t) => tarihKaydir(t, 1))}
          >
            Yarın →
          </button>
          <button type="button" className="dsk-btn" onClick={excelPaylas}>
            Paylaş (Excel)
          </button>
          <button type="button" className="dsk-btn" onClick={() => cikisYap("")}>
            Çıkış Yap
          </button>
        </div>
      </div>

      {/* Tek seans seçimi */}
      <div className="dsk-row-bar">
        <label
          style={{ display: "flex", gap: 8, alignItems: "center", flex: 1, minWidth: 260 }}
        >
          <span style={{ fontWeight: 600 }}>Seans:</span>
          <select
            className="dsk-select"
            value={seciliSeans}
            onChange={(e) => setSeciliSeans(e.target.value)}
            style={{ flex: 1 }}
          >
            <option value="Tümü">Tümü (Tüm Kadro)</option>
            {secilebilirSeanslar.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>

        {ekstraSeanslar.length > 0 && (
          <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}>
            <input
              type="checkbox"
              checked={eskiSeanslariGoster}
              onChange={(e) => setEskiSeanslariGoster(e.target.checked)}
            />
            Eski seans isimlerini göster
          </label>
        )}
      </div>

      {/* Özet ve toplu yoklama */}
      <div className="dsk-row-bar">
        <div className="dsk-badges">
          <span className="dsk-badge" style={{ background: "#334155" }}>
            Kadro: {ozet.toplam}
          </span>
          <span className="dsk-badge" style={{ background: "#475569" }}>
            Bekleyen: {ozet.bekleyen}
          </span>
          <span className="dsk-badge" style={{ background: "var(--green)" }}>
            Geldi: {ozet.geldi}
          </span>
          <span className="dsk-badge" style={{ background: "var(--red)" }}>
            Gelmedi: {ozet.gelmedi}
          </span>
          <span className="dsk-badge" style={{ background: "var(--amber)" }}>
            Mazeretli: {ozet.mazeretli}
          </span>
        </div>

        <div className="dsk-actions">
          <button
            type="button"
            disabled={topluIslemSuruyor || filtrelenmisOgrenciler.length === 0}
            onClick={() => topluDurumYap("Geldi")}
            className="dsk-btn dsk-btn-green"
          >
            Tümünü Geldi Yap
          </button>
          <button
            type="button"
            disabled={topluIslemSuruyor || filtrelenmisOgrenciler.length === 0}
            onClick={() => topluDurumYap(null)}
            className="dsk-btn"
          >
            Seçimleri Temizle
          </button>
        </div>
      </div>

      {/* Kadroya öğrenci ekleme + arama */}
      <div className="dsk-row-bar">
        <form onSubmit={ekle} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input
            className="dsk-input"
            placeholder="Kadroya Ad Soyad ekle"
            value={ad}
            onChange={(e) => setAd(e.target.value)}
            style={{ minWidth: 220 }}
          />
          <select
            className="dsk-select"
            value={durum}
            onChange={(e) => setDurum(e.target.value)}
          >
            <option value="">Durum (Seçilmedi)</option>
            {DURUMLAR.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <button type="submit" className="dsk-btn">
            Kadroya Ekle
          </button>
        </form>

        <input
          className="dsk-input"
          placeholder="İsimle ara..."
          value={arama}
          onChange={(e) => setArama(e.target.value)}
          style={{ minWidth: 200 }}
        />
      </div>

      {hata && <p style={{ color: "#f87171", fontWeight: 600 }}>{hata}</p>}
      {mesaj && <p style={{ color: "#4ade80", fontWeight: 600 }}>{mesaj}</p>}

      {/* Masaüstü Tablo Görünümü */}
      <div className="dsk-table-wrap">
        <table className="dsk-table">
          <thead>
            <tr>
              <th align="left">Öğrenci</th>
              <th align="left">Seans</th>
              <th align="left">Yoklama ({tarihEtiketi})</th>
              {isAdmin && <th align="center">Sil</th>}
            </tr>
          </thead>
          <tbody>
            {filtrelenmisOgrenciler.length === 0 ? (
              <tr>
                <td colSpan={isAdmin ? 4 : 3} align="center" style={{ color: "var(--muted)" }}>
                  {arama.trim()
                    ? "Aramayla eşleşen öğrenci yok."
                    : "Bu seansın kadrosunda henüz öğrenci yok. Yukarıdan bir kez ekle."}
                </td>
              </tr>
            ) : (
              filtrelenmisOgrenciler.map((o) => (
                <tr key={o.id}>
                  <td>{o.ad}</td>
                  <td>{o.grup}</td>
                  <td>
                    <div
                      style={{
                        display: "flex",
                        gap: 6,
                        flexWrap: "wrap",
                        alignItems: "center",
                      }}
                    >
                      {DURUMLAR.map((d) => {
                        const secili = o.gunDurum === d;
                        return (
                          <button
                            key={d}
                            type="button"
                            onClick={() => durumGuncelle(o.id, d)}
                            className={`dsk-status-btn ${durumSinifi(secili, d)}`}
                            style={{ padding: "6px 12px" }}
                          >
                            {d}
                          </button>
                        );
                      })}
                      {o.gunDurum === null && (
                        <span style={{ fontSize: 12, color: "var(--muted)" }}>
                          İşaretlenmedi
                        </span>
                      )}
                    </div>
                  </td>
                  {isAdmin && (
                    <td align="center">
                      <button type="button" onClick={() => sil(o)} className="dsk-btn">
                        Sil
                      </button>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Mobil Kart Görünümü (720px altında aktif) */}
      <div className="dsk-cards">
        {filtrelenmisOgrenciler.length === 0 ? (
          <div
            className="dsk-card"
            style={{ textAlign: "center", color: "var(--muted)" }}
          >
            {arama.trim()
              ? "Aramayla eşleşen öğrenci yok."
              : "Bu seansın kadrosunda henüz öğrenci yok. Yukarıdan bir kez ekle."}
          </div>
        ) : (
          filtrelenmisOgrenciler.map((o) => (
            <div key={o.id} className="dsk-card">
              <div className="dsk-card-top">
                <div>
                  <div className="dsk-card-name">{o.ad}</div>
                  <div className="dsk-card-group">{o.grup}</div>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => sil(o)}
                    className="dsk-btn"
                    style={{ padding: "6px 10px", fontSize: 13 }}
                  >
                    Sil
                  </button>
                )}
              </div>

              <div className="dsk-status-group">
                {DURUMLAR.map((d) => {
                  const secili = o.gunDurum === d;
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => durumGuncelle(o.id, d)}
                      className={`dsk-status-btn ${durumSinifi(secili, d)}`}
                    >
                      {d}
                    </button>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>
    </main>
  );
}