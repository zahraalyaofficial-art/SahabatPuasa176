/* =========================================================
   SAHABAT PUASA — script.js
   Vanilla JavaScript, tanpa framework.
   ========================================================= */
(function () {
  "use strict";

  /* =======================================================
     1. UTILITAS DASAR
     ======================================================= */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const pad = (n) => String(n).padStart(2, "0");

  /** Kunci tanggal lokal "YYYY-MM-DD" */
  const toKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  /** Ubah "YYYY-MM-DD" menjadi Date lokal (pukul 12 siang agar aman dari pergeseran zona waktu) */
  function fromKey(key) {
    if (typeof key !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
    const [y, m, d] = key.split("-").map(Number);
    const date = new Date(y, m - 1, d, 12, 0, 0);
    if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
    return date;
  }

  function startOfDay(d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0);
  }

  function addDays(d, n) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12, 0, 0);
  }

  function escapeHTML(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  const genId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  const WEEKDAYS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

  const fmtLong = new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const fmtShort = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" });
  const fmtMonth = new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric" });

  /** Ikon Lucide (dimuat dari CDN). Jika gagal dimuat, situs tetap berfungsi tanpa ikon. */
  function refreshIcons() {
    try {
      if (window.lucide && typeof window.lucide.createIcons === "function") {
        window.lucide.createIcons();
      }
    } catch (err) {
      console.warn("Ikon tidak dapat dimuat:", err);
    }
  }

  /* =======================================================
     2. PENYIMPANAN LOKAL (localStorage) DENGAN PENANGANAN ERROR
     ======================================================= */
  const Store = (() => {
    const PREFIX = "sahabatPuasa_";
    let available = true;
    const memory = {};

    try {
      const testKey = PREFIX + "__test";
      window.localStorage.setItem(testKey, "1");
      window.localStorage.removeItem(testKey);
    } catch (err) {
      available = false;
    }

    function get(key, fallback) {
      try {
        const raw = available ? window.localStorage.getItem(PREFIX + key) : memory[key];
        if (raw === null || raw === undefined) return fallback;
        return JSON.parse(raw);
      } catch (err) {
        console.warn("Gagal membaca data:", key, err);
        return fallback;
      }
    }

    function set(key, value) {
      const raw = JSON.stringify(value);
      try {
        if (available) window.localStorage.setItem(PREFIX + key, raw);
        else memory[key] = raw;
        return true;
      } catch (err) {
        console.warn("Gagal menyimpan data:", key, err);
        memory[key] = raw;
        toast("Penyimpanan perangkat penuh atau diblokir. Data hanya tersimpan sementara.", "error");
        return false;
      }
    }

    function remove(key) {
      try {
        if (available) window.localStorage.removeItem(PREFIX + key);
      } catch (err) {
        console.warn("Gagal menghapus data:", key, err);
      }
      delete memory[key];
    }

    return { get, set, remove, isAvailable: () => available };
  })();

  /* =======================================================
     3. TOAST, SALIN, DAN BAGIKAN
     ======================================================= */
  function toast(message, type = "info") {
    const stack = $("#toastStack");
    if (!stack) return;
    const el = document.createElement("div");
    el.className = "toast" + (type === "error" ? " is-error" : "");
    el.setAttribute("role", type === "error" ? "alert" : "status");
    el.innerHTML = `<i data-lucide="${type === "error" ? "alert-circle" : "bell"}"></i><span>${escapeHTML(message)}</span>`;
    stack.appendChild(el);
    refreshIcons();
    setTimeout(() => {
      el.classList.add("is-leaving");
      setTimeout(() => el.remove(), 350);
    }, 4200);
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        toast("Teks berhasil disalin.");
        return true;
      }
    } catch (err) {
      /* lanjut ke metode cadangan */
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      if (ok) {
        toast("Teks berhasil disalin.");
        return true;
      }
    } catch (err) {
      /* abaikan */
    }
    toast("Browser tidak mengizinkan menyalin otomatis. Silakan salin teks secara manual.", "error");
    return false;
  }

  async function shareText(text) {
    if (navigator.share) {
      try {
        await navigator.share({ title: "Sahabat Puasa", text });
        return;
      } catch (err) {
        if (err && err.name === "AbortError") return;
      }
    }
    const ok = await copyText(text);
    if (ok) toast("Fitur bagikan tidak tersedia, teks sudah disalin untuk dibagikan.");
  }

  /* =======================================================
     4. MESIN KALENDER HIJRIAH
     -------------------------------------------------------
     Sumber perhitungan (tanpa API eksternal, berjalan offline):
     a) Utama: kalender "islamic-umalqura" bawaan browser (Intl API,
        data ICU/CLDR). Umm al-Qura adalah kalender resmi Arab Saudi.
     b) Cadangan: "islamic-civil" bawaan browser.
     c) Cadangan terakhir: algoritma Hijriah tabular (aritmetika).
     Penetapan awal bulan di Indonesia oleh Kementerian Agama RI
     melalui sidang isbat (rukyat & imkanur rukyat) dapat berbeda
     ±1 hari, sehingga pengguna dapat mengatur penyesuaian manual.
     ======================================================= */
  const Hijri = (() => {
    const MONTHS = [
      "Muharram",
      "Safar",
      "Rabiul Awal",
      "Rabiul Akhir",
      "Jumadil Awal",
      "Jumadil Akhir",
      "Rajab",
      "Sya'ban",
      "Ramadan",
      "Syawal",
      "Dzulqa'dah",
      "Dzulhijjah",
    ];
    const METHOD_LABEL = {
      "islamic-umalqura": "Umm al-Qura (kalender bawaan browser)",
      "islamic-civil": "Hijriah Sipil/Tabular (kalender bawaan browser)",
      tabular: "Algoritma Hijriah tabular (perhitungan cadangan)",
    };

    let formatter = null;
    let method = "tabular";

    for (const cal of ["islamic-umalqura", "islamic-civil"]) {
      try {
        const f = new Intl.DateTimeFormat(`en-US-u-ca-${cal}-nu-latn`, {
          day: "numeric",
          month: "numeric",
          year: "numeric",
          timeZone: "UTC",
        });
        if (f.resolvedOptions().calendar === cal) {
          const test = f.formatToParts(new Date(Date.UTC(2025, 0, 1, 12)));
          if (test.some((p) => p.type === "month")) {
            formatter = f;
            method = cal;
            break;
          }
        }
      } catch (err) {
        /* kalender tidak didukung, coba berikutnya */
      }
    }

    let offset = Number(Store.get("hijriOffset", 0));
    if (!Number.isInteger(offset) || offset < -2 || offset > 2) offset = 0;

    function islamicToJD(y, m, d) {
      return d + Math.ceil(29.5 * (m - 1)) + (y - 1) * 354 + Math.floor((3 + 11 * y) / 30) + 1948439.5 - 1;
    }

    function gregorianToJD(y, m, d) {
      if (m < 3) {
        y -= 1;
        m += 12;
      }
      const a = Math.floor(y / 100);
      const b = 2 - a + Math.floor(a / 4);
      return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + b - 1524.5;
    }

    function tabular(utcDate) {
      const jd = Math.floor(gregorianToJD(utcDate.getUTCFullYear(), utcDate.getUTCMonth() + 1, utcDate.getUTCDate())) + 0.5;
      const year = Math.floor((30 * (jd - 1948439.5) + 10646) / 10631);
      const month = Math.min(12, Math.ceil((jd - (29 + islamicToJD(year, 1, 1))) / 29.5) + 1);
      const day = jd - islamicToJD(year, month, 1) + 1;
      return { year, month, day: Math.round(day) };
    }

    const cache = new Map();

    function convert(date) {
      const key = toKey(date) + "|" + offset;
      if (cache.has(key)) return cache.get(key);
      const utc = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate() + offset, 12));
      let result;
      if (formatter) {
        try {
          const parts = formatter.formatToParts(utc);
          const get = (type) => parseInt((parts.find((p) => p.type === type) || {}).value, 10);
          result = { year: get("year"), month: get("month"), day: get("day") };
          if ([result.year, result.month, result.day].some((v) => !Number.isFinite(v))) result = tabular(utc);
        } catch (err) {
          result = tabular(utc);
        }
      } else {
        result = tabular(utc);
      }
      result.monthName = MONTHS[result.month - 1];
      cache.set(key, result);
      return result;
    }

    function format(h) {
      return `${h.day} ${h.monthName} ${h.year} H`;
    }

    function setOffset(value) {
      const v = Number(value);
      if (!Number.isInteger(v) || v < -2 || v > 2) return false;
      offset = v;
      cache.clear();
      Store.set("hijriOffset", v);
      return true;
    }

    return {
      convert,
      format,
      setOffset,
      getOffset: () => offset,
      methodLabel: () => METHOD_LABEL[method],
      MONTHS,
    };
  })();

  /* =======================================================
     5. DATA & ATURAN JENIS PUASA
     ======================================================= */
  const FASTS = {
    ramadan: {
      name: "Puasa Ramadan",
      hukum: "Wajib",
      type: "wajib",
      desc: "Puasa wajib selama bulan Ramadan bagi setiap muslim yang memenuhi syarat (QS. Al-Baqarah: 183–185).",
      fadhilah: "Siapa berpuasa Ramadan karena iman dan mengharap pahala, diampuni dosanya yang telah lalu (HR. Bukhari no. 38, Muslim no. 760).",
    },
    qadha: {
      name: "Jadwal Puasa Qadha (catatan Anda)",
      hukum: "Wajib (mengganti puasa Ramadan)",
      type: "wajib",
      desc: "Tanggal ini Anda jadwalkan untuk mengganti puasa Ramadan yang ditinggalkan (QS. Al-Baqarah: 184).",
      fadhilah: "Menunaikan kewajiban yang tertunda dan membebaskan diri dari tanggungan.",
    },
    senin: {
      name: "Puasa Senin",
      hukum: "Sunnah",
      type: "sunnah",
      desc: "Rasulullah SAW ditanya tentang puasa hari Senin, beliau menjawab: itu hari aku dilahirkan dan hari aku diutus (HR. Muslim no. 1162).",
      fadhilah: "Amal-amal diperlihatkan pada hari Senin dan Kamis (HR. At-Tirmidzi no. 747).",
    },
    kamis: {
      name: "Puasa Kamis",
      hukum: "Sunnah",
      type: "sunnah",
      desc: "Puasa sunnah yang biasa dilakukan Rasulullah SAW bersama hari Senin.",
      fadhilah: "Rasulullah SAW suka amalnya diperlihatkan ketika beliau berpuasa (HR. At-Tirmidzi no. 747).",
    },
    bidh: {
      name: "Puasa Ayyamul Bidh",
      hukum: "Sunnah",
      type: "sunnah",
      desc: "Puasa pada tanggal 13, 14, dan 15 setiap bulan Hijriah (HR. At-Tirmidzi no. 761; An-Nasa'i no. 2424).",
      fadhilah: "Puasa tiga hari setiap bulan seperti puasa sepanjang tahun (HR. Bukhari no. 1979, Muslim no. 1159).",
    },
    arafah: {
      name: "Puasa Arafah",
      hukum: "Sunnah muakkadah (bagi yang tidak berhaji)",
      type: "sunnah",
      desc: "Puasa pada 9 Dzulhijjah, ketika jamaah haji wukuf di Arafah.",
      fadhilah: "Diharapkan menghapus dosa setahun sebelumnya dan setahun sesudahnya (HR. Muslim no. 1162).",
    },
    dzulhijjah: {
      name: "Puasa Awal Dzulhijjah",
      hukum: "Sunnah",
      type: "sunnah",
      desc: "Berpuasa pada hari-hari 1–8 Dzulhijjah (bersama 9 Dzulhijjah/Arafah), termasuk amal saleh pada sepuluh hari pertama Dzulhijjah.",
      fadhilah: "Tidak ada hari yang amal saleh di dalamnya lebih dicintai Allah daripada sepuluh hari ini (HR. Bukhari no. 969).",
    },
    asyura: {
      name: "Puasa Asyura",
      hukum: "Sunnah",
      type: "sunnah",
      desc: "Puasa pada 10 Muharram. Dianjurkan juga berpuasa pada 9 Muharram (Tasu'a).",
      fadhilah: "Diharapkan menghapus dosa setahun sebelumnya (HR. Muslim no. 1162).",
    },
    tasua: {
      name: "Puasa Tasu'a",
      hukum: "Sunnah",
      type: "sunnah",
      desc: "Puasa pada 9 Muharram, mendampingi puasa Asyura (HR. Muslim no. 1134).",
      fadhilah: "Mengikuti keinginan Rasulullah SAW untuk berpuasa pada hari kesembilan.",
    },
    syawal: {
      name: "Kesempatan Puasa 6 Hari Syawal",
      hukum: "Sunnah",
      type: "sunnah",
      desc: "Enam hari puasa di bulan Syawal (setelah 1 Syawal), boleh berurutan atau terpisah.",
      fadhilah: "Siapa berpuasa Ramadan lalu mengikutinya dengan enam hari Syawal, seperti berpuasa setahun (HR. Muslim no. 1164).",
    },
    idulfitri: {
      name: "Hari Raya Idulfitri (1 Syawal)",
      hukum: "Haram berpuasa",
      type: "haram",
      desc: "Rasulullah SAW melarang puasa pada hari Idulfitri dan Iduladha (HR. Bukhari no. 1990, Muslim no. 1137).",
      fadhilah: "Hari untuk bergembira, bersilaturahmi, dan bersyukur.",
    },
    iduladha: {
      name: "Hari Raya Iduladha (10 Dzulhijjah)",
      hukum: "Haram berpuasa",
      type: "haram",
      desc: "Hari raya kurban; berpuasa pada hari ini dilarang (HR. Bukhari no. 1990, Muslim no. 1137).",
      fadhilah: "Hari menyembelih kurban dan berbagi dengan sesama.",
    },
    tasyrik: {
      name: "Hari Tasyrik (11–13 Dzulhijjah)",
      hukum: "Haram berpuasa (menurut jumhur ulama)",
      type: "haram",
      desc: "Hari-hari tasyrik adalah hari makan, minum, dan berzikir kepada Allah (HR. Muslim no. 1141).",
      fadhilah: "Perbanyak takbir, zikir, dan menikmati rezeki yang halal.",
    },
  };

  /** Mengembalikan informasi puasa untuk tanggal tertentu */
  function getFastingInfo(date) {
    const h = Hijri.convert(date);
    const wd = date.getDay();
    const key = toKey(date);
    const items = [];
    const notes = [];
    let category = "biasa";

    if (h.month === 10 && h.day === 1) items.push(FASTS.idulfitri);
    else if (h.month === 12 && h.day === 10) items.push(FASTS.iduladha);
    else if (h.month === 12 && h.day >= 11 && h.day <= 13) items.push(FASTS.tasyrik);

    if (items.length) {
      category = "haram";
      return { date, h, wd, key, items, notes, category };
    }

    if (h.month === 9) {
      items.push(FASTS.ramadan);
      category = "wajib";
      return { date, h, wd, key, items, notes, category };
    }

    const isQadha = Qadha.isScheduled(key);
    if (isQadha) items.push(FASTS.qadha);

    if (wd === 1) items.push(FASTS.senin);
    if (wd === 4) items.push(FASTS.kamis);
    if (h.day >= 13 && h.day <= 15) items.push(FASTS.bidh);
    if (h.month === 12 && h.day === 9) items.push(FASTS.arafah);
    else if (h.month === 12 && h.day <= 8) items.push(FASTS.dzulhijjah);
    if (h.month === 1 && h.day === 9) items.push(FASTS.tasua);
    if (h.month === 1 && h.day === 10) items.push(FASTS.asyura);
    if (h.month === 10 && h.day >= 2) items.push(FASTS.syawal);

    const sunnahCount = items.filter((i) => i.type === "sunnah").length;

    if (wd === 5) {
      if (sunnahCount === 0 && !isQadha) {
        notes.push(
          "Hari Jumat: makruh mengkhususkan puasa sunnah hanya pada hari Jumat tanpa berpuasa sehari sebelum atau sesudahnya (HR. Bukhari no. 1985, Muslim no. 1144). Tidak makruh jika bertepatan dengan kebiasaan puasa atau sebab lain seperti qadha, Arafah, atau Asyura."
        );
      } else {
        notes.push("Hari Jumat ini bertepatan dengan sebab puasa lain, sehingga tidak termasuk mengkhususkan hari Jumat.");
      }
    }

    if (isQadha && sunnahCount > 0) category = "multi";
    else if (isQadha) category = "wajib";
    else if (sunnahCount >= 2) category = "multi";
    else if (sunnahCount === 1) category = "sunnah";

    return { date, h, wd, key, items, notes, category };
  }

  const CATEGORY_LABEL = {
    haram: "Diharamkan berpuasa",
    wajib: "Puasa wajib / qadha",
    sunnah: "Puasa sunnah",
    multi: "Beberapa puasa bertepatan",
    biasa: "Hari biasa",
  };

  const CATEGORY_COLOR = {
    haram: "var(--cal-haram)",
    wajib: "var(--cal-wajib)",
    sunnah: "var(--cal-sunnah)",
    multi: "var(--cal-multi)",
    biasa: "var(--sage)",
  };

  /* =======================================================
     6. ROUTER (NAVIGASI ANTAR HALAMAN)
     ======================================================= */
  const Router = (() => {
    const pages = $$(".page");
    const links = $$("[data-route]");
    const validRoutes = pages.map((p) => p.id);
    const menu = $("#navMenu");
    const toggle = $("#navToggle");

    function closeMenu() {
      menu.classList.remove("is-open");
      toggle.setAttribute("aria-expanded", "false");
      toggle.setAttribute("aria-label", "Buka menu navigasi");
    }

    function openMenu() {
      menu.classList.add("is-open");
      toggle.setAttribute("aria-expanded", "true");
      toggle.setAttribute("aria-label", "Tutup menu navigasi");
    }

    function show(route, focus) {
      const target = validRoutes.includes(route) ? route : "beranda";
      $$("dialog[open]").forEach((d) => (typeof d.close === "function" ? d.close() : d.removeAttribute("open")));
      pages.forEach((p) => p.classList.toggle("is-active", p.id === target));
      $$(".nav-link").forEach((l) => {
        const active = l.dataset.route === target;
        l.classList.toggle("is-active", active);
        if (active) l.setAttribute("aria-current", "page");
        else l.removeAttribute("aria-current");
      });
      closeMenu();
      window.scrollTo({ top: 0, behavior: "auto" });
      if (focus) {
        const heading = $(`#${target} h1`);
        if (heading) {
          heading.setAttribute("tabindex", "-1");
          heading.focus({ preventScroll: true });
        }
      }
      const titles = {
        beranda: "Beranda",
        mengenal: "Mengenal Puasa",
        jenis: "Jenis-Jenis Puasa",
        kalender: "Kalender Puasa",
        catatan: "Catatan Puasa & Qadha",
        dalil: "Al-Qur'an & Hadis",
        niat: "Niat & Doa",
        sunnah: "Sunnah & Tips",
        motivasi: "Motivasi Harian",
        kuis: "Kuis & FAQ",
        pengingat: "Pengingat",
      };
      document.title = `${titles[target] || "Beranda"} — Sahabat Puasa`;
    }

    function current() {
      return (window.location.hash || "#beranda").slice(1);
    }

    function go(route) {
      if (current() === route) show(route, true);
      else window.location.hash = route;
    }

    function init() {
      links.forEach((link) => {
        link.addEventListener("click", (e) => {
          e.preventDefault();
          go(link.dataset.route);
        });
      });
      toggle.addEventListener("click", () => {
        if (menu.classList.contains("is-open")) closeMenu();
        else openMenu();
      });
      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && menu.classList.contains("is-open")) {
          closeMenu();
          toggle.focus();
        }
      });
      window.addEventListener("hashchange", () => show(current(), true));
      show(current(), false);
    }

    return { init, go };
  })();

  /* =======================================================
     7. BERANDA
     ======================================================= */
  const Home = (() => {
    let countdownTimer = null;
    let target = null;

    function findNextRamadan(from) {
      for (let i = 0; i <= 400; i++) {
        const d = addDays(from, i);
        const h = Hijri.convert(d);
        if (h.month === 9 && h.day === 1) return d;
      }
      return null;
    }

    function tickCountdown() {
      const box = $("#countdownBox");
      if (!target || !box) return;
      const diff = target.getTime() - Date.now();
      if (diff <= 0) {
        render();
        return;
      }
      const days = Math.floor(diff / 86400000);
      const hours = Math.floor((diff % 86400000) / 3600000);
      const mins = Math.floor((diff % 3600000) / 60000);
      const secs = Math.floor((diff % 60000) / 1000);
      $("#cdDays").textContent = days;
      $("#cdHours").textContent = pad(hours);
      $("#cdMins").textContent = pad(mins);
      $("#cdSecs").textContent = pad(secs);
    }

    function render() {
      const today = startOfDay(new Date());
      const info = getFastingInfo(today);

      $("#todayGregorian").textContent = fmtLong.format(today);
      $("#todayHijri").textContent = Hijri.format(info.h);
      $("#todayHijriMethod").textContent = "Metode: " + Hijri.methodLabel() + (Hijri.getOffset() ? `, penyesuaian ${Hijri.getOffset() > 0 ? "+" : ""}${Hijri.getOffset()} hari` : "");

      const fastBox = $("#todayFasting");
      if (info.items.length) {
        fastBox.innerHTML = info.items
          .map((it) => `<span class="badge badge-${it.type === "haram" ? "haram" : it.type}">${escapeHTML(it.name)}</span>`)
          .join(" ");
      } else {
        fastBox.innerHTML = `<span class="badge">Hari biasa</span>`;
      }
      $("#todayFastingDesc").textContent = info.items.length
        ? info.items[0].desc
        : info.notes[0] || "Tidak ada puasa khusus hari ini. Anda tetap boleh berpuasa sunnah mutlak atau mengganti utang puasa.";

      if (info.h.month === 9) {
        target = null;
        $("#countdownTitle").textContent = `Ramadan ${info.h.year} H sedang berlangsung`;
        $("#countdownBox").hidden = true;
        $("#countdownNote").textContent = `Hari ini adalah hari ke-${info.h.day} Ramadan (estimasi kalender). Semoga ibadah kita diterima.`;
      } else {
        const start = findNextRamadan(today);
        $("#countdownBox").hidden = false;
        if (start) {
          target = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 0, 0, 0);
          const h = Hijri.convert(start);
          $("#countdownTitle").textContent = `Menuju Ramadan ${h.year} H`;
          $("#countdownNote").textContent = `Perkiraan 1 Ramadan: ${fmtLong.format(start)}. Tanggal pasti mengikuti keputusan sidang isbat.`;
        } else {
          target = null;
          $("#countdownNote").textContent = "Tanggal Ramadan berikutnya belum dapat dihitung.";
        }
      }
      tickCountdown();
      if (!countdownTimer) countdownTimer = setInterval(tickCountdown, 1000);

      const m = Motivation.todayQuote();
      $("#homeMotivation").textContent = m;
    }

    function init() {
      $("#homeCopyMotivation").addEventListener("click", () => copyText($("#homeMotivation").textContent));
      render();
    }

    return { init, render };
  })();

  /* =======================================================
     8. KALENDER PUASA
     ======================================================= */
  const Calendar = (() => {
    const now = new Date();
    let viewYear = now.getFullYear();
    let viewMonth = now.getMonth();
    let selectedInfo = null;

    function tagText(info) {
      if (info.category === "biasa") return "";
      if (info.items.length > 1) return info.items.length + " puasa";
      return info.items[0].name.replace("Puasa ", "").replace(/\s*\(.*\)/, "");
    }

    function render() {
      const grid = $("#calGrid");
      const first = new Date(viewYear, viewMonth, 1, 12);
      const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
      const last = new Date(viewYear, viewMonth, daysInMonth, 12);
      const todayKey = toKey(new Date());

      const hFirst = Hijri.convert(first);
      const hLast = Hijri.convert(last);
      $("#calMonthTitle").textContent = fmtMonth.format(first);
      $("#calHijriTitle").textContent =
        hFirst.month === hLast.month
          ? `${hFirst.monthName} ${hFirst.year} H`
          : `${hFirst.monthName}${hFirst.year !== hLast.year ? " " + hFirst.year + " H" : ""} – ${hLast.monthName} ${hLast.year} H`;

      const frag = document.createDocumentFragment();
      for (let i = 0; i < first.getDay(); i++) {
        const empty = document.createElement("div");
        empty.className = "cal-day is-empty";
        empty.setAttribute("aria-hidden", "true");
        frag.appendChild(empty);
      }

      const events = [];
      for (let d = 1; d <= daysInMonth; d++) {
        const date = new Date(viewYear, viewMonth, d, 12);
        const info = getFastingInfo(date);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `cal-day cat-${info.category}` + (info.key === todayKey ? " is-today" : "");
        btn.dataset.key = info.key;
        const label = `${WEEKDAYS[info.wd]}, ${d} ${fmtMonth.format(date)}, ${Hijri.format(info.h)}. ${CATEGORY_LABEL[info.category]}${
          info.items.length ? ": " + info.items.map((i) => i.name).join(", ") : ""
        }`;
        btn.setAttribute("aria-label", label);
        btn.innerHTML = `<span class="g">${d}</span><span class="tag">${escapeHTML(tagText(info))}</span><span class="h">${info.h.day}</span>`;
        frag.appendChild(btn);

        if (info.category !== "biasa") {
          const important = info.items.filter((i) => i !== FASTS.senin && i !== FASTS.kamis && i !== FASTS.syawal && i !== FASTS.ramadan);
          const isRamadanStart = info.h.month === 9 && info.h.day === 1;
          const isSyawalStart = info.h.month === 10 && info.h.day === 2;
          if (important.length || isRamadanStart || isSyawalStart) {
            const names = important.map((i) => i.name);
            if (isRamadanStart) names.unshift("Awal Ramadan (perkiraan)");
            if (isSyawalStart) names.push("Mulai kesempatan 6 hari Syawal");
            events.push({ date, info, names });
          }
        }
      }
      grid.innerHTML = "";
      grid.appendChild(frag);

      const list = $("#calEvents");
      if (events.length) {
        list.innerHTML = events
          .map(
            (e) => `<li><span class="dot" style="background:${CATEGORY_COLOR[e.info.category]}"></span><div><strong>${escapeHTML(
              e.names.join(" · ")
            )}</strong>${WEEKDAYS[e.info.wd]}, ${fmtShort.format(e.date)} · ${escapeHTML(Hijri.format(e.info.h))}</div></li>`
          )
          .join("");
      } else {
        list.innerHTML = `<li class="empty">Hanya puasa Senin–Kamis pada bulan ini.</li>`;
      }
      $("#hijriMethodInfo").textContent = Hijri.methodLabel();
    }

    function openDay(key) {
      const date = fromKey(key);
      if (!date) return;
      const info = getFastingInfo(date);
      selectedInfo = info;

      $("#dayModalTitle").textContent = `${WEEKDAYS[info.wd]}, ${fmtShort.format(date)}`;
      $("#dayModalHijri").textContent = Hijri.format(info.h) + " (estimasi)";

      const body = $("#dayModalBody");
      let html = `<dl class="meta-list">
        <div><dt>Masehi</dt><dd>${escapeHTML(fmtLong.format(date))}</dd></div>
        <div><dt>Hijriah</dt><dd>${escapeHTML(Hijri.format(info.h))}</dd></div>
        <div><dt>Hari</dt><dd>${WEEKDAYS[info.wd]}</dd></div>
        <div><dt>Status</dt><dd>${escapeHTML(CATEGORY_LABEL[info.category])}</dd></div>
      </dl>`;

      if (info.items.length) {
        html += info.items
          .map(
            (it) => `<article class="fast-item">
              <div class="card-top"><h3>${escapeHTML(it.name)}</h3><span class="badge badge-${it.type === "haram" ? "haram" : it.type}">${escapeHTML(it.hukum)}</span></div>
              <p>${escapeHTML(it.desc)}</p>
              <p class="fadhilah"><strong>Keutamaan:</strong> ${escapeHTML(it.fadhilah)}</p>
            </article>`
          )
          .join("");
      } else {
        html += `<article class="fast-item"><h3>Hari biasa</h3><p>Tidak ada puasa khusus pada tanggal ini. Anda boleh berpuasa sunnah mutlak (selain hari yang dilarang) atau mengganti utang puasa Ramadan.</p></article>`;
      }

      info.notes.forEach((n) => {
        html += `<div class="note"><i data-lucide="info"></i><p>${escapeHTML(n)}</p></div>`;
      });

      html += `<div class="note note-info"><i data-lucide="moon"></i><p>Tanggal Hijriah ini merupakan hasil perhitungan dan dapat berbeda ±1 hari dengan keputusan Kementerian Agama RI atau ormas Islam.</p></div>`;

      if (info.category !== "haram") {
        html += `<div class="reminder-inline">
          <div class="field"><label for="dayReminderTime">Waktu pengingat</label><input type="time" id="dayReminderTime" class="input" value="03:30"></div>
          <button type="button" class="btn btn-gold btn-sm" id="dayReminderBtn"><i data-lucide="bell-plus"></i>Pasang pengingat</button>
        </div>`;
      }

      body.innerHTML = html;

      const qadhaBtn = $("#dayQadhaBtn");
      const canQadha = info.category !== "haram" && info.h.month !== 9;
      qadhaBtn.hidden = !canQadha;
      qadhaBtn.textContent = Qadha.isScheduled(key) ? "Hapus dari jadwal qadha" : "Jadwalkan qadha di tanggal ini";

      const remBtn = $("#dayReminderBtn");
      if (remBtn) {
        remBtn.addEventListener("click", () => {
          const time = $("#dayReminderTime").value;
          const label = info.items.length ? info.items.map((i) => i.name).join(", ") : "Puasa";
          Reminders.addFromCalendar(info.key, time, label);
        });
      }

      refreshIcons();
      Dialogs.open("#dayModal");
    }

    function init() {
      $("#calPrev").addEventListener("click", () => {
        viewMonth -= 1;
        if (viewMonth < 0) {
          viewMonth = 11;
          viewYear -= 1;
        }
        render();
      });
      $("#calNext").addEventListener("click", () => {
        viewMonth += 1;
        if (viewMonth > 11) {
          viewMonth = 0;
          viewYear += 1;
        }
        render();
      });
      $("#calToday").addEventListener("click", () => {
        const n = new Date();
        viewYear = n.getFullYear();
        viewMonth = n.getMonth();
        render();
      });
      $("#calGrid").addEventListener("click", (e) => {
        const btn = e.target.closest(".cal-day[data-key]");
        if (btn) openDay(btn.dataset.key);
      });

      const offsetSel = $("#hijriOffset");
      offsetSel.value = String(Hijri.getOffset());
      offsetSel.addEventListener("change", () => {
        if (Hijri.setOffset(offsetSel.value)) {
          renderAll();
          toast("Penyesuaian tanggal Hijriah disimpan.");
        }
      });

      $("#dayQadhaBtn").addEventListener("click", () => {
        if (!selectedInfo) return;
        const key = selectedInfo.key;
        if (Qadha.isScheduled(key)) Qadha.unschedule(key);
        else Qadha.schedule(key);
        Dialogs.close("#dayModal");
      });

      render();
    }

    return { init, render };
  })();

  /* =======================================================
     9. DIALOG (MODAL) — dengan fallback jika <dialog> tidak didukung
     ======================================================= */
  const Dialogs = (() => {
    function open(sel) {
      const d = $(sel);
      if (!d) return;
      if (typeof d.showModal === "function") {
        if (!d.open) d.showModal();
      } else {
        d.setAttribute("open", "");
      }
    }

    function close(sel) {
      const d = typeof sel === "string" ? $(sel) : sel;
      if (!d) return;
      if (typeof d.close === "function") d.close();
      else d.removeAttribute("open");
    }

    /** Konfirmasi kustom (tidak memakai window.confirm agar tetap berfungsi di semua lingkungan) */
    function confirm(message, okLabel = "Ya, lanjutkan") {
      return new Promise((resolve) => {
        const d = $("#confirmModal");
        $("#confirmMessage").textContent = message;
        const ok = $("#confirmOk");
        ok.textContent = okLabel;
        const cleanup = (result) => {
          ok.removeEventListener("click", onOk);
          d.removeEventListener("close", onClose);
          resolve(result);
        };
        const onOk = () => {
          close(d);
          cleanup(true);
        };
        const onClose = () => cleanup(false);
        ok.addEventListener("click", onOk);
        d.addEventListener("close", onClose);
        open("#confirmModal");
      });
    }

    function init() {
      $$("[data-close-dialog]").forEach((btn) => {
        btn.addEventListener("click", () => close(btn.closest("dialog")));
      });
      $$("dialog").forEach((d) => {
        d.addEventListener("click", (e) => {
          if (e.target === d) close(d);
        });
      });
    }

    return { open, close, confirm, init };
  })();

  /* =======================================================
     10. CATATAN QADHA
     ======================================================= */
  const Qadha = (() => {
    const MAX_DAYS = 365;
    let state = normalize(Store.get("qadha", null));

    function normalize(s) {
      const base = { owed: 0, paid: 0, history: [], schedule: [] };
      if (!s || typeof s !== "object") return base;
      const owed = Number.isInteger(s.owed) && s.owed >= 0 && s.owed <= MAX_DAYS ? s.owed : 0;
      const paidRaw = Number.isInteger(s.paid) && s.paid >= 0 ? s.paid : 0;
      return {
        owed,
        paid: Math.min(paidRaw, owed),
        history: Array.isArray(s.history)
          ? s.history.filter((h) => h && typeof h.id === "string" && fromKey(h.date)).map((h) => ({ id: h.id, date: h.date, note: String(h.note || "").slice(0, 80) }))
          : [],
        schedule: Array.isArray(s.schedule) ? s.schedule.filter((k) => fromKey(k)) : [],
      };
    }

    function save() {
      Store.set("qadha", state);
    }

    const remaining = () => Math.max(0, state.owed - state.paid);
    const isScheduled = (key) => state.schedule.includes(key);

    function setError(id, msg) {
      const el = $(id);
      if (el) el.textContent = msg || "";
    }

    function validateFastDate(key, { allowFuture }) {
      const d = fromKey(key);
      if (!d) return "Tanggal tidak valid.";
      const todayKey = toKey(new Date());
      if (!allowFuture && key > todayKey) return "Tanggal pelaksanaan tidak boleh di masa depan.";
      if (allowFuture && key < todayKey) return "Jadwal qadha harus hari ini atau setelahnya.";
      const info = getFastingInfo(d);
      if (info.category === "haram") return `Tanggal ini (${info.items[0].name}) diharamkan untuk berpuasa.`;
      if (info.h.month === 9) return "Puasa qadha tidak dilaksanakan pada bulan Ramadan.";
      return "";
    }

    function render() {
      const owedInput = $("#qadhaOwed");
      const paidInput = $("#qadhaPaid");
      if (document.activeElement !== owedInput) owedInput.value = state.owed;
      if (document.activeElement !== paidInput) paidInput.value = state.paid;

      const rem = remaining();
      const pct = state.owed > 0 ? Math.round((state.paid / state.owed) * 100) : 0;
      $("#statOwed").textContent = state.owed;
      $("#statPaid").textContent = state.paid;
      $("#statRemaining").textContent = rem;
      $("#progressBar").style.width = pct + "%";
      $("#progressPct").textContent = pct + "%";
      $("#progressWrap").setAttribute("aria-valuenow", String(pct));
      $("#progressText").textContent =
        state.owed === 0 ? "Belum ada tanggungan tercatat." : rem === 0 ? "Alhamdulillah, seluruh tanggungan telah diganti." : `Sisa ${rem} hari lagi.`;

      const sched = $("#scheduleList");
      const sorted = [...state.schedule].sort();
      if (sorted.length) {
        sched.innerHTML = sorted
          .map((k) => {
            const d = fromKey(k);
            return `<li><div class="item-text"><strong>${WEEKDAYS[d.getDay()]}, ${fmtShort.format(d)}</strong><span>${escapeHTML(Hijri.format(Hijri.convert(d)))}</span></div>
            <div class="item-actions">
              <button type="button" class="btn btn-primary btn-sm" data-sched-done="${k}"><i data-lucide="check"></i>Sudah dilaksanakan</button>
              <button type="button" class="btn btn-danger btn-sm" data-sched-del="${k}" aria-label="Hapus jadwal ${fmtShort.format(d)}"><i data-lucide="trash-2"></i></button>
            </div></li>`;
          })
          .join("");
      } else {
        sched.innerHTML = `<li class="empty">Belum ada jadwal qadha.</li>`;
      }

      const hist = $("#historyList");
      const hs = [...state.history].sort((a, b) => (a.date < b.date ? 1 : -1));
      if (hs.length) {
        hist.innerHTML = hs
          .map((h) => {
            const d = fromKey(h.date);
            return `<li><div class="item-text"><strong>${WEEKDAYS[d.getDay()]}, ${fmtShort.format(d)}</strong><span>${escapeHTML(h.note || "Tanpa catatan")}</span></div>
            <div class="item-actions">
              <button type="button" class="btn btn-outline btn-sm" data-hist-edit="${h.id}"><i data-lucide="pencil"></i>Edit</button>
              <button type="button" class="btn btn-danger btn-sm" data-hist-del="${h.id}" aria-label="Hapus riwayat ${fmtShort.format(d)}"><i data-lucide="trash-2"></i></button>
            </div></li>`;
          })
          .join("");
      } else {
        hist.innerHTML = `<li class="empty">Belum ada riwayat qadha.</li>`;
      }
      refreshIcons();
    }

    function saveCounts(e) {
      e.preventDefault();
      const owedRaw = $("#qadhaOwed").value.trim();
      const paidRaw = $("#qadhaPaid").value.trim();
      const owed = Number(owedRaw);
      const paid = Number(paidRaw);
      setError("#qadhaFormError", "");
      $("#qadhaOwed").setAttribute("aria-invalid", "false");
      $("#qadhaPaid").setAttribute("aria-invalid", "false");

      if (owedRaw === "" || !Number.isInteger(owed) || owed < 0 || owed > MAX_DAYS) {
        $("#qadhaOwed").setAttribute("aria-invalid", "true");
        setError("#qadhaFormError", `Jumlah hari ditinggalkan harus bilangan bulat 0–${MAX_DAYS}.`);
        return;
      }
      if (paidRaw === "" || !Number.isInteger(paid) || paid < 0) {
        $("#qadhaPaid").setAttribute("aria-invalid", "true");
        setError("#qadhaFormError", "Jumlah hari yang sudah diganti harus bilangan bulat 0 atau lebih.");
        return;
      }
      if (paid > owed) {
        $("#qadhaPaid").setAttribute("aria-invalid", "true");
        setError("#qadhaFormError", "Jumlah yang sudah diganti tidak boleh melebihi jumlah tanggungan.");
        return;
      }
      if (paid < state.history.length) {
        $("#qadhaPaid").setAttribute("aria-invalid", "true");
        setError("#qadhaFormError", `Anda memiliki ${state.history.length} riwayat qadha. Hapus riwayat terlebih dahulu jika ingin mengurangi angka ini.`);
        return;
      }
      state.owed = owed;
      state.paid = paid;
      save();
      render();
      toast("Catatan qadha disimpan di perangkat ini.");
    }

    function markDone(e) {
      e.preventDefault();
      const key = $("#markDate").value;
      const note = $("#markNote").value.trim();
      setError("#markError", "");
      if (remaining() <= 0) {
        setError("#markError", "Tidak ada sisa utang puasa. Perbarui jumlah tanggungan terlebih dahulu.");
        return;
      }
      const err = validateFastDate(key, { allowFuture: false });
      if (err) {
        setError("#markError", err);
        return;
      }
      if (state.history.some((h) => h.date === key)) {
        setError("#markError", "Tanggal ini sudah tercatat di riwayat.");
        return;
      }
      if (note.length > 80) {
        setError("#markError", "Catatan maksimal 80 karakter.");
        return;
      }
      addHistory(key, note);
      $("#markNote").value = "";
    }

    function addHistory(key, note) {
      state.history.push({ id: genId(), date: key, note });
      state.paid = Math.min(state.owed, state.paid + 1);
      state.schedule = state.schedule.filter((k) => k !== key);
      save();
      renderAll();
      toast("Alhamdulillah, satu hari qadha tercatat.");
    }

    function schedule(key) {
      const err = validateFastDate(key, { allowFuture: true });
      if (err) {
        toast(err, "error");
        return false;
      }
      if (isScheduled(key)) {
        toast("Tanggal ini sudah ada di jadwal.", "error");
        return false;
      }
      if (remaining() <= 0) {
        toast("Tidak ada sisa utang puasa untuk dijadwalkan.", "error");
        return false;
      }
      if (state.schedule.length >= remaining()) {
        toast("Jumlah jadwal sudah mencukupi sisa utang puasa.", "error");
        return false;
      }
      state.schedule.push(key);
      save();
      renderAll();
      toast("Jadwal qadha ditambahkan dan ditandai di kalender.");
      return true;
    }

    function unschedule(key) {
      state.schedule = state.schedule.filter((k) => k !== key);
      save();
      renderAll();
      toast("Jadwal qadha dihapus.");
    }

    async function deleteHistory(id) {
      const ok = await Dialogs.confirm("Hapus catatan riwayat qadha ini? Jumlah hari yang sudah diganti akan berkurang satu.", "Hapus");
      if (!ok) return;
      state.history = state.history.filter((h) => h.id !== id);
      state.paid = Math.max(0, state.paid - 1);
      save();
      renderAll();
      toast("Riwayat dihapus.");
    }

    let editingId = null;

    function openEdit(id) {
      const item = state.history.find((h) => h.id === id);
      if (!item) return;
      editingId = id;
      $("#editDate").value = item.date;
      $("#editNote").value = item.note;
      setError("#editError", "");
      Dialogs.open("#editModal");
    }

    function saveEdit(e) {
      e.preventDefault();
      const item = state.history.find((h) => h.id === editingId);
      if (!item) return;
      const key = $("#editDate").value;
      const note = $("#editNote").value.trim();
      const err = validateFastDate(key, { allowFuture: false });
      if (err) {
        setError("#editError", err);
        return;
      }
      if (state.history.some((h) => h.date === key && h.id !== editingId)) {
        setError("#editError", "Tanggal ini sudah tercatat di riwayat lain.");
        return;
      }
      if (note.length > 80) {
        setError("#editError", "Catatan maksimal 80 karakter.");
        return;
      }
      item.date = key;
      item.note = note;
      save();
      Dialogs.close("#editModal");
      renderAll();
      toast("Riwayat diperbarui.");
    }

    function addOwed(n) {
      state.owed = Math.min(MAX_DAYS, state.owed + n);
      save();
      render();
    }

    function reset() {
      state = normalize(null);
      save();
    }

    function init() {
      $("#qadhaForm").addEventListener("submit", saveCounts);
      $("#markForm").addEventListener("submit", markDone);
      $("#markDate").value = toKey(new Date());
      $("#markDate").max = toKey(new Date());
      $("#scheduleForm").addEventListener("submit", (e) => {
        e.preventDefault();
        const key = $("#scheduleDate").value;
        if (!key) {
          toast("Pilih tanggal jadwal terlebih dahulu.", "error");
          return;
        }
        if (schedule(key)) $("#scheduleDate").value = "";
      });
      $("#scheduleDate").min = toKey(new Date());
      $("#editForm").addEventListener("submit", saveEdit);

      $("#scheduleList").addEventListener("click", (e) => {
        const done = e.target.closest("[data-sched-done]");
        const del = e.target.closest("[data-sched-del]");
        if (done) {
          const key = done.dataset.schedDone;
          if (key > toKey(new Date())) {
            toast("Jadwal ini belum tiba. Tandai setelah puasa dilaksanakan.", "error");
            return;
          }
          if (remaining() <= 0) {
            toast("Tidak ada sisa utang puasa.", "error");
            return;
          }
          if (state.history.some((h) => h.date === key)) {
            unschedule(key);
            return;
          }
          addHistory(key, "Dari jadwal qadha");
        }
        if (del) unschedule(del.dataset.schedDel);
      });

      $("#historyList").addEventListener("click", (e) => {
        const edit = e.target.closest("[data-hist-edit]");
        const del = e.target.closest("[data-hist-del]");
        if (edit) openEdit(edit.dataset.histEdit);
        if (del) deleteHistory(del.dataset.histDel);
      });

      render();
    }

    return { init, render, isScheduled, schedule, unschedule, addOwed, reset, getSchedule: () => [...state.schedule] };
  })();

  /* =======================================================
     11. CATATAN PUASA RAMADAN
     ======================================================= */
  const RamadanLog = (() => {
    let logs = Store.get("ramadanLog", {});
    if (!logs || typeof logs !== "object" || Array.isArray(logs)) logs = {};

    function currentHijriYear() {
      return Hijri.convert(new Date()).year;
    }

    function getYear(y) {
      if (!logs[y] || typeof logs[y] !== "object") logs[y] = { days: {}, transferred: 0 };
      if (!logs[y].days || typeof logs[y].days !== "object") logs[y].days = {};
      if (!Number.isInteger(logs[y].transferred)) logs[y].transferred = 0;
      return logs[y];
    }

    function save() {
      Store.set("ramadanLog", logs);
    }

    function selectedYear() {
      return Number($("#ramadanYear").value);
    }

    function render() {
      const y = selectedYear();
      const entry = getYear(y);
      const grid = $("#ramadanGrid");
      let html = "";
      let puasa = 0;
      let udzur = 0;
      for (let d = 1; d <= 30; d++) {
        const s = entry.days[d] || "";
        if (s === "puasa") puasa++;
        if (s === "udzur") udzur++;
        const label = s === "puasa" ? "Puasa" : s === "udzur" ? "Udzur" : "—";
        html += `<button type="button" class="rday ${s ? "is-" + s : ""}" data-rday="${d}" aria-label="Ramadan hari ke-${d}: ${label}">${d}<small>${label}</small></button>`;
      }
      grid.innerHTML = html;
      $("#ramadanPuasa").textContent = puasa;
      $("#ramadanUdzur").textContent = udzur;
      const pending = Math.max(0, udzur - entry.transferred);
      $("#ramadanTransfer").disabled = pending === 0;
      $("#ramadanTransfer").textContent = pending ? `Tambahkan ${pending} hari udzur ke tanggungan qadha` : "Tidak ada hari udzur baru";
    }

    function init() {
      const sel = $("#ramadanYear");
      const y = currentHijriYear();
      const years = [y + 1, y, y - 1, y - 2, y - 3];
      sel.innerHTML = years.map((yr) => `<option value="${yr}">Ramadan ${yr} H</option>`).join("");
      const today = Hijri.convert(new Date());
      sel.value = String(today.month >= 9 ? y : y - 1);
      sel.addEventListener("change", render);

      $("#ramadanGrid").addEventListener("click", (e) => {
        const btn = e.target.closest("[data-rday]");
        if (!btn) return;
        const entry = getYear(selectedYear());
        const d = btn.dataset.rday;
        const cur = entry.days[d] || "";
        const next = cur === "" ? "puasa" : cur === "puasa" ? "udzur" : "";
        if (next) entry.days[d] = next;
        else delete entry.days[d];
        const udzur = Object.values(entry.days).filter((v) => v === "udzur").length;
        if (entry.transferred > udzur) entry.transferred = udzur;
        save();
        render();
      });

      $("#ramadanTransfer").addEventListener("click", () => {
        const entry = getYear(selectedYear());
        const udzur = Object.values(entry.days).filter((v) => v === "udzur").length;
        const pending = udzur - entry.transferred;
        if (pending <= 0) return;
        Qadha.addOwed(pending);
        entry.transferred = udzur;
        save();
        render();
        toast(`${pending} hari ditambahkan ke tanggungan qadha.`);
      });

      render();
    }

    function reset() {
      logs = {};
      save();
    }

    return { init, render, reset };
  })();

  /* =======================================================
     12. MOTIVASI HARIAN
     (Kalimat renungan karya tim Sahabat Puasa — bukan ayat atau hadis)
     ======================================================= */
  const Motivation = (() => {
    const QUOTES = [
      "Puasa bukan hanya tentang menahan lapar dan haus, tetapi juga tentang melatih hati, pikiran, dan perilaku.",
      "Jadikan puasa sebagai kesempatan untuk memperbaiki diri, bukan sekadar menjalankan rutinitas.",
      "Setiap kesabaran dalam menjalankan ibadah merupakan bagian dari perjalanan menuju ketakwaan.",
      "Tidak semua kebaikan harus diketahui manusia, karena Allah mengetahui setiap usaha hamba-Nya.",
      "Rasa lapar hari ini mengajarkan kita untuk lebih peka terhadap mereka yang lapar setiap hari.",
      "Puasa melatih kita berkata 'cukup' pada hal-hal yang sebenarnya tidak kita butuhkan.",
      "Menahan amarah saat berpuasa adalah kemenangan kecil yang bernilai besar.",
      "Sahur yang sederhana dengan niat yang tulus lebih berharga daripada hidangan mewah tanpa makna.",
      "Berbuka bukan akhir dari ibadah, tetapi awal untuk mensyukuri nikmat yang sering terlupa.",
      "Ibadah yang konsisten meski sedikit lebih menenangkan daripada semangat besar yang cepat padam.",
      "Lisan yang terjaga adalah tanda puasa yang tidak hanya berhenti di perut.",
      "Setiap hari puasa adalah lembaran baru untuk menulis kebaikan.",
      "Ketika tubuh menahan diri, biarkan hati semakin dekat kepada Allah.",
      "Puasa mengajarkan bahwa kita mampu jauh lebih kuat dari yang kita kira.",
      "Jangan menunggu Ramadan untuk menjadi baik; jadikan setiap puasa sebagai latihan menuju kebaikan yang menetap.",
      "Utang puasa bukan beban untuk disesali, tetapi amanah untuk segera ditunaikan.",
      "Disiplin waktu sahur dan berbuka adalah latihan sederhana untuk hidup yang lebih teratur.",
      "Sedekah kecil di hari puasa bisa menjadi senyum besar bagi orang lain.",
      "Kelelahan karena ibadah adalah lelah yang tidak pernah sia-sia.",
      "Perbanyak doa saat berpuasa, karena hati yang lapar sering kali lebih jujur dalam meminta.",
      "Puasa adalah rahasia antara hamba dan Tuhannya; jagalah keikhlasannya.",
      "Bukan seberapa banyak hari kita berpuasa, tetapi seberapa banyak perubahan yang kita bawa setelahnya.",
      "Mengendalikan diri dari yang halal sementara waktu melatih kita menjauhi yang haram selamanya.",
      "Air putih dan kurma yang sederhana mengingatkan bahwa kebahagiaan tidak selalu mahal.",
      "Jadikan Al-Qur'an teman berbuka dan sahur, agar hari-hari puasa terasa lebih bermakna.",
      "Kebaikan yang dilakukan diam-diam saat berpuasa adalah tabungan yang tidak pernah hilang.",
      "Setiap godaan yang berhasil ditahan adalah bukti bahwa iman sedang bertumbuh.",
      "Puasa mengajarkan sabar; sabar mengajarkan syukur; syukur mendatangkan ketenangan.",
      "Hari ini mungkin berat, tetapi niat yang lurus akan meringankan langkah.",
      "Mulailah puasa dengan niat, jalani dengan sabar, dan akhiri dengan syukur.",
      "Orang yang berpuasa sedang belajar menjadi tuan atas dirinya sendiri, bukan budak keinginannya.",
      "Semoga setiap tetes haus hari ini menjadi saksi kesungguhan kita di hadapan Allah.",
    ];

    function dayIndex() {
      const now = new Date();
      const start = new Date(now.getFullYear(), 0, 0);
      const day = Math.floor((now - start) / 86400000);
      return (day + now.getFullYear()) % QUOTES.length;
    }

    let index = dayIndex();

    function todayQuote() {
      return QUOTES[dayIndex()];
    }

    function render(animate) {
      const q = $("#motivationQuote");
      const update = () => {
        q.textContent = QUOTES[index];
        $("#motivationCount").textContent = `Motivasi ${index + 1} dari ${QUOTES.length}` + (index === dayIndex() ? " · Motivasi hari ini" : "");
        q.classList.remove("is-fading");
      };
      if (animate) {
        q.classList.add("is-fading");
        setTimeout(update, 280);
      } else {
        update();
      }
    }

    function init() {
      $("#motivationNext").addEventListener("click", () => {
        index = (index + 1) % QUOTES.length;
        render(true);
      });
      $("#motivationPrev").addEventListener("click", () => {
        index = (index - 1 + QUOTES.length) % QUOTES.length;
        render(true);
      });
      $("#motivationCopy").addEventListener("click", () => copyText(`"${QUOTES[index]}" — Sahabat Puasa`));
      $("#motivationShare").addEventListener("click", () => shareText(`"${QUOTES[index]}" — Sahabat Puasa`));
      $("#motivationList").innerHTML = QUOTES.map((q) => `<li>${escapeHTML(q)}</li>`).join("");
      render(false);
    }

    return { init, todayQuote };
  })();

  /* =======================================================
     13. KUIS
     ======================================================= */
  const Quiz = (() => {
    const QUESTIONS = [
      {
        q: "Secara bahasa, kata shaum atau shiyam berarti…",
        o: ["Menahan diri", "Makan sedikit", "Berdoa", "Bersedekah"],
        a: 0,
        e: "Shaum/shiyam secara bahasa berarti al-imsak, yaitu menahan diri.",
      },
      {
        q: "Rukun puasa terdiri atas…",
        o: ["Sahur dan berbuka", "Niat dan menahan diri dari pembatal puasa sejak fajar hingga terbenam matahari", "Tarawih dan witir", "Membaca Al-Qur'an dan bersedekah"],
        a: 1,
        e: "Rukun puasa ada dua: niat dan menahan diri dari hal-hal yang membatalkan puasa sejak terbit fajar hingga terbenam matahari.",
      },
      {
        q: "Manakah yang termasuk syarat wajib puasa?",
        o: ["Sedang dalam perjalanan", "Balig", "Sudah menikah", "Memiliki harta"],
        a: 1,
        e: "Syarat wajib puasa: Islam, balig, berakal, mampu, dan tidak ada penghalang syar'i.",
      },
      {
        q: "Salah satu syarat sah puasa adalah…",
        o: ["Kaya", "Suci dari haid dan nifas", "Bersahur", "Berpuasa bersama keluarga"],
        a: 1,
        e: "Puasa tidak sah bagi perempuan yang sedang haid atau nifas.",
      },
      {
        q: "Manakah yang termasuk puasa wajib?",
        o: ["Puasa Senin", "Puasa Arafah", "Puasa Nazar", "Puasa Daud"],
        a: 2,
        e: "Puasa nazar menjadi wajib karena seseorang mewajibkannya atas dirinya dalam bentuk ketaatan.",
      },
      {
        q: "Puasa Ayyamul Bidh dilaksanakan pada tanggal…",
        o: ["1, 2, dan 3 Hijriah", "10, 11, dan 12 Hijriah", "13, 14, dan 15 Hijriah", "27, 28, dan 29 Hijriah"],
        a: 2,
        e: "Ayyamul Bidh (hari-hari putih) adalah tanggal 13, 14, dan 15 bulan Hijriah (HR. At-Tirmidzi no. 761).",
      },
      {
        q: "Puasa Arafah dilaksanakan pada tanggal…",
        o: ["10 Muharram", "9 Dzulhijjah", "1 Syawal", "15 Sya'ban"],
        a: 1,
        e: "Puasa Arafah pada 9 Dzulhijjah, dianjurkan bagi yang tidak sedang berhaji (HR. Muslim no. 1162).",
      },
      {
        q: "Puasa Asyura dilaksanakan pada tanggal…",
        o: ["10 Muharram", "10 Dzulhijjah", "9 Ramadan", "1 Rajab"],
        a: 0,
        e: "Asyura adalah 10 Muharram, dan dianjurkan pula berpuasa pada 9 Muharram (Tasu'a).",
      },
      {
        q: "Manakah yang membatalkan puasa?",
        o: ["Menangis", "Makan karena lupa", "Muntah dengan sengaja", "Menggosok gigi tanpa menelan apa pun"],
        a: 2,
        e: "Muntah dengan sengaja membatalkan puasa (HR. Abu Dawud no. 2380, At-Tirmidzi no. 720).",
      },
      {
        q: "Jika seseorang makan atau minum karena lupa saat berpuasa, maka…",
        o: ["Puasanya batal dan wajib qadha", "Puasanya tetap sah dan ia melanjutkan puasa", "Ia wajib membayar kaffarah", "Ia harus berbuka saat itu juga"],
        a: 1,
        e: "Siapa yang lupa lalu makan atau minum, hendaklah ia menyempurnakan puasanya, karena Allah yang memberinya makan dan minum (HR. Bukhari no. 1933, Muslim no. 1155).",
      },
      {
        q: "Perempuan yang haid pada bulan Ramadan…",
        o: ["Tetap wajib berpuasa", "Tidak berpuasa dan wajib mengqadha setelah suci", "Tidak berpuasa dan tidak perlu mengganti", "Hanya membayar fidyah"],
        a: 1,
        e: "Aisyah berkata: kami diperintahkan mengqadha puasa dan tidak diperintahkan mengqadha salat (HR. Muslim no. 335).",
      },
      {
        q: "Salat yang ditinggalkan selama haid…",
        o: ["Wajib diqadha seluruhnya", "Tidak wajib diqadha", "Diganti dengan puasa", "Diganti dengan fidyah"],
        a: 1,
        e: "Salat yang ditinggalkan karena haid tidak wajib diqadha, berbeda dengan puasa Ramadan.",
      },
      {
        q: "Hari yang diharamkan untuk berpuasa adalah…",
        o: ["1 Syawal", "1 Muharram", "15 Sya'ban", "27 Rajab"],
        a: 0,
        e: "Puasa diharamkan pada hari raya Idulfitri (1 Syawal) dan Iduladha (10 Dzulhijjah) (HR. Bukhari no. 1990, Muslim no. 1137).",
      },
      {
        q: "Hari Tasyrik jatuh pada tanggal…",
        o: ["1–3 Syawal", "8–10 Dzulhijjah", "11–13 Dzulhijjah", "13–15 Muharram"],
        a: 2,
        e: "Hari Tasyrik adalah 11, 12, dan 13 Dzulhijjah, hari makan, minum, dan berzikir (HR. Muslim no. 1141).",
      },
      {
        q: "Dalam hadis, puasa disebut sebagai \"junnah\" yang artinya…",
        o: ["Pintu", "Perisai", "Cahaya", "Hadiah"],
        a: 1,
        e: "\"Puasa adalah perisai\" (HR. Bukhari no. 1894, Muslim no. 1151), yakni pelindung dari maksiat dan api neraka.",
      },
      {
        q: "Puasa Daud dilakukan dengan cara…",
        o: ["Puasa setiap hari", "Sehari berpuasa, sehari tidak", "Puasa setiap Senin saja", "Puasa tiga hari berturut-turut setiap pekan"],
        a: 1,
        e: "Puasa Daud adalah puasa yang paling dicintai Allah: sehari berpuasa dan sehari berbuka (HR. Bukhari no. 1131, Muslim no. 1159).",
      },
      {
        q: "Ayat yang menjelaskan kewajiban berpuasa bagi orang beriman adalah…",
        o: ["QS. Al-Fatihah: 5", "QS. Al-Baqarah: 183", "QS. Al-Ikhlas: 1", "QS. Yasin: 1"],
        a: 1,
        e: "QS. Al-Baqarah ayat 183: \"Wahai orang-orang yang beriman, diwajibkan atas kamu berpuasa…\"",
      },
    ];

    const LETTERS = ["A", "B", "C", "D"];
    let index = 0;
    let score = 0;
    let answers = [];

    function renderQuestion() {
      const item = QUESTIONS[index];
      $("#quizStage").hidden = false;
      $("#quizResult").hidden = true;
      $("#quizCounter").textContent = `Soal ${index + 1} dari ${QUESTIONS.length}`;
      $("#quizScoreLive").textContent = `Skor: ${score}`;
      $("#quizBar").style.width = `${(index / QUESTIONS.length) * 100}%`;
      $("#quizQuestion").textContent = item.q;
      $("#quizOptions").innerHTML = item.o
        .map((opt, i) => `<button type="button" class="quiz-option" data-opt="${i}"><span class="letter">${LETTERS[i]}</span><span>${escapeHTML(opt)}</span></button>`)
        .join("");
      const fb = $("#quizFeedback");
      fb.hidden = true;
      fb.className = "quiz-feedback";
      $("#quizNext").hidden = true;
    }

    function answer(i) {
      const item = QUESTIONS[index];
      const correct = i === item.a;
      if (correct) score++;
      answers.push({ q: item.q, chosen: i, correct });
      $$("#quizOptions .quiz-option").forEach((btn) => {
        const n = Number(btn.dataset.opt);
        btn.disabled = true;
        if (n === item.a) btn.classList.add("is-correct");
        else if (n === i) btn.classList.add("is-wrong");
      });
      const fb = $("#quizFeedback");
      fb.hidden = false;
      fb.className = "quiz-feedback " + (correct ? "is-correct" : "is-wrong");
      fb.innerHTML = `<strong>${correct ? "Benar!" : `Kurang tepat. Jawaban benar: ${LETTERS[item.a]}`}</strong>${escapeHTML(item.e)}`;
      $("#quizScoreLive").textContent = `Skor: ${score}`;
      const next = $("#quizNext");
      next.hidden = false;
      next.textContent = index === QUESTIONS.length - 1 ? "Lihat hasil" : "Soal berikutnya";
      next.focus();
    }

    function showResult() {
      $("#quizStage").hidden = true;
      $("#quizResult").hidden = false;
      $("#quizBar").style.width = "100%";
      const pct = Math.round((score / QUESTIONS.length) * 100);
      $("#scoreRing").style.setProperty("--score", pct + "%");
      $("#scoreValue").textContent = pct;
      let msg = "Terus belajar, insyaAllah pemahaman semakin baik.";
      if (pct >= 90) msg = "Masya Allah, pemahaman Anda sangat baik!";
      else if (pct >= 70) msg = "Bagus! Pemahaman Anda sudah baik.";
      else if (pct >= 50) msg = "Cukup baik. Ulangi materi untuk memperdalam pemahaman.";
      $("#scoreText").textContent = `Anda menjawab ${score} dari ${QUESTIONS.length} soal dengan benar. ${msg}`;
      $("#reviewList").innerHTML = answers
        .map(
          (a, i) =>
            `<li class="${a.correct ? "ok" : "no"}"><strong>${i + 1}. ${escapeHTML(a.q)}</strong><br>${
              a.correct ? "Benar" : `Jawaban Anda: ${LETTERS[a.chosen]} · Jawaban benar: ${LETTERS[QUESTIONS[i].a]} (${escapeHTML(QUESTIONS[i].o[QUESTIONS[i].a])})`
            }</li>`
        )
        .join("");
      $("#quizRestart").focus();
    }

    function restart() {
      index = 0;
      score = 0;
      answers = [];
      renderQuestion();
    }

    function init() {
      $("#quizOptions").addEventListener("click", (e) => {
        const btn = e.target.closest(".quiz-option");
        if (btn && !btn.disabled) answer(Number(btn.dataset.opt));
      });
      $("#quizNext").addEventListener("click", () => {
        if (index < QUESTIONS.length - 1) {
          index++;
          renderQuestion();
        } else {
          showResult();
        }
      });
      $("#quizRestart").addEventListener("click", restart);
      $("#quizTotal").textContent = QUESTIONS.length;
      renderQuestion();
    }

    return { init };
  })();

  /* =======================================================
     14. ACCORDION FAQ & TABS
     ======================================================= */
  function initAccordion() {
    $$(".acc-trigger").forEach((btn) => {
      btn.addEventListener("click", () => {
        const panel = document.getElementById(btn.getAttribute("aria-controls"));
        const open = btn.getAttribute("aria-expanded") === "true";
        btn.setAttribute("aria-expanded", String(!open));
        panel.classList.toggle("is-open", !open);
        panel.setAttribute("aria-hidden", String(open));
      });
    });
  }

  function initTabs() {
    const tabs = $$(".tab-btn");
    function activate(tab, focus) {
      tabs.forEach((t) => {
        const selected = t === tab;
        t.setAttribute("aria-selected", String(selected));
        t.tabIndex = selected ? 0 : -1;
        document.getElementById(t.getAttribute("aria-controls")).hidden = !selected;
      });
      if (focus) tab.focus();
    }
    tabs.forEach((tab, i) => {
      tab.addEventListener("click", () => activate(tab, false));
      tab.addEventListener("keydown", (e) => {
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          e.preventDefault();
          const next = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
          activate(next, true);
        }
      });
    });
  }

  function initCopyButtons() {
    document.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-copy]");
      if (!btn) return;
      const src = document.getElementById(btn.dataset.copy);
      if (!src) return;
      const parts = $$("[data-copy-part]", src).map((el) => el.textContent.trim());
      copyText(parts.length ? parts.join("\n\n") : src.textContent.trim());
    });
  }

  /* =======================================================
     15. PENGINGAT
     Catatan: pengingat hanya berjalan saat halaman ini terbuka
     di browser. Tidak ada server atau service worker.
     ======================================================= */
  const Reminders = (() => {
    const TYPES = {
      sahur: { label: "Sahur", desc: "Setiap hari", time: "03:30" },
      berbuka: { label: "Berbuka", desc: "Setiap hari", time: "17:50" },
      seninkamis: { label: "Puasa Senin & Kamis", desc: "Setiap Minggu & Rabu (malam sebelumnya)", time: "20:00" },
      bidh: { label: "Ayyamul Bidh", desc: "Sehari sebelum tanggal 13 Hijriah", time: "20:00" },
      arafah: { label: "Puasa Arafah", desc: "Sehari sebelum 9 Dzulhijjah", time: "20:00" },
      asyura: { label: "Puasa Asyura", desc: "Sehari sebelum 10 Muharram", time: "20:00" },
      qadha: { label: "Jadwal Qadha", desc: "Sehari sebelum jadwal qadha Anda", time: "20:00" },
      tanggal: { label: "Tanggal tertentu", desc: "Sekali pada tanggal yang dipilih", time: "03:30" },
    };

    let list = Store.get("reminders", []);
    if (!Array.isArray(list)) list = [];
    list = list.filter((r) => r && TYPES[r.type] && /^\d{2}:\d{2}$/.test(r.time));
    let fired = Store.get("remindersFired", {});
    if (!fired || typeof fired !== "object") fired = {};

    const isValidTime = (t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

    function save() {
      Store.set("reminders", list);
    }

    function permissionText() {
      if (!("Notification" in window)) return "Browser tidak mendukung notifikasi. Pengingat ditampilkan di dalam halaman.";
      if (Notification.permission === "granted") return "Notifikasi browser diizinkan.";
      if (Notification.permission === "denied") return "Notifikasi diblokir. Ubah izin di pengaturan browser. Pengingat tetap tampil di halaman.";
      return "Notifikasi belum diizinkan. Pengingat tetap tampil di halaman.";
    }

    function renderPermission() {
      $("#permStatus").textContent = permissionText();
      const btn = $("#permBtn");
      btn.disabled = !("Notification" in window) || Notification.permission !== "default";
    }

    function describe(r) {
      if (r.type === "tanggal") {
        const d = fromKey(r.date);
        return `${d ? fmtLong.format(d) : r.date} · pukul ${r.time}`;
      }
      return `${TYPES[r.type].desc} · pukul ${r.time}`;
    }

    function render() {
      const ul = $("#reminderList");
      if (!list.length) {
        ul.innerHTML = `<li class="empty">Belum ada pengingat.</li>`;
      } else {
        ul.innerHTML = list
          .map(
            (r) => `<li><div class="item-text"><strong>${escapeHTML(r.label || TYPES[r.type].label)}${r.active ? "" : " (nonaktif)"}</strong><span>${escapeHTML(describe(r))}</span></div>
            <div class="item-actions">
              <button type="button" class="btn btn-outline btn-sm" data-rem-toggle="${r.id}">${r.active ? "Nonaktifkan" : "Aktifkan"}</button>
              <button type="button" class="btn btn-danger btn-sm" data-rem-del="${r.id}" aria-label="Hapus pengingat ${escapeHTML(r.label || TYPES[r.type].label)}"><i data-lucide="trash-2"></i></button>
            </div></li>`
          )
          .join("");
      }
      refreshIcons();
    }

    function add(r) {
      const dup = list.some((x) => x.type === r.type && x.time === r.time && (x.date || "") === (r.date || ""));
      if (dup) {
        toast("Pengingat yang sama sudah ada.", "error");
        return false;
      }
      list.push({ id: genId(), active: true, ...r });
      save();
      render();
      toast(`Pengingat "${r.label}" disimpan.`);
      return true;
    }

    function addFromCalendar(dateKey, time, label) {
      if (!isValidTime(time)) {
        toast("Waktu pengingat tidak valid.", "error");
        return;
      }
      const now = new Date();
      const target = fromKey(dateKey);
      const [hh, mm] = time.split(":").map(Number);
      target.setHours(hh, mm, 0, 0);
      if (target.getTime() <= now.getTime()) {
        toast("Waktu pengingat sudah lewat. Pilih tanggal atau waktu yang akan datang.", "error");
        return;
      }
      if (add({ type: "tanggal", time, date: dateKey, label: label.slice(0, 80) })) {
        Dialogs.close("#dayModal");
      }
    }

    function notify(title, body) {
      let shown = false;
      if ("Notification" in window && Notification.permission === "granted") {
        try {
          new Notification(title, { body });
          shown = true;
        } catch (err) {
          shown = false;
        }
      }
      toast(`${title} — ${body}`);
      return shown;
    }

    function check() {
      const now = new Date();
      const time = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
      const todayKey = toKey(now);
      const tomorrow = addDays(startOfDay(now), 1);
      const tomorrowKey = toKey(tomorrow);
      const tInfo = getFastingInfo(tomorrow);
      let changed = false;

      list.forEach((r) => {
        if (!r.active || r.time !== time) return;
        const firedKey = `${r.id}|${todayKey}`;
        if (fired[firedKey]) return;
        let msg = null;
        switch (r.type) {
          case "sahur":
            msg = "Waktunya sahur. Jangan lupa niat puasa.";
            break;
          case "berbuka":
            msg = "Mendekati waktu berbuka. Cek jadwal Maghrib di daerah Anda.";
            break;
          case "seninkamis":
            if (now.getDay() === 0 || now.getDay() === 3) msg = `Besok hari ${WEEKDAYS[tomorrow.getDay()]}, kesempatan puasa sunnah.`;
            break;
          case "bidh":
            if (tInfo.h.day === 13 && tInfo.category !== "haram") msg = "Besok mulai Ayyamul Bidh (13–15 Hijriah).";
            break;
          case "arafah":
            if (tInfo.h.month === 12 && tInfo.h.day === 9) msg = "Besok 9 Dzulhijjah, hari puasa Arafah.";
            break;
          case "asyura":
            if (tInfo.h.month === 1 && tInfo.h.day === 10) msg = "Besok 10 Muharram, hari puasa Asyura.";
            break;
          case "qadha":
            if (Qadha.getSchedule().includes(tomorrowKey)) msg = "Besok adalah jadwal puasa qadha Anda.";
            break;
          case "tanggal":
            if (r.date === todayKey) msg = `Pengingat: ${r.label}.`;
            break;
          default:
            break;
        }
        if (msg) {
          notify("Sahabat Puasa · " + (r.label || TYPES[r.type].label), msg);
          fired[firedKey] = true;
          changed = true;
        }
      });

      if (changed) {
        const cutoff = toKey(addDays(startOfDay(now), -3));
        Object.keys(fired).forEach((k) => {
          if (k.split("|")[1] < cutoff) delete fired[k];
        });
        Store.set("remindersFired", fired);
      }
    }

    function syncFormFields() {
      const type = $("#remType").value;
      $("#remDateField").hidden = type !== "tanggal";
      $("#remTime").value = TYPES[type].time;
      $("#remHint").textContent = TYPES[type].desc;
    }

    function init() {
      $("#remType").addEventListener("change", syncFormFields);
      $("#remDate").min = toKey(new Date());
      syncFormFields();

      $("#reminderForm").addEventListener("submit", (e) => {
        e.preventDefault();
        const type = $("#remType").value;
        const time = $("#remTime").value;
        $("#remError").textContent = "";
        if (!TYPES[type]) {
          $("#remError").textContent = "Jenis pengingat tidak valid.";
          return;
        }
        if (!isValidTime(time)) {
          $("#remError").textContent = "Masukkan waktu yang valid (JJ:MM).";
          return;
        }
        const r = { type, time, label: TYPES[type].label };
        if (type === "tanggal") {
          const date = $("#remDate").value;
          const d = fromKey(date);
          if (!d) {
            $("#remError").textContent = "Pilih tanggal pengingat.";
            return;
          }
          const target = new Date(d);
          const [hh, mm] = time.split(":").map(Number);
          target.setHours(hh, mm, 0, 0);
          if (target <= new Date()) {
            $("#remError").textContent = "Tanggal dan waktu harus di masa mendatang.";
            return;
          }
          r.date = date;
          r.label = `Puasa ${fmtShort.format(d)}`;
        }
        add(r);
      });

      $("#reminderList").addEventListener("click", (e) => {
        const tog = e.target.closest("[data-rem-toggle]");
        const del = e.target.closest("[data-rem-del]");
        if (tog) {
          const r = list.find((x) => x.id === tog.dataset.remToggle);
          if (r) {
            r.active = !r.active;
            save();
            render();
          }
        }
        if (del) {
          list = list.filter((x) => x.id !== del.dataset.remDel);
          save();
          render();
          toast("Pengingat dihapus.");
        }
      });

      $("#permBtn").addEventListener("click", async () => {
        if (!("Notification" in window)) return;
        try {
          await Notification.requestPermission();
        } catch (err) {
          toast("Permintaan izin notifikasi gagal di browser ini.", "error");
        }
        renderPermission();
      });

      $("#remTest").addEventListener("click", () => {
        const system = notify("Sahabat Puasa", "Ini contoh pengingat. Semoga istiqamah!");
        if (!system) toast("Notifikasi sistem tidak aktif, pengingat ditampilkan di halaman.");
      });

      renderPermission();
      render();
      check();
      setInterval(check, 15000);
    }

    function reset() {
      list = [];
      fired = {};
      Store.remove("reminders");
      Store.remove("remindersFired");
      render();
    }

    return { init, addFromCalendar, reset };
  })();

  /* =======================================================
     16. GAMBAR FALLBACK
     ======================================================= */
  function initImageFallback() {
    $$("img[data-fallback]").forEach((img) => {
      const fail = () => {
        const wrap = img.closest(".media");
        if (wrap) wrap.classList.add("has-fallback");
      };
      if (img.complete && img.naturalWidth === 0) fail();
      img.addEventListener("error", fail, { once: true });
    });
  }

  /* =======================================================
     17. HAPUS SELURUH DATA PRIBADI
     ======================================================= */
  function initPrivacy() {
    if (!Store.isAvailable()) {
      $$(".storage-warning").forEach((el) => el.classList.add("is-visible"));
    }
    $("#wipeAll").addEventListener("click", async () => {
      const ok = await Dialogs.confirm(
        "Seluruh data pribadi (catatan qadha, riwayat, jadwal, catatan Ramadan, pengingat, dan pengaturan) akan dihapus permanen dari perangkat ini. Lanjutkan?",
        "Hapus semua"
      );
      if (!ok) return;
      Qadha.reset();
      RamadanLog.reset();
      Reminders.reset();
      Store.remove("qadha");
      Store.remove("ramadanLog");
      Store.remove("hijriOffset");
      Hijri.setOffset(0);
      Store.remove("hijriOffset");
      $("#hijriOffset").value = "0";
      renderAll();
      toast("Seluruh data pribadi telah dihapus dari perangkat ini.");
    });
  }

  /* =======================================================
     18. RENDER ULANG & INISIALISASI
     ======================================================= */
  function renderAll() {
    Calendar.render();
    Qadha.render();
    RamadanLog.render();
    Home.render();
  }

  function init() {
    try {
      $("#year").textContent = new Date().getFullYear();
      Dialogs.init();
      Router.init();
      Motivation.init();
      Home.init();
      Calendar.init();
      Qadha.init();
      RamadanLog.init();
      Quiz.init();
      Reminders.init();
      initAccordion();
      initTabs();
      initCopyButtons();
      initImageFallback();
      initPrivacy();
      refreshIcons();

      /* Perbarui beranda saat berganti hari (mis. halaman dibiarkan terbuka semalaman) */
      let lastDay = toKey(new Date());
      setInterval(() => {
        const k = toKey(new Date());
        if (k !== lastDay) {
          lastDay = k;
          renderAll();
        }
      }, 60000);
    } catch (err) {
      console.error("Sahabat Puasa gagal dimuat:", err);
      toast("Terjadi kesalahan saat memuat sebagian fitur. Muat ulang halaman.", "error");
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
