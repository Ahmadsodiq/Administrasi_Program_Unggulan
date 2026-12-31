import { Hono } from "hono";
import type { Context, Next } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";

type Role = "admin" | "pengelola" | "ustadz";

type Env = {
  DB: D1Database;
  ASSETS: Fetcher;
  JWT_SECRET?: string;
};

type UserRow = {
  id: number;
  nama: string;
  username: string;
  password_hash: string;
  role: Role;
  aktif: number;
  created_at: string;
  updated_at: string;
};

type PublicUser = {
  id: number;
  nama: string;
  username: string;
  role: Role;
  aktif: boolean;
  created_at: string;
};

type Variables = {
  user: PublicUser;
};

const MENU_KEYS = [
  "dashboard",
  "siswa",
  "ustadz",
  "master",
  "kelas",
  "kelompok",
  "jadwal",
  "absensi",
  "non_muqim",
  "nilai",
  "rapor",
  "rapor_sementara",
  "persuratan",
  "pengaturan",
] as const;

const FITUR_KEYS = ["import_excel", "export_excel", "cetak"] as const;
const SESI_KEYS = ["pagi", "sore", "malam"] as const;

type MenuKey = (typeof MENU_KEYS)[number];
type FiturKey = (typeof FITUR_KEYS)[number];
type SesiAbsensi = (typeof SESI_KEYS)[number];
type SaklarMenu = Record<MenuKey, boolean>;
type SaklarFitur = Record<FiturKey, boolean>;
type SaklarSesi = Record<SesiAbsensi, boolean>;

const SESI_LABEL: Record<SesiAbsensi, string> = {
  pagi: "Pagi",
  sore: "Sore",
  malam: "Malam",
};

const DEFAULT_PENGATURAN: Record<string, string> = {
  nama_aplikasi: "Administrasi Unggulan Sore",
  nama_madrasah: "MTs Al Qodiri I Jember",
  tahun_ajaran: "2026/2027",
  semester: "Ganjil",
};

const DEFAULT_SAKLAR_MENU: SaklarMenu = {
  dashboard: true,
  siswa: true,
  ustadz: true,
  master: true,
  kelas: true,
  kelompok: true,
  jadwal: true,
  absensi: true,
  non_muqim: true,
  nilai: true,
  rapor: true,
  rapor_sementara: true,
  persuratan: true,
  pengaturan: true,
};

const DEFAULT_SAKLAR_FITUR: SaklarFitur = {
  import_excel: true,
  export_excel: true,
  cetak: true,
};

const DEFAULT_SAKLAR_SESI: SaklarSesi = {
  pagi: true,
  sore: true,
  malam: true,
};

const COOKIE_NAME = "sesi_unggulan_sore";
const SESSION_MAX_AGE = 60 * 60 * 24 * 7;
const PBKDF2_ITERATIONS = 100000;

const app = new Hono<{ Bindings: Env; Variables: Variables }>();

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type JsonBody = Record<string, any>;

async function readJson(
  c: Context<{ Bindings: Env; Variables: Variables }>,
): Promise<JsonBody | null> {
  const data: unknown = await c.req.json().catch(() => null);
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  return data as JsonBody;
}

function publicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    nama: row.nama,
    username: row.username,
    role: row.role,
    aktif: row.aktif === 1,
    created_at: row.created_at,
  };
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function textToBase64Url(text: string): string {
  return bytesToBase64Url(new TextEncoder().encode(text));
}

function base64UrlToText(value: string): string {
  return new TextDecoder().decode(base64UrlToBytes(value));
}

async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    keyMaterial,
    256,
  );
  return [
    "pbkdf2",
    String(PBKDF2_ITERATIONS),
    bytesToBase64Url(salt),
    bytesToBase64Url(new Uint8Array(bits)),
  ].join("$");
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 1 || iterations > PBKDF2_ITERATIONS) {
    return false;
  }
  let salt: Uint8Array<ArrayBuffer>;
  let expected: Uint8Array;
  try {
    salt = base64UrlToBytes(parts[2]);
    expected = base64UrlToBytes(parts[3]);
  } catch {
    return false;
  }
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    keyMaterial,
    expected.length * 8,
  );
  const actual = new Uint8Array(bits);
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i += 1) diff |= actual[i] ^ expected[i];
  return diff === 0;
}

async function hmac(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return bytesToBase64Url(new Uint8Array(signature));
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function createSessionToken(secret: string, user: PublicUser): Promise<string> {
  const payload = textToBase64Url(
    JSON.stringify({
      sub: user.id,
      username: user.username,
      role: user.role,
      exp: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE,
    }),
  );
  const signature = await hmac(secret, payload);
  return `${payload}.${signature}`;
}

async function readSessionUserId(
  secret: string,
  token: string | undefined,
): Promise<number | null> {
  if (!token) return null;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  const expected = await hmac(secret, payload);
  if (!timingSafeEqual(signature, expected)) return null;
  try {
    const data = JSON.parse(base64UrlToText(payload)) as { sub?: unknown; exp?: unknown };
    if (typeof data.sub !== "number" || typeof data.exp !== "number") return null;
    if (data.exp < Math.floor(Date.now() / 1000)) return null;
    return data.sub;
  } catch {
    return null;
  }
}

function setSessionCookie(c: Context, token: string) {
  const secure = new URL(c.req.url).protocol === "https:";
  setCookie(c, COOKIE_NAME, token, {
    httpOnly: true,
    secure,
    sameSite: "Lax",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
}

function requireSecret(c: Context<{ Bindings: Env; Variables: Variables }>): string | null {
  const secret = c.env.JWT_SECRET?.trim();
  return secret && secret.length >= 16 ? secret : null;
}

function secretError(c: Context<{ Bindings: Env; Variables: Variables }>) {
  return c.json(
    {
      ok: false,
      message:
        "JWT_SECRET belum diisi atau terlalu pendek. Isi JWT_SECRET sebagai Secret di pengaturan Worker (minimal 16 karakter), lalu deploy ulang.",
    },
    500,
  );
}

async function readPengaturan(db: D1Database): Promise<Record<string, string>> {
  const result = await db
    .prepare("SELECT kunci, nilai FROM pengaturan")
    .all<{ kunci: string; nilai: string }>();
  const values: Record<string, string> = { ...DEFAULT_PENGATURAN };
  for (const row of result.results ?? []) values[row.kunci] = row.nilai;
  return values;
}

function parseSaklarMenu(raw: string | undefined): SaklarMenu {
  const saklar = { ...DEFAULT_SAKLAR_MENU };
  if (!raw) return saklar;
  try {
    const parsed = JSON.parse(raw) as Partial<Record<MenuKey, unknown>>;
    for (const key of MENU_KEYS) {
      if (typeof parsed[key] === "boolean") saklar[key] = parsed[key];
    }
    // Kompatibilitas saklar lama: sebelum restruktur hanya ada kunci
    // "master". Bila kelas/kelompok belum pernah disimpan, keduanya
    // mengikuti nilai master lama.
    if (typeof parsed.master === "boolean") {
      if (typeof parsed.kelas !== "boolean") saklar.kelas = parsed.master;
      if (typeof parsed.kelompok !== "boolean") saklar.kelompok = parsed.master;
    }
  } catch {
    return saklar;
  }
  saklar.dashboard = true;
  saklar.pengaturan = true;
  return saklar;
}

function parseSaklarFitur(raw: string | undefined): SaklarFitur {
  const saklar = { ...DEFAULT_SAKLAR_FITUR };
  if (!raw) return saklar;
  try {
    const parsed = JSON.parse(raw) as Partial<Record<FiturKey, unknown>>;
    for (const key of FITUR_KEYS) {
      if (typeof parsed[key] === "boolean") saklar[key] = parsed[key];
    }
  } catch {
    return saklar;
  }
  return saklar;
}

function parseSaklarSesi(raw: string | undefined): SaklarSesi {
  const saklar = { ...DEFAULT_SAKLAR_SESI };
  if (!raw) return saklar;
  try {
    const parsed = JSON.parse(raw) as Partial<Record<SesiAbsensi, unknown>>;
    for (const key of SESI_KEYS) {
      if (typeof parsed[key] === "boolean") saklar[key] = parsed[key];
    }
  } catch {
    return saklar;
  }
  return saklar;
}

function saklarPublik(pengaturan: Record<string, string>) {
  return {
    menu: parseSaklarMenu(pengaturan.saklar_menu),
    fitur: parseSaklarFitur(pengaturan.saklar_fitur),
    sesi_absensi: parseSaklarSesi(pengaturan.saklar_sesi_absensi),
  };
}

async function upsertPengaturan(db: D1Database, kunci: string, nilai: string) {
  await db
    .prepare(
      "INSERT INTO pengaturan (kunci, nilai, updated_at) VALUES (?, ?, datetime('now')) " +
        "ON CONFLICT(kunci) DO UPDATE SET nilai = excluded.nilai, updated_at = datetime('now')",
    )
    .bind(kunci, nilai)
    .run();
}

function normalizeUsername(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function validateUsername(username: string): string | null {
  if (!/^[a-z0-9._-]{3,30}$/.test(username)) {
    return "Username harus 3-30 karakter, hanya huruf kecil, angka, titik, garis bawah, atau tanda hubung.";
  }
  return null;
}

function validatePassword(password: unknown): string | null {
  if (typeof password !== "string" || password.length < 8) {
    return "Password minimal 8 karakter.";
  }
  if (password.length > 200) return "Password terlalu panjang.";
  return null;
}

function isRole(value: unknown): value is Role {
  return value === "admin" || value === "pengelola" || value === "ustadz";
}

async function requireAuth(
  c: Context<{ Bindings: Env; Variables: Variables }>,
  next: Next,
) {
  const secret = requireSecret(c);
  if (!secret) return secretError(c);
  const userId = await readSessionUserId(secret, getCookie(c, COOKIE_NAME));
  if (!userId) {
    return c.json({ ok: false, message: "Sesi berakhir. Silakan masuk kembali." }, 401);
  }
  const row = await c.env.DB.prepare("SELECT * FROM users WHERE id = ?")
    .bind(userId)
    .first<UserRow>();
  if (!row || row.aktif !== 1) {
    return c.json(
      { ok: false, message: "Akun tidak ditemukan atau sudah dinonaktifkan." },
      401,
    );
  }
  c.set("user", publicUser(row));
  await next();
}

function requireRole(...roles: Role[]) {
  return async (c: Context<{ Bindings: Env; Variables: Variables }>, next: Next) => {
    const user = c.get("user");
    if (!user || !roles.includes(user.role)) {
      return c.json(
        { ok: false, message: "Akun Anda tidak berhak membuka bagian ini." },
        403,
      );
    }
    await next();
  };
}

app.onError((err, c) => {
  const message = err instanceof Error ? err.message : String(err);
  if (/no such table/i.test(message)) {
    return c.json(
      {
        ok: false,
        message:
          "Database belum siap. Jalankan dulu isi file migrations/0001_fondasi.sql di D1 Console, lalu muat ulang halaman.",
      },
      500,
    );
  }
  console.error(err);
  if (/too many subrequests|subrequest/i.test(message)) {
    return c.json(
      {
        ok: false,
        message:
          "Permintaan terlalu besar untuk diproses sekali jalan. Bagi file menjadi bagian yang lebih kecil, lalu coba lagi.",
      },
      500,
    );
  }
  return c.json(
    { ok: false, message: "Terjadi kesalahan di server. Coba lagi beberapa saat." },
    500,
  );
});

app.get("/api/health", (c) =>
  c.json({
    ok: true,
    aplikasi: "Administrasi Unggulan Sore",
    waktu: new Date().toISOString(),
  }),
);

app.get("/api/status", async (c) => {
  const countRow = await c.env.DB.prepare("SELECT COUNT(*) AS jumlah FROM users").first<{
    jumlah: number;
  }>();
  const pengaturan = await readPengaturan(c.env.DB);
  return c.json({
    ok: true,
    setupNeeded: (countRow?.jumlah ?? 0) === 0,
    pengaturan: {
      nama_aplikasi: pengaturan.nama_aplikasi,
      nama_madrasah: pengaturan.nama_madrasah,
      tahun_ajaran: pengaturan.tahun_ajaran,
      semester: pengaturan.semester,
    },
    saklar: saklarPublik(pengaturan),
  });
});

app.post("/api/setup", async (c) => {
  const secret = requireSecret(c);
  if (!secret) return secretError(c);
  const countRow = await c.env.DB.prepare("SELECT COUNT(*) AS jumlah FROM users").first<{
    jumlah: number;
  }>();
  if ((countRow?.jumlah ?? 0) > 0) {
    return c.json(
      {
        ok: false,
        message: "Setup awal sudah selesai. Silakan masuk dengan akun admin yang sudah dibuat.",
      },
      409,
    );
  }
  const body = await readJson(c);
  const nama = typeof body?.nama === "string" ? body.nama.trim() : "";
  const username = normalizeUsername(body?.username);
  if (nama.length < 3) {
    return c.json({ ok: false, message: "Nama admin minimal 3 karakter." }, 400);
  }
  const usernameError = validateUsername(username);
  if (usernameError) return c.json({ ok: false, message: usernameError }, 400);
  const passwordError = validatePassword(body?.password);
  if (passwordError) return c.json({ ok: false, message: passwordError }, 400);

  const passwordHash = await hashPassword(body?.password as string);
  const result = await c.env.DB.prepare(
    "INSERT INTO users (nama, username, password_hash, role, aktif) VALUES (?, ?, ?, 'admin', 1)",
  )
    .bind(nama, username, passwordHash)
    .run();
  const row = await c.env.DB.prepare("SELECT * FROM users WHERE id = ?")
    .bind(result.meta.last_row_id)
    .first<UserRow>();
  if (!row) {
    return c.json({ ok: false, message: "Akun admin gagal dibuat. Coba lagi." }, 500);
  }
  const user = publicUser(row);
  setSessionCookie(c, await createSessionToken(secret, user));
  return c.json({ ok: true, user, message: "Akun admin berhasil dibuat." }, 201);
});

app.post("/api/login", async (c) => {
  const secret = requireSecret(c);
  if (!secret) return secretError(c);
  const body = await readJson(c);
  const username = normalizeUsername(body?.username);
  const password = typeof body?.password === "string" ? body.password : "";
  if (!username || !password) {
    return c.json({ ok: false, message: "Username dan password wajib diisi." }, 400);
  }
  const row = await c.env.DB.prepare("SELECT * FROM users WHERE username = ?")
    .bind(username)
    .first<UserRow>();
  const valid = row ? await verifyPassword(password, row.password_hash) : false;
  if (!row || !valid) {
    return c.json({ ok: false, message: "Username atau password salah." }, 401);
  }
  if (row.aktif !== 1) {
    return c.json(
      { ok: false, message: "Akun Anda dinonaktifkan. Hubungi admin." },
      403,
    );
  }
  const user = publicUser(row);
  setSessionCookie(c, await createSessionToken(secret, user));
  return c.json({ ok: true, user });
});

app.post("/api/logout", (c) => {
  deleteCookie(c, COOKIE_NAME, { path: "/" });
  return c.json({ ok: true, message: "Anda sudah keluar." });
});

app.get("/api/me", requireAuth, (c) => c.json({ ok: true, user: c.get("user") }));

app.get("/api/dashboard", requireAuth, async (c) => {
  const db = c.env.DB;
  const [siswa, ustadz, kelas, mapel, pengguna] = await Promise.all([
    db.prepare("SELECT COUNT(*) AS jumlah FROM siswa WHERE aktif = 1").first<{ jumlah: number }>(),
    db.prepare("SELECT COUNT(*) AS jumlah FROM ustadz WHERE aktif = 1").first<{ jumlah: number }>(),
    db.prepare("SELECT COUNT(*) AS jumlah FROM kelas WHERE aktif = 1").first<{ jumlah: number }>(),
    db.prepare("SELECT COUNT(*) AS jumlah FROM mapel WHERE aktif = 1").first<{ jumlah: number }>(),
    db.prepare("SELECT COUNT(*) AS jumlah FROM users WHERE aktif = 1").first<{ jumlah: number }>(),
  ]);
  // Kolom non_muqim baru ada setelah SQL 0002 dijalankan; dashboard tidak
  // boleh ikut gagal sebelum itu, jadi hitungannya null bila belum siap.
  let nonMuqim: number | null = null;
  try {
    const row = await db
      .prepare(
        "SELECT COUNT(*) AS jumlah FROM siswa WHERE aktif = 1 AND non_muqim = 1",
      )
      .first<{ jumlah: number }>();
    nonMuqim = row?.jumlah ?? 0;
  } catch {
    nonMuqim = null;
  }
  // Ringkasan absensi hari ini baru ada setelah SQL 0004; sebelum itu null
  // dan dashboard tetap jalan.
  // Kelas umum baru ada setelah SQL 0005; sebelum itu null, dashboard jalan.
  // Tabel "kelas" lama kini berarti KELOMPOK (lihat catatan migrasi 0005).
  let kelasUmum: number | null = null;
  try {
    const row = await db
      .prepare("SELECT COUNT(*) AS jumlah FROM kelas_umum WHERE aktif = 1")
      .first<{ jumlah: number }>();
    kelasUmum = row?.jumlah ?? 0;
  } catch {
    kelasUmum = null;
  }
  let absensiHariIni: Awaited<ReturnType<typeof ringkasanAbsensiHariIni>> = null;
  try {
    absensiHariIni = await ringkasanAbsensiHariIni(db, kelas?.jumlah ?? 0);
  } catch {
    absensiHariIni = null;
  }
  return c.json({
    ok: true,
    hitungan: {
      siswa: siswa?.jumlah ?? 0,
      ustadz: ustadz?.jumlah ?? 0,
      kelas: kelas?.jumlah ?? 0,
      kelompok: kelas?.jumlah ?? 0,
      kelas_umum: kelasUmum,
      mapel: mapel?.jumlah ?? 0,
      pengguna: pengguna?.jumlah ?? 0,
      non_muqim: nonMuqim,
      absensi_hari_ini: absensiHariIni,
    },
  });
});

app.get("/api/pengaturan", requireAuth, requireRole("admin"), async (c) => {
  const pengaturan = await readPengaturan(c.env.DB);
  return c.json({
    ok: true,
    pengaturan: {
      nama_aplikasi: pengaturan.nama_aplikasi,
      nama_madrasah: pengaturan.nama_madrasah,
      tahun_ajaran: pengaturan.tahun_ajaran,
      semester: pengaturan.semester,
    },
    saklar: saklarPublik(pengaturan),
  });
});

app.put("/api/pengaturan", requireAuth, requireRole("admin"), async (c) => {
  const body = await readJson(c);
  const fields = ["nama_aplikasi", "nama_madrasah", "tahun_ajaran", "semester"] as const;
  const values: Record<string, string> = {};
  for (const field of fields) {
    const value = typeof body?.[field] === "string" ? body[field].trim() : "";
    if (!value) {
      return c.json({ ok: false, message: "Semua kolom profil aplikasi wajib diisi." }, 400);
    }
    if (value.length > 120) {
      return c.json({ ok: false, message: "Isian profil aplikasi terlalu panjang." }, 400);
    }
    values[field] = value;
  }
  if (!["Ganjil", "Genap"].includes(values.semester)) {
    return c.json({ ok: false, message: "Semester harus Ganjil atau Genap." }, 400);
  }
  for (const field of fields) await upsertPengaturan(c.env.DB, field, values[field]);
  return c.json({ ok: true, pengaturan: values, message: "Pengaturan tersimpan." });
});

app.get("/api/saklar", requireAuth, requireRole("admin"), async (c) => {
  const pengaturan = await readPengaturan(c.env.DB);
  return c.json({
    ok: true,
    saklar: saklarPublik(pengaturan),
  });
});

app.put("/api/saklar", requireAuth, requireRole("admin"), async (c) => {
  const body = await readJson(c);
  const menuInput = body?.menu;
  const fiturInput = body?.fitur;
  if (!menuInput || typeof menuInput !== "object" || !fiturInput || typeof fiturInput !== "object") {
    return c.json({ ok: false, message: "Data saklar tidak lengkap." }, 400);
  }
  const pengaturanAwal = await readPengaturan(c.env.DB);
  const menu = parseSaklarMenu(pengaturanAwal.saklar_menu);
  for (const key of MENU_KEYS) {
    if (menuInput[key] === undefined) continue;
    if (typeof menuInput[key] !== "boolean") {
      return c.json({ ok: false, message: `Saklar menu ${key} tidak valid.` }, 400);
    }
    menu[key] = menuInput[key];
  }
  // Kunci lama "master" diselaraskan: mati hanya bila kelas & kelompok mati.
  menu.master = menu.kelas || menu.kelompok;
  const fitur = { ...DEFAULT_SAKLAR_FITUR };
  for (const key of FITUR_KEYS) {
    if (typeof fiturInput[key] !== "boolean") {
      return c.json({ ok: false, message: `Saklar fitur ${key} tidak valid.` }, 400);
    }
    fitur[key] = fiturInput[key];
  }
  menu.dashboard = true;
  menu.pengaturan = true;
  // Saklar sesi absensi: klien lama yang belum mengirimnya tidak mengubah
  // nilai tersimpan; data lama tanpa kunci sesi dianggap semua aktif.
  const pengaturanLama = pengaturanAwal;
  const sesi = parseSaklarSesi(pengaturanLama.saklar_sesi_absensi);
  const sesiInput = body?.sesi_absensi;
  if (sesiInput !== undefined) {
    if (!sesiInput || typeof sesiInput !== "object" || Array.isArray(sesiInput)) {
      return c.json({ ok: false, message: "Data saklar sesi absensi tidak valid." }, 400);
    }
    for (const key of SESI_KEYS) {
      if (sesiInput[key] === undefined) continue;
      if (typeof sesiInput[key] !== "boolean") {
        return c.json(
          { ok: false, message: `Saklar sesi absensi ${key} tidak valid.` },
          400,
        );
      }
      sesi[key] = sesiInput[key];
    }
  }
  await upsertPengaturan(c.env.DB, "saklar_menu", JSON.stringify(menu));
  await upsertPengaturan(c.env.DB, "saklar_fitur", JSON.stringify(fitur));
  await upsertPengaturan(c.env.DB, "saklar_sesi_absensi", JSON.stringify(sesi));
  return c.json({
    ok: true,
    saklar: { menu, fitur, sesi_absensi: sesi },
    message: "Saklar menu dan fitur tersimpan.",
  });
});

app.get("/api/pengguna", requireAuth, requireRole("admin"), async (c) => {
  const result = await c.env.DB.prepare(
    "SELECT id, nama, username, role, aktif, created_at FROM users ORDER BY role, nama",
  ).all<Omit<UserRow, "password_hash" | "updated_at">>();
  const pengguna = (result.results ?? []).map((row) => ({
    id: row.id,
    nama: row.nama,
    username: row.username,
    role: row.role,
    aktif: row.aktif === 1,
    created_at: row.created_at,
  }));
  return c.json({ ok: true, pengguna });
});

app.post("/api/pengguna", requireAuth, requireRole("admin"), async (c) => {
  const body = await readJson(c);
  const nama = typeof body?.nama === "string" ? body.nama.trim() : "";
  const username = normalizeUsername(body?.username);
  if (nama.length < 3) {
    return c.json({ ok: false, message: "Nama pengguna minimal 3 karakter." }, 400);
  }
  const usernameError = validateUsername(username);
  if (usernameError) return c.json({ ok: false, message: usernameError }, 400);
  if (!isRole(body?.role)) {
    return c.json({ ok: false, message: "Peran pengguna tidak valid." }, 400);
  }
  const passwordError = validatePassword(body?.password);
  if (passwordError) return c.json({ ok: false, message: passwordError }, 400);
  const existing = await c.env.DB.prepare("SELECT id FROM users WHERE username = ?")
    .bind(username)
    .first<{ id: number }>();
  if (existing) {
    return c.json({ ok: false, message: "Username sudah dipakai pengguna lain." }, 409);
  }
  const passwordHash = await hashPassword(body?.password as string);
  const result = await c.env.DB.prepare(
    "INSERT INTO users (nama, username, password_hash, role, aktif) VALUES (?, ?, ?, ?, 1)",
  )
    .bind(nama, username, passwordHash, body.role)
    .run();
  const row = await c.env.DB.prepare("SELECT * FROM users WHERE id = ?")
    .bind(result.meta.last_row_id)
    .first<UserRow>();
  return c.json(
    {
      ok: true,
      pengguna: row ? publicUser(row) : null,
      message: "Pengguna berhasil ditambahkan.",
    },
    201,
  );
});

app.put("/api/pengguna/:id", requireAuth, requireRole("admin"), async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id < 1) {
    return c.json({ ok: false, message: "ID pengguna tidak valid." }, 400);
  }
  const body = await readJson(c);
  const existing = await c.env.DB.prepare("SELECT * FROM users WHERE id = ?")
    .bind(id)
    .first<UserRow>();
  if (!existing) {
    return c.json({ ok: false, message: "Pengguna tidak ditemukan." }, 404);
  }
  const nama = typeof body?.nama === "string" ? body.nama.trim() : existing.nama;
  if (nama.length < 3) {
    return c.json({ ok: false, message: "Nama pengguna minimal 3 karakter." }, 400);
  }
  const role = body?.role === undefined ? existing.role : body.role;
  if (!isRole(role)) {
    return c.json({ ok: false, message: "Peran pengguna tidak valid." }, 400);
  }
  const aktif =
    body?.aktif === undefined ? existing.aktif === 1 : body.aktif === true;
  const currentUser = c.get("user");
  if (currentUser.id === id && (role !== "admin" || !aktif)) {
    return c.json(
      {
        ok: false,
        message: "Anda tidak dapat menurunkan peran atau menonaktifkan akun sendiri.",
      },
      400,
    );
  }
  await c.env.DB.prepare(
    "UPDATE users SET nama = ?, role = ?, aktif = ?, updated_at = datetime('now') WHERE id = ?",
  )
    .bind(nama, role, aktif ? 1 : 0, id)
    .run();
  const row = await c.env.DB.prepare("SELECT * FROM users WHERE id = ?")
    .bind(id)
    .first<UserRow>();
  return c.json({
    ok: true,
    pengguna: row ? publicUser(row) : null,
    message: "Pengguna berhasil diperbarui.",
  });
});

app.post(
  "/api/pengguna/:id/reset-password",
  requireAuth,
  requireRole("admin"),
  async (c) => {
    const id = Number(c.req.param("id"));
    if (!Number.isInteger(id) || id < 1) {
      return c.json({ ok: false, message: "ID pengguna tidak valid." }, 400);
    }
    const body = await readJson(c);
    const passwordError = validatePassword(body?.password);
    if (passwordError) return c.json({ ok: false, message: passwordError }, 400);
    const existing = await c.env.DB.prepare("SELECT id FROM users WHERE id = ?")
      .bind(id)
      .first<{ id: number }>();
    if (!existing) {
      return c.json({ ok: false, message: "Pengguna tidak ditemukan." }, 404);
    }
    const passwordHash = await hashPassword(body?.password as string);
    await c.env.DB.prepare(
      "UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?",
    )
      .bind(passwordHash, id)
      .run();
    return c.json({ ok: true, message: "Password pengguna berhasil direset." });
  },
);

// ===== Tahap 2: data master, siswa, ustadz, Excel =====

const PERAN_TULIS: Role[] = ["admin", "pengelola"];

function requireFitur(fitur: FiturKey, label: string) {
  return async (c: Context<{ Bindings: Env; Variables: Variables }>, next: Next) => {
    const pengaturan = await readPengaturan(c.env.DB);
    if (!parseSaklarFitur(pengaturan.saklar_fitur)[fitur]) {
      return c.json(
        {
          ok: false,
          message: `Fitur ${label} sedang dinonaktifkan di Pengaturan. Hubungi admin untuk mengaktifkannya.`,
        },
        403,
      );
    }
    await next();
  };
}

function requireMenu(menu: MenuKey, label: string) {
  return async (c: Context<{ Bindings: Env; Variables: Variables }>, next: Next) => {
    const pengaturan = await readPengaturan(c.env.DB);
    if (!parseSaklarMenu(pengaturan.saklar_menu)[menu]) {
      return c.json(
        {
          ok: false,
          message: `Menu ${label} sedang dinonaktifkan di Pengaturan. Hubungi admin untuk mengaktifkannya.`,
        },
        403,
      );
    }
    await next();
  };
}

const requireMenuKelas = requireMenu("kelas", "Kelas");
const requireMenuKelompok = requireMenu("kelompok", "Kelompok");

// ===== Kelas umum + Kelompok (migrasi 0005) =====
// Desain migrasi paling aman untuk data live: tabel lama "kelas" TIDAK
// di-rename dan tetap menjadi KELOMPOK pembelajaran unggulan secara
// internal (siswa.kelas_id = kelompok utama, siswa_kelas_hari.kelas_id =
// kelompok cabang, absensi.kelas_id = kelompok efektif). Dengan begitu
// data kelompok/cabang/absensi yang sudah ada tidak disentuh sama sekali.
// Kelas umum (7A..9F pagi dan kelas Aliyah) adalah tabel BARU kelas_umum
// dan kolom baru siswa.kelas_umum_id. Label UI memakai Kelas/Kelompok.

const PESAN_SQL_0005 =
  "Menu Kelas (kelas umum) belum siap. Jalankan dulu isi file migrations/0005_kelas_umum_kelompok.sql sekali di D1 Console, lalu muat ulang halaman ini.";

async function kelasUmumSiap(db: D1Database): Promise<boolean> {
  const [tabel, kolom] = await Promise.all([
    db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'kelas_umum'",
      )
      .first<{ name: string }>(),
    db
      .prepare("SELECT name FROM pragma_table_info('siswa') WHERE name = 'kelas_umum_id'")
      .first<{ name: string }>(),
  ]);
  return Boolean(tabel && kolom);
}

// Kolom siswa.non_muqim baru ada setelah SQL 0002; sebelum itu semua
// siswa dianggap muqim (0) agar menu lain tetap jalan.
async function kolomNonMuqimAda(db: D1Database): Promise<boolean> {
  const kolom = await db
    .prepare("SELECT name FROM pragma_table_info('siswa') WHERE name = 'non_muqim'")
    .first<{ name: string }>();
  return Boolean(kolom);
}

async function pilihNonMuqim(db: D1Database): Promise<string> {
  return (await kolomNonMuqimAda(db)) ? "s.non_muqim," : "0 AS non_muqim,";
}

// ===== Mapel ustadz centang banyak (migrasi 0006) =====
// Satu ustadz bisa mengajar lebih dari satu mapel/program. Centangan
// disimpan di tabel penghubung ustadz_mapel; kolom lama ustadz.mapel_id
// dipertahankan sebagai mapel pertama agar data lama dan aplikasi sebelum
// SQL 0006 tetap jalan dengan mapel tunggal.

const PESAN_SQL_0006 =
  "Mapel ustadz lebih dari satu belum siap. Jalankan dulu isi file migrations/0006_ustadz_mapel.sql sekali di D1 Console, lalu muat ulang halaman ini.";

async function ustadzMapelSiap(db: D1Database): Promise<boolean> {
  const tabel = await db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'ustadz_mapel'",
    )
    .first<{ name: string }>();
  return Boolean(tabel);
}

function requireKelasUmumSiap() {
  return async (c: Context<{ Bindings: Env; Variables: Variables }>, next: Next) => {
    if (!(await kelasUmumSiap(c.env.DB))) {
      return c.json({ ok: false, kode: "sql_0005_belum", message: PESAN_SQL_0005 }, 503);
    }
    await next();
  };
}

// ===== Cabang kelompok per hari (migrasi 0003) =====
// Kelompok utama siswa tetap siswa.kelas_id. Baris siswa_kelas_hari berarti
// pada hari itu siswa ikut kelompok cabang, menimpa kelompok utamanya.

const NAMA_HARI = [
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
  "Minggu",
] as const;

const PESAN_SQL_0003 =
  "Fitur cabang kelompok per hari belum siap. Jalankan dulu isi file migrations/0003_kelas_cabang.sql sekali di D1 Console, lalu muat ulang halaman ini.";

async function cabangSiap(db: D1Database): Promise<boolean> {
  const tabel = await db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'siswa_kelas_hari'",
    )
    .first<{ name: string }>();
  return Boolean(tabel);
}

function requireCabangSiap() {
  return async (c: Context<{ Bindings: Env; Variables: Variables }>, next: Next) => {
    if (!(await cabangSiap(c.env.DB))) {
      return c.json({ ok: false, kode: "sql_0003_belum", message: PESAN_SQL_0003 }, 503);
    }
    await next();
  };
}

function hariDariNilai(value: unknown): number | null {
  const hari = Number(value);
  return Number.isInteger(hari) && hari >= 1 && hari <= 7 ? hari : null;
}

function hariDariTanggal(tanggal: string): number {
  const hariJs = new Date(`${tanggal}T00:00:00Z`).getUTCDay();
  return hariJs === 0 ? 7 : hariJs;
}

function hariIniJakarta(): number {
  const nama = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    timeZone: "Asia/Jakarta",
  }).format(new Date());
  const peta: Record<string, number> = {
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
    Sun: 7,
  };
  return peta[nama] ?? 1;
}

function tanggalHariIniJakarta(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

const PESAN_SQL_0004 =
  "Menu Absensi belum siap. Jalankan dulu isi file migrations/0004_absensi.sql sekali di D1 Console, lalu muat ulang halaman ini.";

async function absensiSiap(db: D1Database): Promise<boolean> {
  const tabel = await db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'absensi'",
    )
    .first<{ name: string }>();
  return Boolean(tabel);
}

async function ringkasanAbsensiHariIni(db: D1Database, totalKelas: number) {
  if (!(await absensiSiap(db))) return null;
  const tanggal = tanggalHariIniJakarta();
  const result = await db
    .prepare(
      `SELECT sesi, COUNT(DISTINCT kelas_id) AS kelas_sudah,
              SUM(CASE WHEN status = 'H' THEN 1 ELSE 0 END) AS hadir,
              SUM(CASE WHEN status = 'S' THEN 1 ELSE 0 END) AS sakit,
              SUM(CASE WHEN status = 'I' THEN 1 ELSE 0 END) AS izin,
              SUM(CASE WHEN status = 'A' THEN 1 ELSE 0 END) AS alpa
       FROM absensi WHERE tanggal = ? GROUP BY sesi`,
    )
    .bind(tanggal)
    .all<{
      sesi: SesiAbsensi;
      kelas_sudah: number;
      hadir: number;
      sakit: number;
      izin: number;
      alpa: number;
    }>();
  const sesi = {
    pagi: { kelas_sudah: 0, hadir: 0, sakit: 0, izin: 0, alpa: 0 },
    sore: { kelas_sudah: 0, hadir: 0, sakit: 0, izin: 0, alpa: 0 },
    malam: { kelas_sudah: 0, hadir: 0, sakit: 0, izin: 0, alpa: 0 },
  };
  for (const row of result.results ?? []) {
    if (row.sesi in sesi) {
      sesi[row.sesi] = {
        kelas_sudah: row.kelas_sudah,
        hadir: row.hadir,
        sakit: row.sakit,
        izin: row.izin,
        alpa: row.alpa,
      };
    }
  }
  return { tanggal, total_kelas: totalKelas, sesi };
}

type CabangRow = {
  siswa_id: number;
  hari: number;
  kelas_id: number;
  kelas_nama: string;
};

async function ambilSemuaCabang(db: D1Database): Promise<Map<number, CabangRow[]>> {
  const result = await db
    .prepare(
      `SELECT h.siswa_id, h.hari, h.kelas_id, k.nama AS kelas_nama
       FROM siswa_kelas_hari h JOIN kelas k ON k.id = h.kelas_id
       ORDER BY h.hari`,
    )
    .all<CabangRow>();
  const peta = new Map<number, CabangRow[]>();
  for (const row of result.results ?? []) {
    const daftar = peta.get(row.siswa_id) ?? [];
    daftar.push(row);
    peta.set(row.siswa_id, daftar);
  }
  return peta;
}

function cabangPublik(rows: CabangRow[] | undefined) {
  return (rows ?? []).map((row) => ({
    hari: row.hari,
    nama_hari: NAMA_HARI[row.hari - 1],
    kelas_id: row.kelas_id,
    kelas_nama: row.kelas_nama,
  }));
}

function teksWajib(value: unknown, maks = 160): string {
  return typeof value === "string" ? value.trim().slice(0, maks) : "";
}

function teksOpsional(value: unknown, maks = 300): string | null {
  const teks = teksWajib(value, maks);
  return teks ? teks : null;
}

function idOpsional(value: unknown): number | null | undefined {
  if (value === null || value === undefined || value === "") return null;
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : undefined;
}

function aktifDari(value: unknown, bawaan = true): boolean {
  if (value === undefined || value === null) return bawaan;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  if (typeof value === "string") {
    const v = value.trim().toLowerCase();
    if (["ya", "aktif", "true", "1"].includes(v)) return true;
    if (["tidak", "nonaktif", "false", "0"].includes(v)) return false;
  }
  return bawaan;
}

function jenisKelaminDari(value: unknown): "L" | "P" | null | undefined {
  const teks = teksWajib(value, 20).toUpperCase();
  if (!teks) return null;
  if (teks === "L" || teks === "LAKI-LAKI" || teks === "LAKI LAKI") return "L";
  if (teks === "P" || teks === "PEREMPUAN") return "P";
  return undefined;
}

function tanggalValid(value: string | null): boolean {
  if (!value) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const tanggal = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(tanggal.getTime()) && tanggal.toISOString().slice(0, 10) === value;
}

function paginasi(c: Context) {
  const halaman = Math.max(1, Math.floor(Number(c.req.query("halaman")) || 1));
  const perHalaman = Math.min(
    100,
    Math.max(5, Math.floor(Number(c.req.query("per_halaman")) || 20)),
  );
  return { halaman, perHalaman, offset: (halaman - 1) * perHalaman };
}

function hasilPaginasi(total: number, halaman: number, perHalaman: number) {
  return {
    total,
    halaman,
    per_halaman: perHalaman,
    total_halaman: Math.max(1, Math.ceil(total / perHalaman)),
  };
}

function saringAktif(c: Context, alias: string): string {
  const aktif = c.req.query("aktif");
  if (aktif === "1") return `${alias}.aktif = 1`;
  if (aktif === "0") return `${alias}.aktif = 0`;
  return "1 = 1";
}

type KelasRow = {
  id: number;
  nama: string;
  tingkat: string | null;
  wali_kelas: string | null;
  aktif: number;
  jumlah_siswa?: number;
  cabang_masuk_hari_ini?: number | null;
  cabang_keluar_hari_ini?: number | null;
};

type MapelRow = {
  id: number;
  nama: string;
  kode: string | null;
  aktif: number;
  jumlah_ustadz?: number;
};

function kelasPublik(row: KelasRow) {
  const masuk = row.cabang_masuk_hari_ini ?? null;
  const keluar = row.cabang_keluar_hari_ini ?? null;
  return {
    id: row.id,
    nama: row.nama,
    tingkat: row.tingkat,
    wali_kelas: row.wali_kelas,
    aktif: row.aktif === 1,
    jumlah_siswa: row.jumlah_siswa ?? 0,
    cabang_masuk_hari_ini: masuk,
    cabang_keluar_hari_ini: keluar,
    jumlah_efektif_hari_ini:
      masuk === null || keluar === null
        ? null
        : (row.jumlah_siswa ?? 0) - keluar + masuk,
  };
}

function mapelPublik(row: MapelRow) {
  return {
    id: row.id,
    nama: row.nama,
    kode: row.kode,
    aktif: row.aktif === 1,
    jumlah_ustadz: row.jumlah_ustadz ?? 0,
  };
}

app.get("/api/kelas", requireAuth, async (c) => {
  const cari = (c.req.query("cari") ?? "").trim();
  const where = [saringAktif(c, "k")];
  const bind: unknown[] = [];
  if (cari) {
    where.push("(k.nama LIKE ? OR k.tingkat LIKE ? OR k.wali_kelas LIKE ?)");
    const pola = `%${cari}%`;
    bind.push(pola, pola, pola);
  }
  const result = await c.env.DB.prepare(
    `SELECT k.*, (SELECT COUNT(*) FROM siswa s WHERE s.kelas_id = k.id AND s.aktif = 1) AS jumlah_siswa
     FROM kelas k WHERE ${where.join(" AND ")} ORDER BY k.aktif DESC, k.nama COLLATE NOCASE`,
  )
    .bind(...bind)
    .all<KelasRow>();
  const daftarKelas = result.results ?? [];
  // Hitungan cabang hari ini hanya bila SQL 0003 sudah dijalankan;
  // sebelum itu nilainya null dan daftar kelas tetap jalan.
  if (await cabangSiap(c.env.DB)) {
    const hari = hariIniJakarta();
    const [masuk, keluar] = await Promise.all([
      c.env.DB.prepare(
        `SELECT h.kelas_id AS id, COUNT(*) AS jumlah
         FROM siswa_kelas_hari h JOIN siswa s ON s.id = h.siswa_id AND s.aktif = 1
         WHERE h.hari = ? AND (s.kelas_id IS NULL OR s.kelas_id <> h.kelas_id)
         GROUP BY h.kelas_id`,
      )
        .bind(hari)
        .all<{ id: number; jumlah: number }>(),
      c.env.DB.prepare(
        `SELECT s.kelas_id AS id, COUNT(*) AS jumlah
         FROM siswa_kelas_hari h JOIN siswa s ON s.id = h.siswa_id AND s.aktif = 1
         WHERE h.hari = ? AND s.kelas_id IS NOT NULL AND s.kelas_id <> h.kelas_id
         GROUP BY s.kelas_id`,
      )
        .bind(hari)
        .all<{ id: number; jumlah: number }>(),
    ]);
    const petaMasuk = new Map((masuk.results ?? []).map((r) => [r.id, r.jumlah]));
    const petaKeluar = new Map((keluar.results ?? []).map((r) => [r.id, r.jumlah]));
    for (const row of daftarKelas) {
      row.cabang_masuk_hari_ini = petaMasuk.get(row.id) ?? 0;
      row.cabang_keluar_hari_ini = petaKeluar.get(row.id) ?? 0;
    }
  }
  const publik = daftarKelas.map(kelasPublik);
  return c.json({ ok: true, kelas: publik, kelompok: publik });
});

async function simpanKelas(
  c: Context<{ Bindings: Env; Variables: Variables }>,
  id: number | null,
) {
  const body = await readJson(c);
  const nama = teksWajib(body?.nama, 80);
  if (nama.length < 2) {
    return c.json({ ok: false, message: "Nama kelompok minimal 2 karakter." }, 400);
  }
  const duplikat = await c.env.DB.prepare(
    "SELECT id FROM kelas WHERE nama = ? COLLATE NOCASE AND (? IS NULL OR id <> ?)",
  )
    .bind(nama, id, id)
    .first<{ id: number }>();
  if (duplikat) {
    return c.json(
      { ok: false, message: `Kelompok "${nama}" sudah ada.` },
      409,
    );
  }
  const tingkat = teksOpsional(body?.tingkat, 40);
  const waliKelas = teksOpsional(body?.wali_kelas, 120);
  const aktif = aktifDari(body?.aktif) ? 1 : 0;
  let kelasId = id;
  if (id === null) {
    const result = await c.env.DB.prepare(
      "INSERT INTO kelas (nama, tingkat, wali_kelas, aktif) VALUES (?, ?, ?, ?)",
    )
      .bind(nama, tingkat, waliKelas, aktif)
      .run();
    kelasId = Number(result.meta.last_row_id);
  } else {
    const ada = await c.env.DB.prepare("SELECT id FROM kelas WHERE id = ?")
      .bind(id)
      .first<{ id: number }>();
    if (!ada) return c.json({ ok: false, message: "Kelompok tidak ditemukan." }, 404);
    await c.env.DB.prepare(
      "UPDATE kelas SET nama = ?, tingkat = ?, wali_kelas = ?, aktif = ?, updated_at = datetime('now') WHERE id = ?",
    )
      .bind(nama, tingkat, waliKelas, aktif, id)
      .run();
  }
  const row = await c.env.DB.prepare(
    `SELECT k.*, (SELECT COUNT(*) FROM siswa s WHERE s.kelas_id = k.id AND s.aktif = 1) AS jumlah_siswa
     FROM kelas k WHERE k.id = ?`,
  )
    .bind(kelasId)
    .first<KelasRow>();
  return c.json(
    {
      ok: true,
      kelas: row ? kelasPublik(row) : null,
      message: id === null ? "Kelas/kelompok ditambahkan." : "Kelas/kelompok diperbarui.",
    },
    id === null ? 201 : 200,
  );
}

app.post("/api/kelas", requireAuth, requireRole(...PERAN_TULIS), requireMenuKelompok, (c) => simpanKelas(c, null));

app.put("/api/kelas/:id", requireAuth, requireRole(...PERAN_TULIS), requireMenuKelompok, (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id < 1) {
    return c.json({ ok: false, message: "ID kelas tidak valid." }, 400);
  }
  return simpanKelas(c, id);
});

app.delete("/api/kelas/:id", requireAuth, requireRole(...PERAN_TULIS), requireMenuKelompok, async (c) => {
  const id = Number(c.req.param("id"));
  const ada = await c.env.DB.prepare("SELECT id, nama FROM kelas WHERE id = ?")
    .bind(id)
    .first<{ id: number; nama: string }>();
  if (!ada) return c.json({ ok: false, message: "Kelompok tidak ditemukan." }, 404);
  const pernyataan = [
    c.env.DB.prepare("UPDATE siswa SET kelas_id = NULL WHERE kelas_id = ?").bind(id),
  ];
  if (await cabangSiap(c.env.DB)) {
    pernyataan.push(
      c.env.DB.prepare("DELETE FROM siswa_kelas_hari WHERE kelas_id = ?").bind(id),
    );
  }
  if (await absensiSiap(c.env.DB)) {
    pernyataan.push(
      c.env.DB.prepare("DELETE FROM absensi WHERE kelas_id = ?").bind(id),
    );
  }
  if (await raporSiap(c.env.DB)) {
    pernyataan.push(
      c.env.DB.prepare("DELETE FROM rapor_nilai WHERE kelompok_id = ?").bind(id),
    );
  }
  pernyataan.push(c.env.DB.prepare("DELETE FROM kelas WHERE id = ?").bind(id));
  await c.env.DB.batch(pernyataan);
  return c.json({
    ok: true,
    message: `Kelompok "${ada.nama}" dihapus. Siswa di dalamnya kini belum berkelompok, cabang hari tertentu ke kelompok ini dan nilai rapor yang diinput lewat kelompok ini ikut dibersihkan.`,
  });
});


// ===== Kelas umum (migrasi 0005): 7A..9F pagi + kelas Aliyah =====

type KelasUmumRow = {
  id: number;
  nama: string;
  tingkat: string | null;
  wali_kelas: string | null;
  aktif: number;
  jumlah_siswa?: number;
};

function kelasUmumPublik(row: KelasUmumRow) {
  return {
    id: row.id,
    nama: row.nama,
    tingkat: row.tingkat,
    wali_kelas: row.wali_kelas,
    aktif: row.aktif === 1,
    jumlah_siswa: row.jumlah_siswa ?? 0,
  };
}

app.get("/api/kelas-umum", requireAuth, requireKelasUmumSiap(), async (c) => {
  const cari = (c.req.query("cari") ?? "").trim();
  const where = [saringAktif(c, "ku")];
  const bind: unknown[] = [];
  if (cari) {
    where.push("(ku.nama LIKE ? OR ku.tingkat LIKE ? OR ku.wali_kelas LIKE ?)");
    const pola = `%${cari}%`;
    bind.push(pola, pola, pola);
  }
  const result = await c.env.DB.prepare(
    `SELECT ku.*, (SELECT COUNT(*) FROM siswa s WHERE s.kelas_umum_id = ku.id AND s.aktif = 1) AS jumlah_siswa
     FROM kelas_umum ku WHERE ${where.join(" AND ")}
     ORDER BY ku.aktif DESC, ku.nama COLLATE NOCASE`,
  )
    .bind(...bind)
    .all<KelasUmumRow>();
  return c.json({
    ok: true,
    kelas_umum: (result.results ?? []).map(kelasUmumPublik),
  });
});

async function simpanKelasUmum(
  c: Context<{ Bindings: Env; Variables: Variables }>,
  id: number | null,
) {
  const body = await readJson(c);
  const nama = teksWajib(body?.nama, 80);
  if (nama.length < 2) {
    return c.json({ ok: false, message: "Nama kelas umum minimal 2 karakter." }, 400);
  }
  const duplikat = await c.env.DB.prepare(
    "SELECT id FROM kelas_umum WHERE nama = ? COLLATE NOCASE AND (? IS NULL OR id <> ?)",
  )
    .bind(nama, id, id)
    .first<{ id: number }>();
  if (duplikat) {
    return c.json({ ok: false, message: `Kelas umum "${nama}" sudah ada.` }, 409);
  }
  const tingkat = teksOpsional(body?.tingkat, 40);
  const waliKelas = teksOpsional(body?.wali_kelas, 120);
  const aktif = aktifDari(body?.aktif) ? 1 : 0;
  let kelasUmumId = id;
  if (id === null) {
    const result = await c.env.DB.prepare(
      "INSERT INTO kelas_umum (nama, tingkat, wali_kelas, aktif) VALUES (?, ?, ?, ?)",
    )
      .bind(nama, tingkat, waliKelas, aktif)
      .run();
    kelasUmumId = Number(result.meta.last_row_id);
  } else {
    const ada = await c.env.DB.prepare("SELECT id FROM kelas_umum WHERE id = ?")
      .bind(id)
      .first<{ id: number }>();
    if (!ada) return c.json({ ok: false, message: "Kelas umum tidak ditemukan." }, 404);
    await c.env.DB.prepare(
      "UPDATE kelas_umum SET nama = ?, tingkat = ?, wali_kelas = ?, aktif = ?, updated_at = datetime('now') WHERE id = ?",
    )
      .bind(nama, tingkat, waliKelas, aktif, id)
      .run();
  }
  const row = await c.env.DB.prepare(
    `SELECT ku.*, (SELECT COUNT(*) FROM siswa s WHERE s.kelas_umum_id = ku.id AND s.aktif = 1) AS jumlah_siswa
     FROM kelas_umum ku WHERE ku.id = ?`,
  )
    .bind(kelasUmumId)
    .first<KelasUmumRow>();
  return c.json(
    {
      ok: true,
      kelas_umum: row ? kelasUmumPublik(row) : null,
      message: id === null ? "Kelas umum ditambahkan." : "Kelas umum diperbarui.",
    },
    id === null ? 201 : 200,
  );
}

app.post(
  "/api/kelas-umum",
  requireAuth,
  requireRole(...PERAN_TULIS),
  requireMenuKelas,
  requireKelasUmumSiap(),
  (c) => simpanKelasUmum(c, null),
);

app.put(
  "/api/kelas-umum/:id",
  requireAuth,
  requireRole(...PERAN_TULIS),
  requireMenuKelas,
  requireKelasUmumSiap(),
  (c) => {
    const id = Number(c.req.param("id"));
    if (!Number.isInteger(id) || id < 1) {
      return c.json({ ok: false, message: "ID kelas umum tidak valid." }, 400);
    }
    return simpanKelasUmum(c, id);
  },
);

app.delete(
  "/api/kelas-umum/:id",
  requireAuth,
  requireRole(...PERAN_TULIS),
  requireMenuKelas,
  requireKelasUmumSiap(),
  async (c) => {
    const id = Number(c.req.param("id"));
    const ada = await c.env.DB.prepare("SELECT id, nama FROM kelas_umum WHERE id = ?")
      .bind(id)
      .first<{ id: number; nama: string }>();
    if (!ada) return c.json({ ok: false, message: "Kelas umum tidak ditemukan." }, 404);
    await c.env.DB.batch([
      c.env.DB.prepare("UPDATE siswa SET kelas_umum_id = NULL WHERE kelas_umum_id = ?").bind(id),
      c.env.DB.prepare("DELETE FROM kelas_umum WHERE id = ?").bind(id),
    ]);
    return c.json({
      ok: true,
      message: `Kelas umum "${ada.nama}" dihapus. Siswa di dalamnya kini belum berkelas umum; kelompoknya tidak berubah.`,
    });
  },
);

// Anggota kelas umum: centang masuk-keluar untuk koreksi.
app.get(
  "/api/kelas-umum/:id/anggota",
  requireAuth,
  requireRole(...PERAN_TULIS),
  requireKelasUmumSiap(),
  async (c) => {
    const kelasUmumId = Number(c.req.param("id"));
    const kelasUmum = await c.env.DB.prepare(
      "SELECT id, nama, aktif FROM kelas_umum WHERE id = ?",
    )
      .bind(kelasUmumId)
      .first<{ id: number; nama: string; aktif: number }>();
    if (!kelasUmum) {
      return c.json({ ok: false, message: "Kelas umum tidak ditemukan." }, 404);
    }
    const [daftar, anggota] = await Promise.all([
      c.env.DB.prepare(
        `SELECT s.id, s.nis, s.nisn, s.nama, s.jenis_kelamin, s.kelas_umum_id,
                ku.nama AS kelas_umum_nama, k.nama AS kelompok_nama, s.aktif
         FROM siswa s
         LEFT JOIN kelas_umum ku ON ku.id = s.kelas_umum_id
         LEFT JOIN kelas k ON k.id = s.kelas_id
         ORDER BY (s.kelas_umum_id = ?) DESC, s.aktif DESC, s.nama COLLATE NOCASE
         LIMIT ?`,
      )
        .bind(kelasUmumId, MAKS_ANGGOTA_KELAS)
        .all<{
          id: number;
          nis: string | null;
          nisn: string | null;
          nama: string;
          jenis_kelamin: string | null;
          kelas_umum_id: number | null;
          kelas_umum_nama: string | null;
          kelompok_nama: string | null;
          aktif: number;
        }>(),
      c.env.DB.prepare("SELECT id FROM siswa WHERE kelas_umum_id = ? ORDER BY nama COLLATE NOCASE")
        .bind(kelasUmumId)
        .all<{ id: number }>(),
    ]);
    const siswa = (daftar.results ?? []).map((row) => ({
      id: row.id,
      nis: row.nis,
      nisn: row.nisn,
      nama: row.nama,
      jenis_kelamin: row.jenis_kelamin,
      kelas_umum_id: row.kelas_umum_id,
      kelas_umum_nama: row.kelas_umum_nama,
      kelompok_nama: row.kelompok_nama,
      aktif: row.aktif === 1,
      anggota: row.kelas_umum_id === kelasUmumId,
    }));
    return c.json({
      ok: true,
      kelas_umum: { id: kelasUmum.id, nama: kelasUmum.nama, aktif: kelasUmum.aktif === 1 },
      siswa,
      anggota_ids: (anggota.results ?? []).map((row) => row.id),
      total: siswa.length,
    });
  },
);

app.put(
  "/api/kelas-umum/:id/anggota",
  requireAuth,
  requireRole(...PERAN_TULIS),
  requireMenuKelas,
  requireKelasUmumSiap(),
  async (c) => {
    const kelasUmumId = Number(c.req.param("id"));
    const kelasUmum = await c.env.DB.prepare("SELECT id, nama FROM kelas_umum WHERE id = ?")
      .bind(kelasUmumId)
      .first<{ id: number; nama: string }>();
    if (!kelasUmum) {
      return c.json({ ok: false, message: "Kelas umum tidak ditemukan." }, 404);
    }
    const body = await readJson(c);
    const mentah = body?.siswa_ids;
    if (!Array.isArray(mentah) || mentah.length > MAKS_ANGGOTA_KELAS) {
      return c.json({ ok: false, message: "Daftar siswa terpilih tidak valid." }, 400);
    }
    const terpilih: number[] = [];
    const terlihat = new Set<number>();
    for (const nilai of mentah) {
      const id = Number(nilai);
      if (!Number.isInteger(id) || id < 1) {
        return c.json({ ok: false, message: "Ada ID siswa yang tidak valid dalam pilihan." }, 400);
      }
      if (!terlihat.has(id)) {
        terlihat.add(id);
        terpilih.push(id);
      }
    }
    const asal = new Map<number, number | null>();
    for (let i = 0; i < terpilih.length; i += 50) {
      const potongan = terpilih.slice(i, i + 50);
      const tanda = potongan.map(() => "?").join(", ");
      const rows = await c.env.DB.prepare(
        `SELECT id, kelas_umum_id FROM siswa WHERE id IN (${tanda})`,
      )
        .bind(...potongan)
        .all<{ id: number; kelas_umum_id: number | null }>();
      for (const row of rows.results ?? []) asal.set(row.id, row.kelas_umum_id);
    }
    if (asal.size !== terpilih.length) {
      return c.json(
        { ok: false, message: "Ada siswa yang tidak ditemukan. Muat ulang daftar lalu coba lagi." },
        400,
      );
    }
    const lamaRows = await c.env.DB.prepare("SELECT id FROM siswa WHERE kelas_umum_id = ?")
      .bind(kelasUmumId)
      .all<{ id: number }>();
    const lamaIds = new Set((lamaRows.results ?? []).map((row) => row.id));
    let masuk = 0;
    let pindah = 0;
    for (const id of terpilih) {
      if (lamaIds.has(id)) continue;
      if (asal.get(id) === null) masuk += 1;
      else pindah += 1;
    }
    const keluar = [...lamaIds].filter((id) => !terlihat.has(id)).length;
    const pernyataan = [
      c.env.DB.prepare(
        "UPDATE siswa SET kelas_umum_id = NULL, updated_at = datetime('now') WHERE kelas_umum_id = ?",
      ).bind(kelasUmumId),
    ];
    for (let i = 0; i < terpilih.length; i += 50) {
      const potongan = terpilih.slice(i, i + 50);
      const tanda = potongan.map(() => "?").join(", ");
      pernyataan.push(
        c.env.DB.prepare(
          `UPDATE siswa SET kelas_umum_id = ?, updated_at = datetime('now') WHERE id IN (${tanda})`,
        ).bind(kelasUmumId, ...potongan),
      );
    }
    await c.env.DB.batch(pernyataan);
    const ringkas: string[] = [];
    if (masuk > 0) ringkas.push(`${masuk} siswa masuk`);
    if (pindah > 0) ringkas.push(`${pindah} siswa pindah dari kelas umum lain`);
    if (keluar > 0) ringkas.push(`${keluar} siswa keluar dari kelas umum ini`);
    return c.json({
      ok: true,
      kelas_umum: { id: kelasUmum.id, nama: kelasUmum.nama },
      anggota_ids: terpilih,
      total_anggota: terpilih.length,
      masuk,
      pindah,
      keluar,
      message:
        ringkas.length > 0
          ? `Anggota kelas umum "${kelasUmum.nama}" disimpan: ${ringkas.join(", ")}. Sekarang ${terpilih.length} siswa.`
          : `Anggota kelas umum "${kelasUmum.nama}" tidak berubah (${terpilih.length} siswa).`,
    });
  },
);

// ===== Anggota kelompok: centang masuk-keluar =====

const MAKS_ANGGOTA_KELAS = 1000;

type SiswaAnggotaRow = {
  id: number;
  nis: string | null;
  nisn: string | null;
  nama: string;
  jenis_kelamin: string | null;
  kelas_id: number | null;
  kelas_nama: string | null;
  kelas_umum_nama: string | null;
  aktif: number;
};

function escapeLike(teks: string): string {
  return teks.replace(/[\\%_]/g, (karakter) => `\\${karakter}`);
}

async function ambilKelasAtau404(
  c: Context<{ Bindings: Env; Variables: Variables }>,
  id: number,
) {
  if (!Number.isInteger(id) || id < 1) return null;
  return c.env.DB.prepare("SELECT id, nama, aktif FROM kelas WHERE id = ?")
    .bind(id)
    .first<{ id: number; nama: string; aktif: number }>();
}

app.get(
  "/api/kelas/:id/anggota",
  requireAuth,
  requireRole(...PERAN_TULIS),
  requireMenuKelompok,
  async (c) => {
    const kelasId = Number(c.req.param("id"));
    const kelas = await ambilKelasAtau404(c, kelasId);
    if (!kelas) {
      return c.json({ ok: false, message: "Kelompok tidak ditemukan." }, 404);
    }
    const saring = (c.req.query("saring") ?? "semua").trim().toLowerCase();
    if (!["semua", "anggota", "belum", "lain"].includes(saring)) {
      return c.json(
        {
          ok: false,
          message: "Saringan tidak dikenal. Gunakan semua, anggota, belum, atau lain.",
        },
        400,
      );
    }
    const cari = (c.req.query("cari") ?? "").trim().slice(0, 100);
    const where: string[] = [];
    const bind: unknown[] = [];
    if (saring === "anggota") {
      where.push("s.kelas_id = ?");
      bind.push(kelasId);
    } else if (saring === "belum") {
      where.push("s.kelas_id IS NULL");
    } else if (saring === "lain") {
      where.push("s.kelas_id IS NOT NULL AND s.kelas_id <> ?");
      bind.push(kelasId);
    }
    if (cari) {
      where.push(
        "(s.nama LIKE ? ESCAPE '\\' OR s.nis LIKE ? ESCAPE '\\' OR s.nisn LIKE ? ESCAPE '\\')",
      );
      const pola = `%${escapeLike(cari)}%`;
      bind.push(pola, pola, pola);
    }
    const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
    const kelasUmumAda = await kelasUmumSiap(c.env.DB);
    const [daftar, anggota] = await Promise.all([
      c.env.DB.prepare(
        `SELECT s.id, s.nis, s.nisn, s.nama, s.jenis_kelamin, s.kelas_id,
                k.nama AS kelas_nama,
                ${kelasUmumAda ? "kum.nama" : "NULL"} AS kelas_umum_nama, s.aktif
         FROM siswa s LEFT JOIN kelas k ON k.id = s.kelas_id
         ${kelasUmumAda ? "LEFT JOIN kelas_umum kum ON kum.id = s.kelas_umum_id" : ""}
         ${whereSql}
         ORDER BY (s.kelas_id = ?) DESC, s.aktif DESC, s.nama COLLATE NOCASE
         LIMIT ?`,
      )
        .bind(...bind, kelasId, MAKS_ANGGOTA_KELAS)
        .all<SiswaAnggotaRow>(),
      c.env.DB.prepare("SELECT id FROM siswa WHERE kelas_id = ? ORDER BY nama COLLATE NOCASE")
        .bind(kelasId)
        .all<{ id: number }>(),
    ]);
    const siapCabang = await cabangSiap(c.env.DB);
    const petaCabang = siapCabang
      ? await ambilSemuaCabang(c.env.DB)
      : new Map<number, CabangRow[]>();
    const siswa = (daftar.results ?? []).map((row) => ({
      id: row.id,
      nis: row.nis,
      nisn: row.nisn,
      nama: row.nama,
      jenis_kelamin: row.jenis_kelamin,
      kelas_id: row.kelas_id,
      kelas_nama: row.kelas_nama,
      kelompok_nama: row.kelas_nama,
      kelas_umum_nama: row.kelas_umum_nama,
      aktif: row.aktif === 1,
      anggota: row.kelas_id === kelasId,
      cabang: cabangPublik(petaCabang.get(row.id)),
    }));
    return c.json({
      ok: true,
      kelas: { id: kelas.id, nama: kelas.nama, aktif: kelas.aktif === 1 },
      siswa,
      anggota_ids: (anggota.results ?? []).map((row) => row.id),
      total: siswa.length,
      cabang_siap: siapCabang,
    });
  },
);

app.put(
  "/api/kelas/:id/anggota",
  requireAuth,
  requireRole(...PERAN_TULIS),
  requireMenuKelompok,
  async (c) => {
    const kelasId = Number(c.req.param("id"));
    const kelas = await ambilKelasAtau404(c, kelasId);
    if (!kelas) {
      return c.json({ ok: false, message: "Kelompok tidak ditemukan." }, 404);
    }
    const body = await readJson(c);
    const mentah = body?.siswa_ids;
    if (!Array.isArray(mentah)) {
      return c.json(
        { ok: false, message: "Daftar siswa terpilih tidak valid." },
        400,
      );
    }
    if (mentah.length > MAKS_ANGGOTA_KELAS) {
      return c.json(
        {
          ok: false,
          message: `Terlalu banyak siswa dipilih. Maksimal ${MAKS_ANGGOTA_KELAS} siswa sekali simpan.`,
        },
        400,
      );
    }
    const terpilih: number[] = [];
    const terlihat = new Set<number>();
    for (const nilai of mentah) {
      const id = Number(nilai);
      if (!Number.isInteger(id) || id < 1) {
        return c.json(
          { ok: false, message: "Ada ID siswa yang tidak valid dalam pilihan." },
          400,
        );
      }
      if (!terlihat.has(id)) {
        terlihat.add(id);
        terpilih.push(id);
      }
    }

    // Pastikan semua siswa terpilih benar-benar ada (per potongan agar
    // jumlah parameter per query tetap kecil untuk D1).
    const kelasAsal = new Map<number, number | null>();
    for (let i = 0; i < terpilih.length; i += 50) {
      const potongan = terpilih.slice(i, i + 50);
      const tanda = potongan.map(() => "?").join(", ");
      const rows = await c.env.DB.prepare(
        `SELECT id, kelas_id FROM siswa WHERE id IN (${tanda})`,
      )
        .bind(...potongan)
        .all<{ id: number; kelas_id: number | null }>();
      for (const row of rows.results ?? []) kelasAsal.set(row.id, row.kelas_id);
    }
    if (kelasAsal.size !== terpilih.length) {
      const hilang = terpilih.filter((id) => !kelasAsal.has(id));
      return c.json(
        {
          ok: false,
          message: `Siswa dengan ID ${hilang.join(", ")} tidak ditemukan. Muat ulang daftar lalu coba lagi.`,
        },
        400,
      );
    }

    const anggotaLama = await c.env.DB.prepare(
      "SELECT id FROM siswa WHERE kelas_id = ?",
    )
      .bind(kelasId)
      .all<{ id: number }>();
    const lamaIds = new Set((anggotaLama.results ?? []).map((row) => row.id));
    let masuk = 0;
    let pindah = 0;
    for (const id of terpilih) {
      if (lamaIds.has(id)) continue;
      if (kelasAsal.get(id) === null) masuk += 1;
      else pindah += 1;
    }
    const keluar = [...lamaIds].filter((id) => !terlihat.has(id)).length;

    // Satu batch atomik: kosongkan anggota lama, lalu tetapkan yang tercentang.
    const pernyataan = [
      c.env.DB.prepare(
        "UPDATE siswa SET kelas_id = NULL, updated_at = datetime('now') WHERE kelas_id = ?",
      ).bind(kelasId),
    ];
    for (let i = 0; i < terpilih.length; i += 50) {
      const potongan = terpilih.slice(i, i + 50);
      const tanda = potongan.map(() => "?").join(", ");
      pernyataan.push(
        c.env.DB.prepare(
          `UPDATE siswa SET kelas_id = ?, updated_at = datetime('now') WHERE id IN (${tanda})`,
        ).bind(kelasId, ...potongan),
      );
    }
    if (await cabangSiap(c.env.DB)) {
      // Cabang yang kini sama dengan kelas utama tidak diperlukan lagi.
      pernyataan.push(
        c.env.DB.prepare(
          `DELETE FROM siswa_kelas_hari
           WHERE EXISTS (
             SELECT 1 FROM siswa s
             WHERE s.id = siswa_kelas_hari.siswa_id
               AND s.kelas_id = siswa_kelas_hari.kelas_id
           )`,
        ),
      );
    }
    await c.env.DB.batch(pernyataan);

    const ringkas: string[] = [];
    if (masuk > 0) ringkas.push(`${masuk} siswa masuk`);
    if (pindah > 0) ringkas.push(`${pindah} siswa pindah dari kelompok lain`);
    if (keluar > 0) ringkas.push(`${keluar} siswa keluar`);
    return c.json({
      ok: true,
      kelas: { id: kelas.id, nama: kelas.nama },
      anggota_ids: terpilih,
      total_anggota: terpilih.length,
      masuk,
      pindah,
      keluar,
      message:
        ringkas.length > 0
          ? `Anggota kelompok "${kelas.nama}" disimpan: ${ringkas.join(", ")}. Sekarang ${terpilih.length} siswa.`
          : `Anggota kelompok "${kelas.nama}" tidak berubah (${terpilih.length} siswa).`,
    });
  },
);

// ===== Anggota hari tertentu: centang cabang per hari =====

app.get(
  "/api/kelas/:id/cabang",
  requireAuth,
  requireCabangSiap(),
  async (c) => {
    const kelasId = Number(c.req.param("id"));
    const kelas = await ambilKelasAtau404(c, kelasId);
    if (!kelas) {
      return c.json({ ok: false, message: "Kelompok tidak ditemukan." }, 404);
    }
    const hari = hariDariNilai(c.req.query("hari") ?? hariIniJakarta());
    if (hari === null) {
      return c.json(
        { ok: false, message: "Hari tidak valid. Gunakan angka 1 (Senin) sampai 7 (Minggu)." },
        400,
      );
    }
    const saring = (c.req.query("saring") ?? "semua").trim().toLowerCase();
    if (!["semua", "cabang", "utama", "lain"].includes(saring)) {
      return c.json(
        {
          ok: false,
          message: "Saringan tidak dikenal. Gunakan semua, cabang, utama, atau lain.",
        },
        400,
      );
    }
    const cari = (c.req.query("cari") ?? "").trim().slice(0, 100);
    const where: string[] = [];
    const bind: unknown[] = [hari];
    if (saring === "cabang") {
      where.push("h.kelas_id = ? AND (s.kelas_id IS NULL OR s.kelas_id <> ?)");
      bind.push(kelasId, kelasId);
    } else if (saring === "utama") {
      where.push("s.kelas_id = ?");
      bind.push(kelasId);
    } else if (saring === "lain") {
      where.push(
        "(s.kelas_id IS NULL OR s.kelas_id <> ?) AND (h.kelas_id IS NULL OR h.kelas_id <> ?)",
      );
      bind.push(kelasId, kelasId);
    }
    if (cari) {
      where.push(
        "(s.nama LIKE ? ESCAPE '\\' OR s.nis LIKE ? ESCAPE '\\' OR s.nisn LIKE ? ESCAPE '\\')",
      );
      const pola = `%${escapeLike(cari)}%`;
      bind.push(pola, pola, pola);
    }
    const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
    const [daftar, cabangSini] = await Promise.all([
      c.env.DB.prepare(
        `SELECT s.id, s.nis, s.nisn, s.nama, s.jenis_kelamin, s.kelas_id,
                k.nama AS kelas_nama, s.aktif,
                h.kelas_id AS cabang_kelas_id, kc.nama AS cabang_kelas_nama
         FROM siswa s
         LEFT JOIN kelas k ON k.id = s.kelas_id
         LEFT JOIN siswa_kelas_hari h ON h.siswa_id = s.id AND h.hari = ?
         LEFT JOIN kelas kc ON kc.id = h.kelas_id
         ${whereSql}
         ORDER BY (h.kelas_id = ?) DESC, (s.kelas_id = ?) DESC,
                  s.aktif DESC, s.nama COLLATE NOCASE
         LIMIT ?`,
      )
        .bind(...bind, kelasId, kelasId, MAKS_ANGGOTA_KELAS)
        .all<
          SiswaAnggotaRow & {
            cabang_kelas_id: number | null;
            cabang_kelas_nama: string | null;
          }
        >(),
      c.env.DB.prepare(
        `SELECT h.siswa_id AS id FROM siswa_kelas_hari h
         JOIN siswa s ON s.id = h.siswa_id
         WHERE h.hari = ? AND h.kelas_id = ?
           AND (s.kelas_id IS NULL OR s.kelas_id <> ?)
         ORDER BY s.nama COLLATE NOCASE`,
      )
        .bind(hari, kelasId, kelasId)
        .all<{ id: number }>(),
    ]);
    const siswa = (daftar.results ?? []).map((row) => ({
      id: row.id,
      nis: row.nis,
      nisn: row.nisn,
      nama: row.nama,
      jenis_kelamin: row.jenis_kelamin,
      kelas_id: row.kelas_id,
      kelas_nama: row.kelas_nama,
      aktif: row.aktif === 1,
      utama_di_sini: row.kelas_id === kelasId,
      cabang_kelas_id: row.cabang_kelas_id,
      cabang_kelas_nama: row.cabang_kelas_nama,
      cabang_di_sini:
        row.cabang_kelas_id === kelasId && row.kelas_id !== kelasId,
    }));
    return c.json({
      ok: true,
      kelas: { id: kelas.id, nama: kelas.nama, aktif: kelas.aktif === 1 },
      hari,
      nama_hari: NAMA_HARI[hari - 1],
      siswa,
      cabang_ids: (cabangSini.results ?? []).map((row) => row.id),
      total: siswa.length,
    });
  },
);

app.put(
  "/api/kelas/:id/cabang",
  requireAuth,
  requireRole(...PERAN_TULIS),
  requireMenuKelompok,
  requireCabangSiap(),
  async (c) => {
    const kelasId = Number(c.req.param("id"));
    const kelas = await ambilKelasAtau404(c, kelasId);
    if (!kelas) {
      return c.json({ ok: false, message: "Kelompok tidak ditemukan." }, 404);
    }
    const body = await readJson(c);
    const hari = hariDariNilai(body?.hari);
    if (hari === null) {
      return c.json(
        { ok: false, message: "Hari tidak valid. Gunakan angka 1 (Senin) sampai 7 (Minggu)." },
        400,
      );
    }
    const mentah = body?.siswa_ids;
    if (!Array.isArray(mentah)) {
      return c.json({ ok: false, message: "Daftar siswa terpilih tidak valid." }, 400);
    }
    if (mentah.length > MAKS_ANGGOTA_KELAS) {
      return c.json(
        {
          ok: false,
          message: `Terlalu banyak siswa dipilih. Maksimal ${MAKS_ANGGOTA_KELAS} siswa sekali simpan.`,
        },
        400,
      );
    }
    const terpilih: number[] = [];
    const terlihat = new Set<number>();
    for (const nilai of mentah) {
      const id = Number(nilai);
      if (!Number.isInteger(id) || id < 1) {
        return c.json(
          { ok: false, message: "Ada ID siswa yang tidak valid dalam pilihan." },
          400,
        );
      }
      if (!terlihat.has(id)) {
        terlihat.add(id);
        terpilih.push(id);
      }
    }

    // Preload sekali jalan: kelas utama semua siswa + cabang hari itu.
    const [semuaSiswa, cabangHari] = await Promise.all([
      c.env.DB.prepare("SELECT id, kelas_id FROM siswa").all<{
        id: number;
        kelas_id: number | null;
      }>(),
      c.env.DB.prepare(
        "SELECT siswa_id, kelas_id FROM siswa_kelas_hari WHERE hari = ?",
      )
        .bind(hari)
        .all<{ siswa_id: number; kelas_id: number }>(),
    ]);
    const kelasUtama = new Map(
      (semuaSiswa.results ?? []).map((row) => [row.id, row.kelas_id]),
    );
    const hilang = terpilih.filter((id) => !kelasUtama.has(id));
    if (hilang.length > 0) {
      return c.json(
        {
          ok: false,
          message: `Siswa dengan ID ${hilang.join(", ")} tidak ditemukan. Muat ulang daftar lalu coba lagi.`,
        },
        400,
      );
    }
    const cabangLama = new Map(
      (cabangHari.results ?? []).map((row) => [row.siswa_id, row.kelas_id]),
    );

    // Siswa yang kelas utamanya kelas ini tidak dibuatkan baris cabang;
    // bila ia punya cabang hari itu, centang di sini mengembalikannya.
    const cabangBaru = terpilih.filter((id) => kelasUtama.get(id) !== kelasId);
    const utamaDicentang = terpilih.filter((id) => kelasUtama.get(id) === kelasId);
    let masuk = 0;
    let pindahCabang = 0;
    for (const id of cabangBaru) {
      const lama = cabangLama.get(id);
      if (lama === kelasId) continue;
      if (lama === undefined) masuk += 1;
      else pindahCabang += 1;
    }
    const cabangSiniLama = [...cabangLama.entries()]
      .filter(([id, tujuan]) => tujuan === kelasId && kelasUtama.get(id) !== kelasId)
      .map(([id]) => id);
    const keluar = cabangSiniLama.filter((id) => !terlihat.has(id)).length;
    const kembaliUtama = utamaDicentang.filter((id) => cabangLama.has(id)).length;

    const pernyataan: D1PreparedStatement[] = [
      c.env.DB.prepare(
        "DELETE FROM siswa_kelas_hari WHERE hari = ? AND kelas_id = ?",
      ).bind(hari, kelasId),
    ];
    for (let i = 0; i < utamaDicentang.length; i += 50) {
      const potongan = utamaDicentang.slice(i, i + 50);
      const tanda = potongan.map(() => "?").join(", ");
      pernyataan.push(
        c.env.DB.prepare(
          `DELETE FROM siswa_kelas_hari WHERE hari = ? AND siswa_id IN (${tanda})`,
        ).bind(hari, ...potongan),
      );
    }
    const sisip = cabangBaru.map((id) =>
      c.env.DB.prepare(
        `INSERT INTO siswa_kelas_hari (siswa_id, hari, kelas_id)
         VALUES (?, ?, ?)
         ON CONFLICT(siswa_id, hari) DO UPDATE SET
           kelas_id = excluded.kelas_id, updated_at = datetime('now')`,
      ).bind(id, hari, kelasId),
    );
    for (let i = 0; i < pernyataan.length; i += 100) {
      await c.env.DB.batch(pernyataan.slice(i, i + 100));
    }
    for (let i = 0; i < sisip.length; i += 100) {
      await c.env.DB.batch(sisip.slice(i, i + 100));
    }

    const namaHari = NAMA_HARI[hari - 1];
    const ringkas: string[] = [];
    if (masuk > 0) ringkas.push(`${masuk} siswa cabang masuk`);
    if (pindahCabang > 0) ringkas.push(`${pindahCabang} siswa pindah cabang`);
    if (keluar > 0) ringkas.push(`${keluar} siswa kembali ke kelompok utama`);
    if (kembaliUtama > 0) {
      ringkas.push(`${kembaliUtama} anggota utama kembali ikut kelompok ini`);
    }
    return c.json({
      ok: true,
      kelas: { id: kelas.id, nama: kelas.nama },
      hari,
      nama_hari: namaHari,
      cabang_ids: cabangBaru,
      total_cabang: cabangBaru.length,
      masuk,
      pindah_cabang: pindahCabang,
      keluar,
      kembali_utama: kembaliUtama,
      message:
        ringkas.length > 0
          ? `Anggota hari ${namaHari} di "${kelas.nama}" disimpan: ${ringkas.join(", ")}. Sekarang ${cabangBaru.length} siswa cabang.`
          : `Anggota hari ${namaHari} di "${kelas.nama}" tidak berubah (${cabangBaru.length} siswa cabang).`,
    });
  },
);

// Daftar siswa efektif satu kelas pada satu hari/tanggal: anggota utama
// aktif yang hari itu tidak cabang keluar, ditambah siswa cabang masuk.
// Dipakai absensi/jadwal tahap berikutnya.
app.get(
  "/api/kelas/:id/efektif",
  requireAuth,
  requireCabangSiap(),
  async (c) => {
    const kelasId = Number(c.req.param("id"));
    const kelas = await ambilKelasAtau404(c, kelasId);
    if (!kelas) {
      return c.json({ ok: false, message: "Kelompok tidak ditemukan." }, 404);
    }
    const tanggal = (c.req.query("tanggal") ?? "").trim();
    let hari: number | null;
    if (tanggal) {
      if (!tanggalValid(tanggal)) {
        return c.json(
          { ok: false, message: "Tanggal harus berformat YYYY-MM-DD, contoh 2026-12-17." },
          400,
        );
      }
      hari = hariDariTanggal(tanggal);
    } else if (c.req.query("hari")) {
      hari = hariDariNilai(c.req.query("hari"));
      if (hari === null) {
        return c.json(
          { ok: false, message: "Hari tidak valid. Gunakan angka 1 (Senin) sampai 7 (Minggu)." },
          400,
        );
      }
    } else {
      hari = hariIniJakarta();
    }
    const result = await c.env.DB.prepare(
      `SELECT s.id, s.nis, s.nisn, s.nama, s.jenis_kelamin, s.kelas_id,
              k.nama AS kelas_nama, s.aktif, h.kelas_id AS cabang_kelas_id
       FROM siswa s
       LEFT JOIN kelas k ON k.id = s.kelas_id
       LEFT JOIN siswa_kelas_hari h ON h.siswa_id = s.id AND h.hari = ?
       WHERE s.aktif = 1 AND (
         (s.kelas_id = ? AND (h.kelas_id IS NULL OR h.kelas_id = ?))
         OR (h.kelas_id = ? AND (s.kelas_id IS NULL OR s.kelas_id <> ?))
       )
       ORDER BY s.nama COLLATE NOCASE`,
    )
      .bind(hari, kelasId, kelasId, kelasId, kelasId)
      .all<SiswaAnggotaRow & { cabang_kelas_id: number | null }>();
    const siswa = (result.results ?? []).map((row) => ({
      id: row.id,
      nis: row.nis,
      nisn: row.nisn,
      nama: row.nama,
      jenis_kelamin: row.jenis_kelamin,
      aktif: row.aktif === 1,
      sumber: row.kelas_id === kelasId ? "utama" : "cabang",
      kelas_utama_id: row.kelas_id,
      kelas_utama_nama: row.kelas_nama,
    }));
    return c.json({
      ok: true,
      kelas: { id: kelas.id, nama: kelas.nama, aktif: kelas.aktif === 1 },
      hari,
      nama_hari: NAMA_HARI[hari - 1],
      tanggal: tanggal || null,
      siswa,
      total: siswa.length,
      total_utama: siswa.filter((s) => s.sumber === "utama").length,
      total_cabang: siswa.filter((s) => s.sumber === "cabang").length,
    });
  },
);

function hitungUstadzMapel(multiSiap: boolean): string {
  return multiSiap
    ? "(SELECT COUNT(*) FROM ustadz_mapel um JOIN ustadz u ON u.id = um.ustadz_id WHERE um.mapel_id = m.id AND u.aktif = 1)"
    : "(SELECT COUNT(*) FROM ustadz u WHERE u.mapel_id = m.id AND u.aktif = 1)";
}

app.get("/api/mapel", requireAuth, requireRole(...PERAN_TULIS), async (c) => {
  const cari = (c.req.query("cari") ?? "").trim();
  const where = [saringAktif(c, "m")];
  const bind: unknown[] = [];
  if (cari) {
    where.push("(m.nama LIKE ? OR m.kode LIKE ?)");
    const pola = `%${cari}%`;
    bind.push(pola, pola);
  }
  const multiSiap = await ustadzMapelSiap(c.env.DB);
  const result = await c.env.DB.prepare(
    `SELECT m.*, ${hitungUstadzMapel(multiSiap)} AS jumlah_ustadz
     FROM mapel m WHERE ${where.join(" AND ")} ORDER BY m.aktif DESC, m.nama COLLATE NOCASE`,
  )
    .bind(...bind)
    .all<MapelRow>();
  return c.json({ ok: true, mapel: (result.results ?? []).map(mapelPublik) });
});

async function simpanMapel(
  c: Context<{ Bindings: Env; Variables: Variables }>,
  id: number | null,
) {
  const body = await readJson(c);
  const nama = teksWajib(body?.nama, 100);
  if (nama.length < 2) {
    return c.json({ ok: false, message: "Nama mapel/program minimal 2 karakter." }, 400);
  }
  const duplikat = await c.env.DB.prepare(
    "SELECT id FROM mapel WHERE nama = ? COLLATE NOCASE AND (? IS NULL OR id <> ?)",
  )
    .bind(nama, id, id)
    .first<{ id: number }>();
  if (duplikat) {
    return c.json({ ok: false, message: `Mapel/program "${nama}" sudah ada.` }, 409);
  }
  const kode = teksOpsional(body?.kode, 30);
  const aktif = aktifDari(body?.aktif) ? 1 : 0;
  let mapelId = id;
  if (id === null) {
    const result = await c.env.DB.prepare(
      "INSERT INTO mapel (nama, kode, aktif) VALUES (?, ?, ?)",
    )
      .bind(nama, kode, aktif)
      .run();
    mapelId = Number(result.meta.last_row_id);
  } else {
    const ada = await c.env.DB.prepare("SELECT id FROM mapel WHERE id = ?")
      .bind(id)
      .first<{ id: number }>();
    if (!ada) return c.json({ ok: false, message: "Mapel/program tidak ditemukan." }, 404);
    await c.env.DB.prepare(
      "UPDATE mapel SET nama = ?, kode = ?, aktif = ?, updated_at = datetime('now') WHERE id = ?",
    )
      .bind(nama, kode, aktif, id)
      .run();
  }
  const row = await c.env.DB.prepare(
    `SELECT m.*, ${hitungUstadzMapel(await ustadzMapelSiap(c.env.DB))} AS jumlah_ustadz
     FROM mapel m WHERE m.id = ?`,
  )
    .bind(mapelId)
    .first<MapelRow>();
  return c.json(
    {
      ok: true,
      mapel: row ? mapelPublik(row) : null,
      message: id === null ? "Mapel/program ditambahkan." : "Mapel/program diperbarui.",
    },
    id === null ? 201 : 200,
  );
}

app.post("/api/mapel", requireAuth, requireRole(...PERAN_TULIS), requireMenuKelompok, (c) => simpanMapel(c, null));

app.put("/api/mapel/:id", requireAuth, requireRole(...PERAN_TULIS), requireMenuKelompok, (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id < 1) {
    return c.json({ ok: false, message: "ID mapel tidak valid." }, 400);
  }
  return simpanMapel(c, id);
});

app.delete("/api/mapel/:id", requireAuth, requireRole(...PERAN_TULIS), requireMenuKelompok, async (c) => {
  const id = Number(c.req.param("id"));
  const ada = await c.env.DB.prepare("SELECT id, nama FROM mapel WHERE id = ?")
    .bind(id)
    .first<{ id: number; nama: string }>();
  if (!ada) return c.json({ ok: false, message: "Mapel/program tidak ditemukan." }, 404);
  const pernyataan = [];
  if (await ustadzMapelSiap(c.env.DB)) {
    pernyataan.push(
      c.env.DB.prepare("DELETE FROM ustadz_mapel WHERE mapel_id = ?").bind(id),
    );
  }
  if (await raporSiap(c.env.DB)) {
    pernyataan.push(
      c.env.DB.prepare("DELETE FROM rapor_nilai WHERE mapel_id = ?").bind(id),
    );
  }
  pernyataan.push(
    c.env.DB.prepare(
      (await ustadzMapelSiap(c.env.DB))
        ? "UPDATE ustadz SET mapel_id = (SELECT um.mapel_id FROM ustadz_mapel um WHERE um.ustadz_id = ustadz.id ORDER BY um.mapel_id LIMIT 1) WHERE mapel_id = ?"
        : "UPDATE ustadz SET mapel_id = NULL WHERE mapel_id = ?",
    ).bind(id),
    c.env.DB.prepare("DELETE FROM mapel WHERE id = ?").bind(id),
  );
  await c.env.DB.batch(pernyataan);
  return c.json({
    ok: true,
    message: `Mapel/program "${ada.nama}" dihapus. Centangan mapel ini pada ustadz dan nilai rapor mapel ini dibersihkan; data ustadz tetap ada.`,
  });
});

type SiswaRow = {
  id: number;
  nis: string | null;
  nisn: string | null;
  nama: string;
  jenis_kelamin: string | null;
  kelas_id: number | null;
  kelas_nama: string | null;
  kelas_umum_id: number | null;
  kelas_umum_nama: string | null;
  tempat_lahir: string | null;
  tanggal_lahir: string | null;
  nama_orang_tua: string | null;
  no_hp_orang_tua: string | null;
  alamat: string | null;
  tahun_ajaran: string | null;
  aktif: number;
};

type UstadzRow = {
  id: number;
  nama: string;
  nip_nuptk: string | null;
  jenis_kelamin: string | null;
  no_hp: string | null;
  email: string | null;
  mapel_id: number | null;
  mapel_nama: string | null;
  aktif: number;
};

function siswaPublik(row: SiswaRow & { cabang?: ReturnType<typeof cabangPublik> }) {
  const { cabang, ...sisa } = row;
  return {
    ...sisa,
    kelompok_id: row.kelas_id,
    kelompok_nama: row.kelas_nama,
    aktif: row.aktif === 1,
    cabang: cabang ?? [],
  };
}

async function lampirkanCabangSiswa(
  db: D1Database,
  rows: SiswaRow[],
): Promise<Array<SiswaRow & { cabang: ReturnType<typeof cabangPublik> }>> {
  if (rows.length === 0 || !(await cabangSiap(db))) {
    return rows.map((row) => ({ ...row, cabang: [] }));
  }
  const peta = await ambilSemuaCabang(db);
  return rows.map((row) => ({ ...row, cabang: cabangPublik(peta.get(row.id)) }));
}

type MapelUstadz = { id: number; nama: string; aktif: boolean };

function ustadzPublik(
  row: UstadzRow & { mapel_daftar?: MapelUstadz[] },
) {
  const daftar =
    row.mapel_daftar ??
    (row.mapel_id !== null && row.mapel_nama
      ? [{ id: row.mapel_id, nama: row.mapel_nama, aktif: true }]
      : []);
  return {
    ...row,
    mapel_id: daftar[0]?.id ?? null,
    mapel_nama: daftar.length > 0 ? daftar.map((m) => m.nama).join(", ") : null,
    mapel_ids: daftar.map((m) => m.id),
    mapel_daftar: daftar,
    aktif: row.aktif === 1,
  };
}

// Lampirkan semua mapel tiap ustadz dengan query agregat sekali jalan
// (bukan per baris). Sebelum SQL 0006 daftarnya dari kolom lama mapel_id.
async function lampirkanMapelUstadz(
  db: D1Database,
  rows: UstadzRow[],
  multiSiap: boolean,
): Promise<Array<UstadzRow & { mapel_daftar: MapelUstadz[] }>> {
  if (!multiSiap || rows.length === 0) {
    return rows.map((row) => ({
      ...row,
      mapel_daftar:
        row.mapel_id !== null && row.mapel_nama
          ? [{ id: row.mapel_id, nama: row.mapel_nama, aktif: true }]
          : [],
    }));
  }
  const peta = new Map<number, MapelUstadz[]>();
  const ids = rows.map((row) => row.id);
  for (let i = 0; i < ids.length; i += 100) {
    const potong = ids.slice(i, i + 100);
    const tanda = potong.map(() => "?").join(", ");
    const result = await db
      .prepare(
        `SELECT um.ustadz_id, m.id, m.nama, m.aktif
         FROM ustadz_mapel um JOIN mapel m ON m.id = um.mapel_id
         WHERE um.ustadz_id IN (${tanda})
         ORDER BY m.nama COLLATE NOCASE`,
      )
      .bind(...potong)
      .all<{ ustadz_id: number; id: number; nama: string; aktif: number }>();
    for (const r of result.results ?? []) {
      const daftar = peta.get(r.ustadz_id) ?? [];
      daftar.push({ id: r.id, nama: r.nama, aktif: r.aktif === 1 });
      peta.set(r.ustadz_id, daftar);
    }
  }
  return rows.map((row) => ({ ...row, mapel_daftar: peta.get(row.id) ?? [] }));
}

// Sebelum SQL 0005 kolom kelas_umum_id belum ada; pilihan dinamis membuat
// Data Siswa lama tetap jalan dengan kelas umum null.
function pilihSiswa(kelasUmumAda: boolean): string {
  const kolomUmum = kelasUmumAda
    ? "s.kelas_umum_id, ku.nama AS kelas_umum_nama,"
    : "NULL AS kelas_umum_id, NULL AS kelas_umum_nama,";
  const joinUmum = kelasUmumAda
    ? "LEFT JOIN kelas_umum ku ON ku.id = s.kelas_umum_id"
    : "";
  return `SELECT s.id, s.nis, s.nisn, s.nama, s.jenis_kelamin, s.kelas_id,
  k.nama AS kelas_nama, ${kolomUmum} s.tempat_lahir, s.tanggal_lahir, s.nama_orang_tua,
  s.no_hp_orang_tua, s.alamat, s.tahun_ajaran, s.aktif
  FROM siswa s LEFT JOIN kelas k ON k.id = s.kelas_id ${joinUmum}`;
}

const PILIH_USTADZ = `SELECT u.id, u.nama, u.nip_nuptk, u.jenis_kelamin, u.no_hp,
  u.email, u.mapel_id, m.nama AS mapel_nama, u.aktif
  FROM ustadz u LEFT JOIN mapel m ON m.id = u.mapel_id`;

function saringSiswa(c: Context, kelasUmumAda: boolean) {
  const cari = (c.req.query("cari") ?? "").trim();
  // kelas_id lama = kelompok; kelompok_id adalah nama barunya.
  const kelompokId = c.req.query("kelompok_id") ?? c.req.query("kelas_id");
  const kelasUmumId = c.req.query("kelas_umum_id");
  const where = [saringAktif(c, "s")];
  const bind: unknown[] = [];
  if (cari) {
    const kolomCari = kelasUmumAda
      ? "(s.nama LIKE ? OR s.nis LIKE ? OR s.nisn LIKE ? OR k.nama LIKE ? OR ku.nama LIKE ?)"
      : "(s.nama LIKE ? OR s.nis LIKE ? OR s.nisn LIKE ? OR k.nama LIKE ?)";
    where.push(kolomCari);
    const pola = `%${cari}%`;
    bind.push(pola, pola, pola, pola);
    if (kelasUmumAda) bind.push(pola);
  }
  if (kelompokId === "tanpa") {
    where.push("s.kelas_id IS NULL");
  } else if (kelompokId && Number.isInteger(Number(kelompokId))) {
    where.push("s.kelas_id = ?");
    bind.push(Number(kelompokId));
  }
  if (kelasUmumAda) {
    if (kelasUmumId === "tanpa") {
      where.push("s.kelas_umum_id IS NULL");
    } else if (kelasUmumId && Number.isInteger(Number(kelasUmumId))) {
      where.push("s.kelas_umum_id = ?");
      bind.push(Number(kelasUmumId));
    }
  }
  return { where: where.join(" AND "), bind };
}

function joinSiswa(kelasUmumAda: boolean): string {
  return kelasUmumAda
    ? "LEFT JOIN kelas k ON k.id = s.kelas_id LEFT JOIN kelas_umum ku ON ku.id = s.kelas_umum_id"
    : "LEFT JOIN kelas k ON k.id = s.kelas_id";
}

function saringUstadz(c: Context, multiSiap: boolean) {
  const cari = (c.req.query("cari") ?? "").trim();
  const mapelId = c.req.query("mapel_id");
  const where = [saringAktif(c, "u")];
  const bind: unknown[] = [];
  if (cari) {
    const pola = `%${cari}%`;
    if (multiSiap) {
      where.push(
        "(u.nama LIKE ? OR u.nip_nuptk LIKE ? OR u.email LIKE ? OR EXISTS (SELECT 1 FROM ustadz_mapel um JOIN mapel m ON m.id = um.mapel_id WHERE um.ustadz_id = u.id AND m.nama LIKE ?))",
      );
    } else {
      where.push("(u.nama LIKE ? OR u.nip_nuptk LIKE ? OR u.email LIKE ? OR m.nama LIKE ?)");
    }
    bind.push(pola, pola, pola, pola);
  }
  if (mapelId === "tanpa") {
    where.push(
      multiSiap
        ? "NOT EXISTS (SELECT 1 FROM ustadz_mapel um WHERE um.ustadz_id = u.id)"
        : "u.mapel_id IS NULL",
    );
  } else if (mapelId && Number.isInteger(Number(mapelId))) {
    where.push(
      multiSiap
        ? "EXISTS (SELECT 1 FROM ustadz_mapel um WHERE um.ustadz_id = u.id AND um.mapel_id = ?)"
        : "u.mapel_id = ?",
    );
    bind.push(Number(mapelId));
  }
  return { where: where.join(" AND "), bind };
}

app.get("/api/siswa", requireAuth, async (c) => {
  const kelasUmumAda = await kelasUmumSiap(c.env.DB);
  const { where, bind } = saringSiswa(c, kelasUmumAda);
  const { halaman, perHalaman, offset } = paginasi(c);
  const totalRow = await c.env.DB.prepare(
    `SELECT COUNT(*) AS jumlah FROM siswa s ${joinSiswa(kelasUmumAda)} WHERE ${where}`,
  )
    .bind(...bind)
    .first<{ jumlah: number }>();
  const result = await c.env.DB.prepare(
    `${pilihSiswa(kelasUmumAda)} WHERE ${where}
     ORDER BY s.aktif DESC, ${kelasUmumAda ? "ku.nama COLLATE NOCASE," : ""} k.nama COLLATE NOCASE, s.nama COLLATE NOCASE
     LIMIT ? OFFSET ?`,
  )
    .bind(...bind, perHalaman, offset)
    .all<SiswaRow>();
  const denganCabang = await lampirkanCabangSiswa(c.env.DB, result.results ?? []);
  return c.json({
    ok: true,
    siswa: denganCabang.map(siswaPublik),
    paginasi: hasilPaginasi(totalRow?.jumlah ?? 0, halaman, perHalaman),
  });
});

async function daftarSiswaSemua(c: Context<{ Bindings: Env; Variables: Variables }>) {
  const kelasUmumAda = await kelasUmumSiap(c.env.DB);
  const { where, bind } = saringSiswa(c, kelasUmumAda);
  const result = await c.env.DB.prepare(
    `${pilihSiswa(kelasUmumAda)} WHERE ${where}
     ORDER BY s.aktif DESC, ${kelasUmumAda ? "ku.nama COLLATE NOCASE," : ""} k.nama COLLATE NOCASE, s.nama COLLATE NOCASE LIMIT 5000`,
  )
    .bind(...bind)
    .all<SiswaRow>();
  const denganCabang = await lampirkanCabangSiswa(c.env.DB, result.results ?? []);
  return denganCabang.map(siswaPublik);
}

app.get(
  "/api/siswa/export-data",
  requireAuth,
  requireRole(...PERAN_TULIS),
  requireFitur("export_excel", "export Excel"),
  async (c) => c.json({ ok: true, siswa: await daftarSiswaSemua(c) }),
);

app.get(
  "/api/siswa/cetak-data",
  requireAuth,
  requireFitur("cetak", "cetak"),
  async (c) => c.json({ ok: true, siswa: await daftarSiswaSemua(c) }),
);

type SiswaInput = {
  nis: string | null;
  nisn: string | null;
  nama: string;
  jenis_kelamin: "L" | "P" | null;
  kelas_id: number | null;
  kelas_umum_id: number | null;
  tempat_lahir: string | null;
  tanggal_lahir: string | null;
  nama_orang_tua: string | null;
  no_hp_orang_tua: string | null;
  alamat: string | null;
  tahun_ajaran: string | null;
  aktif: boolean;
};

function bacaSiswaInput(body: JsonBody | null): { input?: SiswaInput; error?: string } {
  const nama = teksWajib(body?.nama, 120);
  if (nama.length < 2) return { error: "Nama siswa wajib diisi (minimal 2 karakter)." };
  const jenisKelamin = jenisKelaminDari(body?.jenis_kelamin);
  if (jenisKelamin === undefined) {
    return { error: "Jenis kelamin harus L (laki-laki) atau P (perempuan)." };
  }
  const kelasId = idOpsional(body?.kelompok_id ?? body?.kelas_id);
  if (kelasId === undefined) return { error: "Pilihan kelompok tidak valid." };
  const kelasUmumId = idOpsional(body?.kelas_umum_id);
  if (kelasUmumId === undefined) return { error: "Pilihan kelas umum tidak valid." };
  const tanggalLahir = teksOpsional(body?.tanggal_lahir, 10);
  if (!tanggalValid(tanggalLahir)) {
    return { error: "Tanggal lahir harus berformat YYYY-MM-DD, contoh 2012-05-17." };
  }
  const nis = teksOpsional(body?.nis, 30);
  const nisn = teksOpsional(body?.nisn, 30);
  if (nisn && !/^\d{6,20}$/.test(nisn)) {
    return { error: "NISN harus berupa angka." };
  }
  return {
    input: {
      nis,
      nisn,
      nama,
      jenis_kelamin: jenisKelamin,
      kelas_id: kelasId,
      kelas_umum_id: kelasUmumId,
      tempat_lahir: teksOpsional(body?.tempat_lahir, 80),
      tanggal_lahir: tanggalLahir,
      nama_orang_tua: teksOpsional(body?.nama_orang_tua, 120),
      no_hp_orang_tua: teksOpsional(body?.no_hp_orang_tua, 30),
      alamat: teksOpsional(body?.alamat, 300),
      tahun_ajaran: teksOpsional(body?.tahun_ajaran, 20),
      aktif: aktifDari(body?.aktif),
    },
  };
}

async function periksaSiswa(
  db: D1Database,
  input: SiswaInput,
  kecualiId: number | null,
  kelasUmumAda: boolean,
): Promise<string | null> {
  if (input.kelas_id !== null) {
    const kelas = await db
      .prepare("SELECT id FROM kelas WHERE id = ?")
      .bind(input.kelas_id)
      .first<{ id: number }>();
    if (!kelas) return "Kelompok yang dipilih tidak ditemukan.";
  }
  if (input.kelas_umum_id !== null && kelasUmumAda) {
    const kelasUmum = await db
      .prepare("SELECT id FROM kelas_umum WHERE id = ?")
      .bind(input.kelas_umum_id)
      .first<{ id: number }>();
    if (!kelasUmum) return "Kelas umum yang dipilih tidak ditemukan.";
  }
  if (input.nis) {
    const duplikat = await db
      .prepare(
        "SELECT nama FROM siswa WHERE nis = ? AND (? IS NULL OR id <> ?)",
      )
      .bind(input.nis, kecualiId, kecualiId)
      .first<{ nama: string }>();
    if (duplikat) {
      return `NIS ${input.nis} sudah dipakai siswa "${duplikat.nama}". Periksa kembali NIS-nya.`;
    }
  }
  if (input.nisn) {
    const duplikat = await db
      .prepare(
        "SELECT nama FROM siswa WHERE nisn = ? AND (? IS NULL OR id <> ?)",
      )
      .bind(input.nisn, kecualiId, kecualiId)
      .first<{ nama: string }>();
    if (duplikat) {
      return `NISN ${input.nisn} sudah dipakai siswa "${duplikat.nama}". Periksa kembali NISN-nya.`;
    }
  }
  return null;
}

function pernyataanTulisSiswa(
  db: D1Database,
  input: SiswaInput,
  id: number | null,
  kelasUmumAda = true,
): D1PreparedStatement {
  const nilai = [
    input.nis,
    input.nisn,
    input.nama,
    input.jenis_kelamin,
    input.kelas_id,
    ...(kelasUmumAda ? [input.kelas_umum_id] : []),
    input.tempat_lahir,
    input.tanggal_lahir,
    input.nama_orang_tua,
    input.no_hp_orang_tua,
    input.alamat,
    input.tahun_ajaran,
    input.aktif ? 1 : 0,
  ];
  if (id === null) {
    return db
      .prepare(
        `INSERT INTO siswa (nis, nisn, nama, jenis_kelamin, kelas_id, ${kelasUmumAda ? "kelas_umum_id, " : ""}tempat_lahir,
          tanggal_lahir, nama_orang_tua, no_hp_orang_tua, alamat, tahun_ajaran, aktif)
         VALUES (?, ?, ?, ?, ?, ${kelasUmumAda ? "?, " : ""}?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(...nilai);
  }
  return db
    .prepare(
      `UPDATE siswa SET nis = ?, nisn = ?, nama = ?, jenis_kelamin = ?, kelas_id = ?,
        ${kelasUmumAda ? "kelas_umum_id = ?, " : ""}tempat_lahir = ?, tanggal_lahir = ?, nama_orang_tua = ?, no_hp_orang_tua = ?,
        alamat = ?, tahun_ajaran = ?, aktif = ?, updated_at = datetime('now')
       WHERE id = ?`,
    )
    .bind(...nilai, id);
}

async function tulisSiswa(
  db: D1Database,
  input: SiswaInput,
  id: number | null,
  kelasUmumAda = true,
): Promise<number> {
  const result = await pernyataanTulisSiswa(db, input, id, kelasUmumAda).run();
  return id ?? Number(result.meta.last_row_id);
}

async function simpanSiswa(
  c: Context<{ Bindings: Env; Variables: Variables }>,
  id: number | null,
) {
  if (id !== null) {
    const ada = await c.env.DB.prepare("SELECT id FROM siswa WHERE id = ?")
      .bind(id)
      .first<{ id: number }>();
    if (!ada) return c.json({ ok: false, message: "Data siswa tidak ditemukan." }, 404);
  }
  const { input, error } = bacaSiswaInput(await readJson(c));
  if (error || !input) return c.json({ ok: false, message: error }, 400);
  const kelasUmumAda = await kelasUmumSiap(c.env.DB);
  if (input.kelas_umum_id !== null && !kelasUmumAda) {
    return c.json({ ok: false, kode: "sql_0005_belum", message: PESAN_SQL_0005 }, 503);
  }
  const masalah = await periksaSiswa(c.env.DB, input, id, kelasUmumAda);
  if (masalah) return c.json({ ok: false, message: masalah }, 409);
  const siswaId = await tulisSiswa(c.env.DB, input, id, kelasUmumAda);
  const row = await c.env.DB.prepare(`${pilihSiswa(kelasUmumAda)} WHERE s.id = ?`)
    .bind(siswaId)
    .first<SiswaRow>();
  return c.json(
    {
      ok: true,
      siswa: row ? siswaPublik(row) : null,
      message: id === null ? "Data siswa ditambahkan." : "Data siswa diperbarui.",
    },
    id === null ? 201 : 200,
  );
}

app.post("/api/siswa", requireAuth, requireRole(...PERAN_TULIS), (c) => simpanSiswa(c, null));

app.put("/api/siswa/:id", requireAuth, requireRole(...PERAN_TULIS), (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id < 1) {
    return c.json({ ok: false, message: "ID siswa tidak valid." }, 400);
  }
  return simpanSiswa(c, id);
});

app.delete("/api/siswa/:id", requireAuth, requireRole(...PERAN_TULIS), async (c) => {
  const id = Number(c.req.param("id"));
  const ada = await c.env.DB.prepare("SELECT id, nama FROM siswa WHERE id = ?")
    .bind(id)
    .first<{ id: number; nama: string }>();
  if (!ada) return c.json({ ok: false, message: "Data siswa tidak ditemukan." }, 404);
  const pernyataan = [];
  if (await cabangSiap(c.env.DB)) {
    pernyataan.push(
      c.env.DB.prepare("DELETE FROM siswa_kelas_hari WHERE siswa_id = ?").bind(id),
    );
  }
  if (await absensiSiap(c.env.DB)) {
    pernyataan.push(
      c.env.DB.prepare("DELETE FROM absensi WHERE siswa_id = ?").bind(id),
    );
  }
  if (await raporSiap(c.env.DB)) {
    pernyataan.push(
      c.env.DB.prepare("DELETE FROM rapor_nilai WHERE siswa_id = ?").bind(id),
      c.env.DB.prepare("DELETE FROM rapor_catatan WHERE siswa_id = ?").bind(id),
    );
  }
  pernyataan.push(c.env.DB.prepare("DELETE FROM siswa WHERE id = ?").bind(id));
  await c.env.DB.batch(pernyataan);
  return c.json({ ok: true, message: `Data siswa "${ada.nama}" dihapus.` });
});

app.get("/api/ustadz", requireAuth, requireRole(...PERAN_TULIS), async (c) => {
  const multiSiap = await ustadzMapelSiap(c.env.DB);
  const { where, bind } = saringUstadz(c, multiSiap);
  const { halaman, perHalaman, offset } = paginasi(c);
  const totalRow = await c.env.DB.prepare(
    `SELECT COUNT(*) AS jumlah FROM ustadz u LEFT JOIN mapel m ON m.id = u.mapel_id WHERE ${where}`,
  )
    .bind(...bind)
    .first<{ jumlah: number }>();
  const result = await c.env.DB.prepare(
    `${PILIH_USTADZ} WHERE ${where}
     ORDER BY u.aktif DESC, u.nama COLLATE NOCASE LIMIT ? OFFSET ?`,
  )
    .bind(...bind, perHalaman, offset)
    .all<UstadzRow>();
  const denganMapel = await lampirkanMapelUstadz(
    c.env.DB,
    result.results ?? [],
    multiSiap,
  );
  return c.json({
    ok: true,
    ustadz: denganMapel.map(ustadzPublik),
    paginasi: hasilPaginasi(totalRow?.jumlah ?? 0, halaman, perHalaman),
  });
});

async function daftarUstadzSemua(c: Context<{ Bindings: Env; Variables: Variables }>) {
  const multiSiap = await ustadzMapelSiap(c.env.DB);
  const { where, bind } = saringUstadz(c, multiSiap);
  const result = await c.env.DB.prepare(
    `${PILIH_USTADZ} WHERE ${where}
     ORDER BY u.aktif DESC, u.nama COLLATE NOCASE LIMIT 5000`,
  )
    .bind(...bind)
    .all<UstadzRow>();
  const denganMapel = await lampirkanMapelUstadz(
    c.env.DB,
    result.results ?? [],
    multiSiap,
  );
  return denganMapel.map(ustadzPublik);
}

app.get(
  "/api/ustadz/export-data",
  requireAuth,
  requireRole(...PERAN_TULIS),
  requireFitur("export_excel", "export Excel"),
  async (c) => c.json({ ok: true, ustadz: await daftarUstadzSemua(c) }),
);

app.get(
  "/api/ustadz/cetak-data",
  requireAuth,
  requireRole(...PERAN_TULIS),
  requireFitur("cetak", "cetak"),
  async (c) => c.json({ ok: true, ustadz: await daftarUstadzSemua(c) }),
);

type UstadzInput = {
  nama: string;
  nip_nuptk: string | null;
  jenis_kelamin: "L" | "P" | null;
  no_hp: string | null;
  email: string | null;
  // Semua mapel yang dicentang; mapel pertama juga ditulis ke kolom lama
  // ustadz.mapel_id untuk kompatibilitas sebelum SQL 0006.
  mapel_ids: number[];
  aktif: boolean;
};

function bacaMapelIds(body: JsonBody | null): number[] | undefined {
  if (Array.isArray(body?.mapel_ids)) {
    const ids: number[] = [];
    for (const nilai of body.mapel_ids) {
      const id = Number(nilai);
      if (!Number.isInteger(id) || id < 1) return undefined;
      if (!ids.includes(id)) ids.push(id);
    }
    return ids.length > 100 ? undefined : ids;
  }
  if (body?.mapel_ids !== undefined && body?.mapel_ids !== null) return undefined;
  // Bentuk lama: satu mapel_id.
  const tunggal = idOpsional(body?.mapel_id);
  if (tunggal === undefined) return undefined;
  return tunggal === null ? [] : [tunggal];
}

function bacaUstadzInput(body: JsonBody | null): { input?: UstadzInput; error?: string } {
  const nama = teksWajib(body?.nama, 120);
  if (nama.length < 2) return { error: "Nama ustadz/guru wajib diisi (minimal 2 karakter)." };
  const jenisKelamin = jenisKelaminDari(body?.jenis_kelamin);
  if (jenisKelamin === undefined) {
    return { error: "Jenis kelamin harus L (laki-laki) atau P (perempuan)." };
  }
  const mapelIds = bacaMapelIds(body);
  if (mapelIds === undefined) return { error: "Pilihan mapel/program tidak valid." };
  const email = teksOpsional(body?.email, 120);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: "Format email tidak valid." };
  }
  return {
    input: {
      nama,
      nip_nuptk: teksOpsional(body?.nip_nuptk, 40),
      jenis_kelamin: jenisKelamin,
      no_hp: teksOpsional(body?.no_hp, 30),
      email,
      mapel_ids: mapelIds,
      aktif: aktifDari(body?.aktif),
    },
  };
}

async function periksaUstadz(
  db: D1Database,
  input: UstadzInput,
  kecualiId: number | null,
): Promise<string | null> {
  if (input.mapel_ids.length > 0) {
    const tanda = input.mapel_ids.map(() => "?").join(", ");
    const ditemukan = await db
      .prepare(`SELECT id FROM mapel WHERE id IN (${tanda})`)
      .bind(...input.mapel_ids)
      .all<{ id: number }>();
    if ((ditemukan.results ?? []).length !== input.mapel_ids.length) {
      return "Mapel/program yang dipilih tidak ditemukan.";
    }
  }
  if (input.nip_nuptk) {
    const duplikat = await db
      .prepare(
        "SELECT nama FROM ustadz WHERE nip_nuptk = ? AND (? IS NULL OR id <> ?)",
      )
      .bind(input.nip_nuptk, kecualiId, kecualiId)
      .first<{ nama: string }>();
    if (duplikat) {
      return `NIP/NUPTK ${input.nip_nuptk} sudah dipakai ustadz "${duplikat.nama}".`;
    }
  }
  return null;
}

function pernyataanTulisUstadz(
  db: D1Database,
  input: UstadzInput,
  id: number | null,
): D1PreparedStatement {
  const nilai = [
    input.nama,
    input.nip_nuptk,
    input.jenis_kelamin,
    input.no_hp,
    input.email,
    input.mapel_ids[0] ?? null,
    input.aktif ? 1 : 0,
  ];
  if (id === null) {
    return db
      .prepare(
        `INSERT INTO ustadz (nama, nip_nuptk, jenis_kelamin, no_hp, email, mapel_id, aktif)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(...nilai);
  }
  return db
    .prepare(
      `UPDATE ustadz SET nama = ?, nip_nuptk = ?, jenis_kelamin = ?, no_hp = ?,
        email = ?, mapel_id = ?, aktif = ?, updated_at = datetime('now')
       WHERE id = ?`,
    )
    .bind(...nilai, id);
}

async function tulisUstadz(
  db: D1Database,
  input: UstadzInput,
  id: number | null,
  multiSiap = false,
): Promise<number> {
  const result = await pernyataanTulisUstadz(db, input, id).run();
  const ustadzId = id ?? Number(result.meta.last_row_id);
  if (multiSiap) {
    const pernyataan: D1PreparedStatement[] = [
      db.prepare("DELETE FROM ustadz_mapel WHERE ustadz_id = ?").bind(ustadzId),
      ...input.mapel_ids.map((mapelId) =>
        db
          .prepare("INSERT OR IGNORE INTO ustadz_mapel (ustadz_id, mapel_id) VALUES (?, ?)")
          .bind(ustadzId, mapelId),
      ),
    ];
    for (let i = 0; i < pernyataan.length; i += 100) {
      await db.batch(pernyataan.slice(i, i + 100));
    }
  }
  return ustadzId;
}

async function simpanUstadz(
  c: Context<{ Bindings: Env; Variables: Variables }>,
  id: number | null,
) {
  if (id !== null) {
    const ada = await c.env.DB.prepare("SELECT id FROM ustadz WHERE id = ?")
      .bind(id)
      .first<{ id: number }>();
    if (!ada) return c.json({ ok: false, message: "Data ustadz tidak ditemukan." }, 404);
  }
  const { input, error } = bacaUstadzInput(await readJson(c));
  if (error || !input) return c.json({ ok: false, message: error }, 400);
  const multiSiap = await ustadzMapelSiap(c.env.DB);
  if (!multiSiap && input.mapel_ids.length > 1) {
    return c.json({ ok: false, kode: "sql_0006_belum", message: PESAN_SQL_0006 }, 503);
  }
  const masalah = await periksaUstadz(c.env.DB, input, id);
  if (masalah) return c.json({ ok: false, message: masalah }, 409);
  const ustadzId = await tulisUstadz(c.env.DB, input, id, multiSiap);
  const row = await c.env.DB.prepare(`${PILIH_USTADZ} WHERE u.id = ?`)
    .bind(ustadzId)
    .first<UstadzRow>();
  const denganMapel = row
    ? await lampirkanMapelUstadz(c.env.DB, [row], multiSiap)
    : [];
  return c.json(
    {
      ok: true,
      ustadz: denganMapel[0] ? ustadzPublik(denganMapel[0]) : null,
      message: id === null ? "Data ustadz ditambahkan." : "Data ustadz diperbarui.",
    },
    id === null ? 201 : 200,
  );
}

app.post("/api/ustadz", requireAuth, requireRole(...PERAN_TULIS), (c) => simpanUstadz(c, null));

app.put("/api/ustadz/:id", requireAuth, requireRole(...PERAN_TULIS), (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id < 1) {
    return c.json({ ok: false, message: "ID ustadz tidak valid." }, 400);
  }
  return simpanUstadz(c, id);
});

app.delete("/api/ustadz/:id", requireAuth, requireRole(...PERAN_TULIS), async (c) => {
  const id = Number(c.req.param("id"));
  const ada = await c.env.DB.prepare("SELECT id, nama FROM ustadz WHERE id = ?")
    .bind(id)
    .first<{ id: number; nama: string }>();
  if (!ada) return c.json({ ok: false, message: "Data ustadz tidak ditemukan." }, 404);
  const pernyataan = [];
  if (await ustadzMapelSiap(c.env.DB)) {
    pernyataan.push(
      c.env.DB.prepare("DELETE FROM ustadz_mapel WHERE ustadz_id = ?").bind(id),
    );
  }
  pernyataan.push(c.env.DB.prepare("DELETE FROM ustadz WHERE id = ?").bind(id));
  await c.env.DB.batch(pernyataan);
  return c.json({ ok: true, message: `Data ustadz "${ada.nama}" dihapus.` });
});

const KOLOM_TEMPLATE = {
  siswa: [
    "NIS",
    "NISN",
    "Nama Siswa",
    "Jenis Kelamin",
    "Kelas Umum",
    "Kelompok",
    "Tempat Lahir",
    "Tanggal Lahir",
    "Nama Orang Tua",
    "No HP Orang Tua",
    "Alamat",
    "Tahun Ajaran",
    "Aktif",
  ],
  ustadz: [
    "Nama Ustadz/Guru",
    "NIP/NUPTK",
    "Jenis Kelamin",
    "No HP",
    "Email",
    "Mapel/Program",
    "Aktif",
  ],
} as const;

app.get(
  "/api/excel/template/:jenis",
  requireAuth,
  requireRole(...PERAN_TULIS),
  requireFitur("import_excel", "import Excel"),
  (c) => {
    const jenis = c.req.param("jenis");
    if (jenis !== "siswa" && jenis !== "ustadz") {
      return c.json({ ok: false, message: "Jenis template tidak dikenal." }, 404);
    }
    return c.json({ ok: true, jenis, kolom: [...KOLOM_TEMPLATE[jenis]] });
  },
);

type HasilBaris = {
  baris: number;
  nama: string;
  status: "baru" | "perbarui" | "bermasalah";
  pesan: string;
};

function bacaBarisImport(body: JsonBody | null): JsonBody[] | null {
  const rows = body?.rows;
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > 1000) return null;
  if (!rows.every((row) => row && typeof row === "object" && !Array.isArray(row))) {
    return null;
  }
  return rows as JsonBody[];
}

async function nilaiImportSiswa(db: D1Database, rows: JsonBody[]) {
  const kelasUmumAda = await kelasUmumSiap(db);
  const kelasRows = await db
    .prepare("SELECT id, nama FROM kelas")
    .all<{ id: number; nama: string }>();
  const kelasByNama = new Map(
    (kelasRows.results ?? []).map((row) => [row.nama.trim().toLowerCase(), row.id]),
  );
  const kelasIds = new Set((kelasRows.results ?? []).map((row) => row.id));
  const kelasUmumByNama = new Map<string, number>();
  const kelasUmumIds = new Set<number>();
  if (kelasUmumAda) {
    const umumRows = await db
      .prepare("SELECT id, nama FROM kelas_umum")
      .all<{ id: number; nama: string }>();
    for (const row of umumRows.results ?? []) {
      kelasUmumByNama.set(row.nama.trim().toLowerCase(), row.id);
      kelasUmumIds.add(row.id);
    }
  }
  // Kelas umum yang belum ada akan dibuat otomatis saat import dijalankan
  // (kelas pagi 7A..9F dan kelas Aliyah tidak perlu dibuat satu-satu).
  // Kelompok sebaliknya harus sudah ada, agar salah ketik tidak menjadi
  // kelompok baru.
  const kelasUmumBaru = new Map<string, string>();
  // Ambil semua siswa yang sudah ada sekali jalan. Query per baris (NIS, NISN,
  // lalu pemeriksaan duplikat) membuat import ratusan baris menabrak batas
  // query D1 per permintaan Worker (50 di paket gratis) dan gagal total.
  type SiswaAda = {
    id: number;
    nis: string | null;
    nisn: string | null;
    nama: string;
    kelas_id: number | null;
    kelas_umum_id: number | null;
  };
  const siswaRows = await db
    .prepare(
      kelasUmumAda
        ? "SELECT id, nis, nisn, nama, kelas_id, kelas_umum_id FROM siswa"
        : "SELECT id, nis, nisn, nama, kelas_id, NULL AS kelas_umum_id FROM siswa",
    )
    .all<SiswaAda>();
  const siswaByNis = new Map<string, SiswaAda>();
  const siswaByNisn = new Map<string, SiswaAda>();
  const siswaById = new Map<number, SiswaAda>();
  for (const row of siswaRows.results ?? []) {
    siswaById.set(row.id, row);
    if (row.nis) siswaByNis.set(row.nis, row);
    if (row.nisn) siswaByNisn.set(row.nisn, row);
  }
  const nisDiFile = new Map<string, number>();
  const nisnDiFile = new Map<string, number>();
  const hasil: Array<
    HasilBaris & { input?: SiswaInput; existingId?: number; kelasUmumBaruNama?: string }
  > = [];

  for (const [index, row] of rows.entries()) {
    const baris = Number(row.baris) || index + 2;
    const namaTampil = teksWajib(row.nama, 120) || "(tanpa nama)";
    // Kolom lama "Kelas/Kelompok" (kelas_nama) dibaca sebagai Kelompok.
    const kelompokNama = teksWajib(row.kelompok_nama ?? row.kelas_nama, 80);
    let kelasId: unknown = row.kelompok_id ?? row.kelas_id;
    if (kelompokNama) {
      const ditemukan = kelasByNama.get(kelompokNama.toLowerCase());
      if (!ditemukan) {
        hasil.push({
          baris,
          nama: namaTampil,
          status: "bermasalah",
          pesan: `Kelompok "${kelompokNama}" belum ada di menu Kelompok. Buat dulu kelompoknya atau kosongkan kolom Kelompok.`,
        });
        continue;
      }
      kelasId = ditemukan;
    }
    const kelasUmumNama = teksWajib(row.kelas_umum_nama, 80);
    let kelasUmumId: unknown = row.kelas_umum_id;
    let kelasUmumBaruNama: string | undefined;
    if (kelasUmumNama) {
      if (!kelasUmumAda) {
        hasil.push({
          baris,
          nama: namaTampil,
          status: "bermasalah",
          pesan: PESAN_SQL_0005,
        });
        continue;
      }
      const ditemukan = kelasUmumByNama.get(kelasUmumNama.toLowerCase());
      if (ditemukan) {
        kelasUmumId = ditemukan;
      } else {
        kelasUmumId = null;
        kelasUmumBaruNama = kelasUmumNama;
        if (!kelasUmumBaru.has(kelasUmumNama.toLowerCase())) {
          kelasUmumBaru.set(kelasUmumNama.toLowerCase(), kelasUmumNama);
        }
      }
    }
    const { input, error } = bacaSiswaInput({
      ...row,
      kelas_id: kelasId,
      kelas_umum_id: kelasUmumId,
    });
    if (error || !input) {
      hasil.push({ baris, nama: namaTampil, status: "bermasalah", pesan: error ?? "Data tidak valid." });
      continue;
    }
    if (input.nis && nisDiFile.has(input.nis)) {
      hasil.push({
        baris,
        nama: input.nama,
        status: "bermasalah",
        pesan: `NIS ${input.nis} muncul dua kali di file (baris ${nisDiFile.get(input.nis)} dan ${baris}).`,
      });
      continue;
    }
    if (input.nisn && nisnDiFile.has(input.nisn)) {
      hasil.push({
        baris,
        nama: input.nama,
        status: "bermasalah",
        pesan: `NISN ${input.nisn} muncul dua kali di file (baris ${nisnDiFile.get(input.nisn)} dan ${baris}).`,
      });
      continue;
    }
    if (input.nis) nisDiFile.set(input.nis, baris);
    if (input.nisn) nisnDiFile.set(input.nisn, baris);

    let existingId: number | undefined;
    if (input.nis) {
      const cocok = siswaByNis.get(input.nis);
      if (cocok) existingId = cocok.id;
    }
    if (input.nisn) {
      const cocok = siswaByNisn.get(input.nisn);
      if (cocok && existingId && cocok.id !== existingId) {
        hasil.push({
          baris,
          nama: input.nama,
          status: "bermasalah",
          pesan: "NIS dan NISN menunjuk dua siswa berbeda yang sudah ada. Periksa kembali datanya.",
        });
        continue;
      }
      if (cocok) existingId = cocok.id;
    }
    // Pemeriksaan yang sama seperti periksaSiswa, tapi dari data yang sudah
    // diambil di atas supaya tidak ada query tambahan per baris.
    let masalah: string | null = null;
    if (input.kelas_id !== null && !kelasIds.has(input.kelas_id)) {
      masalah = "Kelompok yang dipilih tidak ditemukan.";
    } else if (
      input.kelas_umum_id !== null &&
      kelasUmumAda &&
      !kelasUmumIds.has(input.kelas_umum_id)
    ) {
      masalah = "Kelas umum yang dipilih tidak ditemukan.";
    } else if (input.nis) {
      const duplikat = siswaByNis.get(input.nis);
      if (duplikat && duplikat.id !== (existingId ?? null)) {
        masalah = `NIS ${input.nis} sudah dipakai siswa "${duplikat.nama}". Periksa kembali NIS-nya.`;
      }
    }
    if (!masalah && input.nisn) {
      const duplikat = siswaByNisn.get(input.nisn);
      if (duplikat && duplikat.id !== (existingId ?? null)) {
        masalah = `NISN ${input.nisn} sudah dipakai siswa "${duplikat.nama}". Periksa kembali NISN-nya.`;
      }
    }
    if (masalah) {
      hasil.push({ baris, nama: input.nama, status: "bermasalah", pesan: masalah });
      continue;
    }
    // Kolom Kelompok/Kelas Umum kosong pada siswa lama TIDAK menghapus
    // penempatan lama; pada siswa baru berarti belum berkelompok/berkelas
    // umum. Ini membuat import ulang 378 siswa (Kelompok kosong) aman.
    if (existingId) {
      const lama = siswaById.get(existingId);
      if (lama) {
        if (!kelompokNama && (row.kelompok_id ?? row.kelas_id) == null) {
          input.kelas_id = lama.kelas_id;
        }
        if (!kelasUmumNama && row.kelas_umum_id == null) {
          input.kelas_umum_id = lama.kelas_umum_id;
        }
      }
    }
    const catatanBaru = kelasUmumBaruNama
      ? ` Kelas umum "${kelasUmumBaruNama}" belum ada dan akan dibuat otomatis.`
      : "";
    hasil.push({
      baris,
      nama: input.nama,
      status: existingId ? "perbarui" : "baru",
      pesan:
        (existingId
          ? "Data siswa yang sudah ada akan diperbarui."
          : "Siswa baru akan ditambahkan.") + catatanBaru,
      input,
      existingId,
      kelasUmumBaruNama,
    });
  }
  return { hasil, kelasUmumAda, kelasUmumBaru: [...kelasUmumBaru.values()] };
}

function ringkasanImport(hasil: HasilBaris[]) {
  return {
    total: hasil.length,
    baru: hasil.filter((h) => h.status === "baru").length,
    perbarui: hasil.filter((h) => h.status === "perbarui").length,
    bermasalah: hasil.filter((h) => h.status === "bermasalah").length,
  };
}

app.post(
  "/api/import/siswa/pratinjau",
  requireAuth,
  requireRole(...PERAN_TULIS),
  requireFitur("import_excel", "import Excel"),
  async (c) => {
    const rows = bacaBarisImport(await readJson(c));
    if (!rows) {
      return c.json(
        { ok: false, message: "Data import kosong atau lebih dari 1000 baris." },
        400,
      );
    }
    const { hasil, kelasUmumBaru } = await nilaiImportSiswa(c.env.DB, rows);
    return c.json({
      ok: true,
      ringkasan: ringkasanImport(hasil),
      kelas_umum_baru: kelasUmumBaru,
      baris: hasil.map(({ baris, nama, status, pesan }) => ({ baris, nama, status, pesan })),
    });
  },
);

app.post(
  "/api/import/siswa",
  requireAuth,
  requireRole(...PERAN_TULIS),
  requireFitur("import_excel", "import Excel"),
  async (c) => {
    const rows = bacaBarisImport(await readJson(c));
    if (!rows) {
      return c.json(
        { ok: false, message: "Data import kosong atau lebih dari 1000 baris." },
        400,
      );
    }
    const { hasil, kelasUmumAda, kelasUmumBaru } = await nilaiImportSiswa(c.env.DB, rows);
    // Buat kelas umum baru sekali jalan, lalu baca id-nya untuk baris siswa.
    let kelasUmumDibuat = 0;
    if (kelasUmumAda && kelasUmumBaru.length > 0) {
      const buat = kelasUmumBaru.map((nama) =>
        c.env.DB.prepare(
          "INSERT OR IGNORE INTO kelas_umum (nama, aktif) VALUES (?, 1)",
        ).bind(nama),
      );
      for (let i = 0; i < buat.length; i += 100) {
        await c.env.DB.batch(buat.slice(i, i + 100));
      }
      const umumRows = await c.env.DB.prepare("SELECT id, nama FROM kelas_umum").all<{
        id: number;
        nama: string;
      }>();
      const umumByNama = new Map(
        (umumRows.results ?? []).map((row) => [row.nama.trim().toLowerCase(), row.id]),
      );
      for (const nama of kelasUmumBaru) {
        if (umumByNama.has(nama.toLowerCase())) kelasUmumDibuat += 1;
      }
      for (const item of hasil) {
        if (item.input && item.kelasUmumBaruNama) {
          item.input.kelas_umum_id =
            umumByNama.get(item.kelasUmumBaruNama.toLowerCase()) ?? null;
        }
      }
    }
    let ditambah = 0;
    let diperbarui = 0;
    // Tulis dengan batch (satu batch = satu query terhadap batas D1),
    // bukan satu query per siswa. Kolom non_muqim tidak disentuh import.
    const pernyataan: D1PreparedStatement[] = [];
    for (const item of hasil) {
      if (item.status === "bermasalah" || !item.input) continue;
      pernyataan.push(
        pernyataanTulisSiswa(c.env.DB, item.input, item.existingId ?? null, kelasUmumAda),
      );
      if (item.existingId) diperbarui += 1;
      else ditambah += 1;
    }
    for (let i = 0; i < pernyataan.length; i += 100) {
      await c.env.DB.batch(pernyataan.slice(i, i + 100));
    }
    const gagal = hasil.filter((h) => h.status === "bermasalah");
    return c.json({
      ok: true,
      ringkasan: {
        total: hasil.length,
        ditambah,
        diperbarui,
        gagal: gagal.length,
        kelas_umum_dibuat: kelasUmumDibuat,
      },
      baris_gagal: gagal.map(({ baris, nama, pesan }) => ({ baris, nama, pesan })),
      message: `Import selesai: ${ditambah} siswa ditambah, ${diperbarui} diperbarui, ${gagal.length} gagal.${kelasUmumDibuat > 0 ? ` ${kelasUmumDibuat} kelas umum dibuat otomatis.` : ""}`,
    });
  },
);

async function nilaiImportUstadz(db: D1Database, rows: JsonBody[]) {
  const multiSiap = await ustadzMapelSiap(db);
  const mapelRows = await db
    .prepare("SELECT id, nama FROM mapel")
    .all<{ id: number; nama: string }>();
  const mapelByNama = new Map(
    (mapelRows.results ?? []).map((row) => [row.nama.trim().toLowerCase(), row.id]),
  );
  const mapelIds = new Set((mapelRows.results ?? []).map((row) => row.id));
  // Sama seperti import siswa: ambil ustadz yang sudah ada sekali jalan,
  // jangan query per baris (batas query D1 per permintaan Worker).
  const ustadzRows = await db
    .prepare("SELECT id, nama, nip_nuptk, mapel_id FROM ustadz")
    .all<{
      id: number;
      nama: string;
      nip_nuptk: string | null;
      mapel_id: number | null;
    }>();
  const ustadzByNip = new Map<string, { id: number; nama: string }>();
  const ustadzByNama = new Map<string, { id: number; nama: string }>();
  const mapelLamaByUstadz = new Map<number, number[]>();
  for (const row of ustadzRows.results ?? []) {
    if (row.nip_nuptk) ustadzByNip.set(row.nip_nuptk, row);
    const kunciNama = row.nama.trim().toLowerCase();
    if (!ustadzByNama.has(kunciNama)) ustadzByNama.set(kunciNama, row);
    mapelLamaByUstadz.set(row.id, row.mapel_id !== null ? [row.mapel_id] : []);
  }
  if (multiSiap) {
    const pasangan = await db
      .prepare("SELECT ustadz_id, mapel_id FROM ustadz_mapel ORDER BY mapel_id")
      .all<{ ustadz_id: number; mapel_id: number }>();
    for (const row of ustadzRows.results ?? []) mapelLamaByUstadz.set(row.id, []);
    for (const pasanganRow of pasangan.results ?? []) {
      const daftar = mapelLamaByUstadz.get(pasanganRow.ustadz_id) ?? [];
      daftar.push(pasanganRow.mapel_id);
      mapelLamaByUstadz.set(pasanganRow.ustadz_id, daftar);
    }
  }
  const nipDiFile = new Map<string, number>();
  const hasil: Array<HasilBaris & { input?: UstadzInput; existingId?: number }> = [];

  for (const [index, row] of rows.entries()) {
    const baris = Number(row.baris) || index + 2;
    const namaTampil = teksWajib(row.nama, 120) || "(tanpa nama)";
    // Kolom Mapel/Program boleh berisi banyak nama dipisah koma atau
    // titik koma, misalnya "Tahfidz, Bahasa Arab".
    const mapelNamaMentah =
      typeof row.mapel_nama === "string" ? row.mapel_nama : "";
    const namaMapel = [
      ...new Map(
        mapelNamaMentah
          .split(/[,;]/)
          .map((nama) => nama.trim())
          .filter(Boolean)
          .map((nama) => [nama.toLowerCase(), nama] as const),
      ).values(),
    ];
    const mapelDiisi = namaMapel.length > 0 || row.mapel_id != null;
    let mapelIdsBaris: number[] = [];
    if (namaMapel.length > 0) {
      const tidakDikenal = namaMapel.filter(
        (nama) => !mapelByNama.has(nama.toLowerCase()),
      );
      if (tidakDikenal.length > 0) {
        hasil.push({
          baris,
          nama: namaTampil,
          status: "bermasalah",
          pesan: `Mapel/program ${tidakDikenal.map((nama) => `"${nama}"`).join(", ")} belum ada di menu Kelompok & Mapel. Buat dulu mapelnya atau kosongkan kolom ini.`,
        });
        continue;
      }
      mapelIdsBaris = namaMapel.map(
        (nama) => mapelByNama.get(nama.toLowerCase()) as number,
      );
    } else if (row.mapel_id != null) {
      const tunggal = idOpsional(row.mapel_id);
      if (tunggal === undefined) {
        hasil.push({
          baris,
          nama: namaTampil,
          status: "bermasalah",
          pesan: "Pilihan mapel/program tidak valid.",
        });
        continue;
      }
      mapelIdsBaris = tunggal === null ? [] : [tunggal];
    }
    if (!multiSiap && mapelIdsBaris.length > 1) {
      hasil.push({
        baris,
        nama: namaTampil,
        status: "bermasalah",
        pesan: PESAN_SQL_0006,
      });
      continue;
    }
    const { input, error } = bacaUstadzInput({ ...row, mapel_ids: mapelIdsBaris });
    if (error || !input) {
      hasil.push({ baris, nama: namaTampil, status: "bermasalah", pesan: error ?? "Data tidak valid." });
      continue;
    }
    if (input.nip_nuptk && nipDiFile.has(input.nip_nuptk)) {
      hasil.push({
        baris,
        nama: input.nama,
        status: "bermasalah",
        pesan: `NIP/NUPTK ${input.nip_nuptk} muncul dua kali di file (baris ${nipDiFile.get(input.nip_nuptk)} dan ${baris}).`,
      });
      continue;
    }
    if (input.nip_nuptk) nipDiFile.set(input.nip_nuptk, baris);

    let existingId: number | undefined;
    if (input.nip_nuptk) {
      const cocok = ustadzByNip.get(input.nip_nuptk);
      if (cocok) existingId = cocok.id;
    } else {
      const cocok = ustadzByNama.get(input.nama.trim().toLowerCase());
      if (cocok) existingId = cocok.id;
    }
    let masalah: string | null = null;
    if (input.mapel_ids.some((id) => !mapelIds.has(id))) {
      masalah = "Mapel/program yang dipilih tidak ditemukan.";
    } else if (input.nip_nuptk) {
      const duplikat = ustadzByNip.get(input.nip_nuptk);
      if (duplikat && duplikat.id !== (existingId ?? null)) {
        masalah = `NIP/NUPTK ${input.nip_nuptk} sudah dipakai ustadz "${duplikat.nama}".`;
      }
    }
    if (masalah) {
      hasil.push({ baris, nama: input.nama, status: "bermasalah", pesan: masalah });
      continue;
    }
    // Kolom Mapel kosong pada ustadz lama TIDAK menghapus mapel lama
    // (sama seperti kolom Kelompok/Kelas Umum pada import siswa);
    // mengosongkan mapel dilakukan lewat centang di form. Pada ustadz
    // baru, kosong berarti belum bermapel.
    if (existingId && !mapelDiisi) {
      input.mapel_ids = mapelLamaByUstadz.get(existingId) ?? [];
    }
    hasil.push({
      baris,
      nama: input.nama,
      status: existingId ? "perbarui" : "baru",
      pesan: existingId
        ? "Data ustadz yang sudah ada akan diperbarui."
        : "Ustadz baru akan ditambahkan.",
      input,
      existingId,
    });
  }
  return { hasil, multiSiap };
}

app.post(
  "/api/import/ustadz/pratinjau",
  requireAuth,
  requireRole(...PERAN_TULIS),
  requireFitur("import_excel", "import Excel"),
  async (c) => {
    const rows = bacaBarisImport(await readJson(c));
    if (!rows) {
      return c.json(
        { ok: false, message: "Data import kosong atau lebih dari 1000 baris." },
        400,
      );
    }
    const { hasil } = await nilaiImportUstadz(c.env.DB, rows);
    return c.json({
      ok: true,
      ringkasan: ringkasanImport(hasil),
      baris: hasil.map(({ baris, nama, status, pesan }) => ({ baris, nama, status, pesan })),
    });
  },
);

app.post(
  "/api/import/ustadz",
  requireAuth,
  requireRole(...PERAN_TULIS),
  requireFitur("import_excel", "import Excel"),
  async (c) => {
    const rows = bacaBarisImport(await readJson(c));
    if (!rows) {
      return c.json(
        { ok: false, message: "Data import kosong atau lebih dari 1000 baris." },
        400,
      );
    }
    const { hasil, multiSiap } = await nilaiImportUstadz(c.env.DB, rows);
    let ditambah = 0;
    let diperbarui = 0;
    const pernyataan: D1PreparedStatement[] = [];
    for (const item of hasil) {
      if (item.status === "bermasalah" || !item.input) continue;
      pernyataan.push(pernyataanTulisUstadz(c.env.DB, item.input, item.existingId ?? null));
      if (item.existingId) diperbarui += 1;
      else ditambah += 1;
    }
    for (let i = 0; i < pernyataan.length; i += 100) {
      await c.env.DB.batch(pernyataan.slice(i, i + 100));
    }
    if (multiSiap) {
      // Samakan centangan mapel: id ustadz baru dibaca sekali jalan
      // (cocokkan NIP/NUPTK atau nama), lalu tulis batch per 100.
      const semua = await c.env.DB.prepare(
        "SELECT id, nama, nip_nuptk FROM ustadz",
      ).all<{ id: number; nama: string; nip_nuptk: string | null }>();
      const byNip = new Map<string, number>();
      const byNama = new Map<string, number>();
      for (const row of semua.results ?? []) {
        if (row.nip_nuptk) byNip.set(row.nip_nuptk, row.id);
        const kunci = row.nama.trim().toLowerCase();
        if (!byNama.has(kunci)) byNama.set(kunci, row.id);
      }
      const pasangan: D1PreparedStatement[] = [];
      for (const item of hasil) {
        if (item.status === "bermasalah" || !item.input) continue;
        const ustadzId =
          item.existingId ??
          (item.input.nip_nuptk
            ? byNip.get(item.input.nip_nuptk)
            : byNama.get(item.input.nama.trim().toLowerCase()));
        if (!ustadzId) continue;
        pasangan.push(
          c.env.DB.prepare("DELETE FROM ustadz_mapel WHERE ustadz_id = ?").bind(ustadzId),
          ...item.input.mapel_ids.map((mapelId) =>
            c.env.DB
              .prepare("INSERT OR IGNORE INTO ustadz_mapel (ustadz_id, mapel_id) VALUES (?, ?)")
              .bind(ustadzId, mapelId),
          ),
        );
      }
      for (let i = 0; i < pasangan.length; i += 100) {
        await c.env.DB.batch(pasangan.slice(i, i + 100));
      }
    }
    const gagal = hasil.filter((h) => h.status === "bermasalah");
    return c.json({
      ok: true,
      ringkasan: { total: hasil.length, ditambah, diperbarui, gagal: gagal.length },
      baris_gagal: gagal.map(({ baris, nama, pesan }) => ({ baris, nama, pesan })),
      message: `Import selesai: ${ditambah} ustadz ditambah, ${diperbarui} diperbarui, ${gagal.length} gagal.`,
    });
  },
);

// ===== Absensi 3 sesi: Pagi, Sore, Malam (migrasi 0004) =====
// Daftar siswa adalah siswa aktif efektif KELOMPOK itu pada hari tanggal
// tersebut: anggota utama yang tidak cabang keluar + siswa cabang masuk.
// kelas_id yang dicatat adalah kelompok efektif saat absen, sehingga rekap
// per kelompok tetap stabil walau pengaturan cabang berubah sesudahnya.
// Bila status yang sama disimpan ulang dari kelompok efektif lain (cabang
// berubah), baris yang sama diperbarui dan kelas_id-nya mengikuti kelompok
// efektif terakhir. Kelas umum tidak menentukan absensi.

const MAKS_ABSENSI = 1000;

const requireMenuAbsensi = requireMenu("absensi", "Absensi");

function requireAbsensiSiap() {
  return async (c: Context<{ Bindings: Env; Variables: Variables }>, next: Next) => {
    if (!(await absensiSiap(c.env.DB))) {
      return c.json({ ok: false, kode: "sql_0004_belum", message: PESAN_SQL_0004 }, 503);
    }
    if (!(await cabangSiap(c.env.DB))) {
      return c.json({ ok: false, kode: "sql_0003_belum", message: PESAN_SQL_0003 }, 503);
    }
    await next();
  };
}

function sesiDariNilai(value: unknown): SesiAbsensi | null {
  const sesi = typeof value === "string" ? value.trim().toLowerCase() : "";
  return (SESI_KEYS as readonly string[]).includes(sesi)
    ? (sesi as SesiAbsensi)
    : null;
}

async function periksaSesiAktif(
  c: Context<{ Bindings: Env; Variables: Variables }>,
  sesi: SesiAbsensi,
) {
  const pengaturan = await readPengaturan(c.env.DB);
  if (!parseSaklarSesi(pengaturan.saklar_sesi_absensi)[sesi]) {
    return c.json(
      {
        ok: false,
        message: `Absen ${SESI_LABEL[sesi]} sedang dinonaktifkan di Pengaturan. Hubungi admin untuk mengaktifkannya.`,
      },
      403,
    );
  }
  return null;
}

type BarisAbsensiKelasRow = {
  siswa_id: number;
  nis: string | null;
  nisn: string | null;
  nama: string;
  jenis_kelamin: string | null;
  kelas_utama_id: number | null;
  kelas_utama_nama: string | null;
  kelas_umum_nama: string | null;
  status: string | null;
  keterangan: string | null;
};

const PILIH_EFEKTIF = `
  FROM siswa s
  LEFT JOIN kelas ku ON ku.id = s.kelas_id
  LEFT JOIN siswa_kelas_hari h ON h.siswa_id = s.id AND h.hari = ?
  WHERE s.aktif = 1 AND (
    (s.kelas_id = ? AND (h.kelas_id IS NULL OR h.kelas_id = ?))
    OR (h.kelas_id = ? AND (s.kelas_id IS NULL OR s.kelas_id <> ?))
  )`;

app.get(
  "/api/absensi",
  requireAuth,
  requireMenuAbsensi,
  requireAbsensiSiap(),
  async (c) => {
    const sesi = sesiDariNilai(c.req.query("sesi"));
    if (!sesi) {
      return c.json(
        { ok: false, message: "Sesi tidak valid. Gunakan pagi, sore, atau malam." },
        400,
      );
    }
    const sesiMati = await periksaSesiAktif(c, sesi);
    if (sesiMati) return sesiMati;
    const tanggal = (c.req.query("tanggal") ?? "").trim();
    if (!tanggal || !tanggalValid(tanggal)) {
      return c.json(
        { ok: false, message: "Tanggal harus berformat YYYY-MM-DD, contoh 2026-12-17." },
        400,
      );
    }
    const kelasId = Number(c.req.query("kelas_id"));
    const kelas = await ambilKelasAtau404(c, kelasId);
    if (!kelas) {
      return c.json({ ok: false, message: "Kelompok tidak ditemukan." }, 404);
    }
    const hari = hariDariTanggal(tanggal);
    const kelasUmumAda = await kelasUmumSiap(c.env.DB);
    const result = await c.env.DB.prepare(
      `SELECT s.id AS siswa_id, s.nis, s.nisn, s.nama, s.jenis_kelamin,
              s.kelas_id AS kelas_utama_id, ku.nama AS kelas_utama_nama,
              ${kelasUmumAda ? "kum.nama" : "NULL"} AS kelas_umum_nama,
              a.status, a.keterangan
       ${PILIH_EFEKTIF.replace(
         "FROM siswa s",
         `FROM siswa s
          ${kelasUmumAda ? "LEFT JOIN kelas_umum kum ON kum.id = s.kelas_umum_id" : ""}
          LEFT JOIN absensi a
            ON a.siswa_id = s.id AND a.tanggal = ? AND a.sesi = ?`,
       )}
       ORDER BY s.nama COLLATE NOCASE
       LIMIT ?`,
    )
      .bind(tanggal, sesi, hari, kelasId, kelasId, kelasId, kelasId, MAKS_ABSENSI)
      .all<BarisAbsensiKelasRow>();
    const baris = (result.results ?? []).map((row) => ({
      ...row,
      kelompok_utama_id: row.kelas_utama_id,
      kelompok_utama_nama: row.kelas_utama_nama,
      sumber: row.kelas_utama_id === kelasId ? "utama" : "cabang",
    }));
    const ringkasan = { hadir: 0, sakit: 0, izin: 0, alpa: 0, belum: 0 };
    for (const row of baris) {
      if (row.status === "H") ringkasan.hadir += 1;
      else if (row.status === "S") ringkasan.sakit += 1;
      else if (row.status === "I") ringkasan.izin += 1;
      else if (row.status === "A") ringkasan.alpa += 1;
      else ringkasan.belum += 1;
    }
    return c.json({
      ok: true,
      sesi,
      sesi_label: SESI_LABEL[sesi],
      tanggal,
      hari,
      nama_hari: NAMA_HARI[hari - 1],
      kelas: { id: kelas.id, nama: kelas.nama, aktif: kelas.aktif === 1 },
      kelompok: { id: kelas.id, nama: kelas.nama, aktif: kelas.aktif === 1 },
      baris,
      ringkasan,
      total: baris.length,
      total_cabang: baris.filter((b) => b.sumber === "cabang").length,
    });
  },
);

app.put(
  "/api/absensi",
  requireAuth,
  requireMenuAbsensi,
  requireAbsensiSiap(),
  async (c) => {
    const body = await readJson(c);
    const sesi = sesiDariNilai(body?.sesi);
    if (!sesi) {
      return c.json(
        { ok: false, message: "Sesi tidak valid. Gunakan pagi, sore, atau malam." },
        400,
      );
    }
    const sesiMati = await periksaSesiAktif(c, sesi);
    if (sesiMati) return sesiMati;
    const tanggal = typeof body?.tanggal === "string" ? body.tanggal.trim() : "";
    if (!tanggal || !tanggalValid(tanggal)) {
      return c.json(
        { ok: false, message: "Tanggal harus berformat YYYY-MM-DD, contoh 2026-12-17." },
        400,
      );
    }
    const kelasId = Number(body?.kelas_id);
    const kelas = await ambilKelasAtau404(c, kelasId);
    if (!kelas) {
      return c.json({ ok: false, message: "Kelompok tidak ditemukan." }, 404);
    }
    const mentah = body?.baris;
    if (!Array.isArray(mentah) || mentah.length === 0) {
      return c.json(
        { ok: false, message: "Belum ada baris absensi yang dipilih untuk disimpan." },
        400,
      );
    }
    if (mentah.length > MAKS_ABSENSI) {
      return c.json(
        {
          ok: false,
          message: `Terlalu banyak baris absensi. Maksimal ${MAKS_ABSENSI} baris sekali simpan.`,
        },
        400,
      );
    }
    type Isian = { siswa_id: number; status: string; keterangan: string | null };
    const isian: Isian[] = [];
    const terlihat = new Set<number>();
    for (const item of mentah) {
      const siswaId = Number((item as JsonBody)?.siswa_id);
      const status =
        typeof (item as JsonBody)?.status === "string"
          ? ((item as JsonBody).status as string).trim().toUpperCase()
          : "";
      if (!Number.isInteger(siswaId) || siswaId < 1) {
        return c.json({ ok: false, message: "Ada ID siswa yang tidak valid." }, 400);
      }
      if (!["H", "S", "I", "A"].includes(status)) {
        return c.json(
          { ok: false, message: "Status absensi harus H, S, I, atau A." },
          400,
        );
      }
      if (terlihat.has(siswaId)) {
        return c.json(
          { ok: false, message: "Ada siswa yang muncul dua kali dalam absensi." },
          400,
        );
      }
      terlihat.add(siswaId);
      isian.push({
        siswa_id: siswaId,
        status,
        keterangan: teksOpsional((item as JsonBody)?.keterangan, 200),
      });
    }
    // Satu query preload: siswa yang benar efektif di kelas ini pada hari
    // tanggal tersebut. Siswa cabang keluar hari itu tidak termasuk.
    const hari = hariDariTanggal(tanggal);
    const efektif = await c.env.DB.prepare(
      `SELECT s.id ${PILIH_EFEKTIF}`,
    )
      .bind(hari, kelasId, kelasId, kelasId, kelasId)
      .all<{ id: number }>();
    const efektifIds = new Set((efektif.results ?? []).map((row) => row.id));
    const tidakEfektif = isian.filter((item) => !efektifIds.has(item.siswa_id));
    if (tidakEfektif.length > 0) {
      return c.json(
        {
          ok: false,
          message: `Ada ${tidakEfektif.length} siswa yang hari ${NAMA_HARI[hari - 1]} tidak efektif di kelompok "${kelas.nama}" (mungkin cabang ke kelompok lain atau nonaktif). Muat ulang halaman lalu coba lagi.`,
        },
        400,
      );
    }
    const pernyataan = isian.map((item) =>
      c.env.DB.prepare(
        `INSERT INTO absensi (siswa_id, kelas_id, tanggal, sesi, status, keterangan)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(siswa_id, tanggal, sesi) DO UPDATE SET
           kelas_id = excluded.kelas_id,
           status = excluded.status,
           keterangan = excluded.keterangan,
           updated_at = datetime('now')`,
      ).bind(item.siswa_id, kelasId, tanggal, sesi, item.status, item.keterangan),
    );
    for (let i = 0; i < pernyataan.length; i += 100) {
      await c.env.DB.batch(pernyataan.slice(i, i + 100));
    }
    const ringkasan = { hadir: 0, sakit: 0, izin: 0, alpa: 0 };
    for (const item of isian) {
      if (item.status === "H") ringkasan.hadir += 1;
      else if (item.status === "S") ringkasan.sakit += 1;
      else if (item.status === "I") ringkasan.izin += 1;
      else ringkasan.alpa += 1;
    }
    return c.json({
      ok: true,
      sesi,
      tanggal,
      kelas: { id: kelas.id, nama: kelas.nama },
      kelompok: { id: kelas.id, nama: kelas.nama },
      tersimpan: isian.length,
      ringkasan,
      message: `Absen ${SESI_LABEL[sesi]} kelompok "${kelas.nama}" ${tanggal} disimpan: ${ringkasan.hadir} hadir, ${ringkasan.sakit} sakit, ${ringkasan.izin} izin, ${ringkasan.alpa} alpa.`,
    });
  },
);

type RekapAbsensiRow = {
  siswa_id: number;
  nis: string | null;
  nisn: string | null;
  nama: string;
  jenis_kelamin: string | null;
  kelas_utama_nama: string | null;
  kelas_umum_nama: string | null;
  hadir: number;
  sakit: number;
  izin: number;
  alpa: number;
  total: number;
};

async function balasRekapAbsensi(
  c: Context<{ Bindings: Env; Variables: Variables }>,
) {
  const sesi = sesiDariNilai(c.req.query("sesi"));
  if (!sesi) {
    return c.json(
      { ok: false, message: "Sesi tidak valid. Gunakan pagi, sore, atau malam." },
      400,
    );
  }
  const sesiMati = await periksaSesiAktif(c, sesi);
  if (sesiMati) return sesiMati;
  const bulan = (c.req.query("bulan") ?? "").trim();
  if (!bulanValid(bulan)) {
    return c.json(
      { ok: false, message: "Bulan harus berformat YYYY-MM, contoh 2026-12." },
      400,
    );
  }
  const kelasId = Number(c.req.query("kelas_id"));
  const kelas = await ambilKelasAtau404(c, kelasId);
  if (!kelas) {
    return c.json({ ok: false, message: "Kelompok tidak ditemukan." }, 404);
  }
  // Roster rekap: siswa aktif anggota utama kelas ini, siswa yang cabang ke
  // kelas ini pada hari apa pun, dan siswa yang punya catatan di kelas ini
  // pada bulan+sesi tersebut. Hitungan hanya dari catatan kelas_id ini,
  // sehingga stabil walau cabang berubah sesudah absen dicatat.
  const kelasUmumAda = await kelasUmumSiap(c.env.DB);
  const result = await c.env.DB.prepare(
    `SELECT s.id AS siswa_id, s.nis, s.nisn, s.nama, s.jenis_kelamin,
            ku.nama AS kelas_utama_nama,
            ${kelasUmumAda ? "kum.nama" : "NULL"} AS kelas_umum_nama,
            SUM(CASE WHEN a.status = 'H' THEN 1 ELSE 0 END) AS hadir,
            SUM(CASE WHEN a.status = 'S' THEN 1 ELSE 0 END) AS sakit,
            SUM(CASE WHEN a.status = 'I' THEN 1 ELSE 0 END) AS izin,
            SUM(CASE WHEN a.status = 'A' THEN 1 ELSE 0 END) AS alpa,
            COUNT(a.id) AS total
     FROM siswa s
     LEFT JOIN kelas ku ON ku.id = s.kelas_id
     ${kelasUmumAda ? "LEFT JOIN kelas_umum kum ON kum.id = s.kelas_umum_id" : ""}
     LEFT JOIN absensi a
       ON a.siswa_id = s.id AND a.kelas_id = ? AND a.sesi = ?
          AND substr(a.tanggal, 1, 7) = ?
     WHERE s.aktif = 1 AND (
       s.kelas_id = ?
       OR EXISTS (SELECT 1 FROM siswa_kelas_hari h
                  WHERE h.siswa_id = s.id AND h.kelas_id = ?)
       OR EXISTS (SELECT 1 FROM absensi a2
                  WHERE a2.siswa_id = s.id AND a2.kelas_id = ?
                    AND a2.sesi = ? AND substr(a2.tanggal, 1, 7) = ?)
     )
     GROUP BY s.id
     ORDER BY s.nama COLLATE NOCASE
     LIMIT ?`,
  )
    .bind(kelasId, sesi, bulan, kelasId, kelasId, kelasId, sesi, bulan, MAKS_ABSENSI)
    .all<RekapAbsensiRow>();
  const rekap = (result.results ?? []).map((row) => ({
    ...row,
    kelompok_utama_nama: row.kelas_utama_nama,
    persen_hadir:
      row.total > 0 ? Math.round((row.hadir / row.total) * 1000) / 10 : null,
  }));
  return c.json({
    ok: true,
    sesi,
    sesi_label: SESI_LABEL[sesi],
    bulan,
    kelas: { id: kelas.id, nama: kelas.nama, aktif: kelas.aktif === 1 },
    kelompok: { id: kelas.id, nama: kelas.nama, aktif: kelas.aktif === 1 },
    rekap,
    total: rekap.length,
  });
}

app.get(
  "/api/absensi/rekap",
  requireAuth,
  requireMenuAbsensi,
  requireAbsensiSiap(),
  balasRekapAbsensi,
);

app.get(
  "/api/absensi/rekap/export-data",
  requireAuth,
  requireMenuAbsensi,
  requireAbsensiSiap(),
  requireFitur("export_excel", "export Excel"),
  balasRekapAbsensi,
);

app.get(
  "/api/absensi/rekap/cetak-data",
  requireAuth,
  requireMenuAbsensi,
  requireAbsensiSiap(),
  requireFitur("cetak", "cetak"),
  balasRekapAbsensi,
);

// Rekap per siswa dan per kelas umum membaca catatan absensi yang sama
// (per kelompok efektif). Sesi yang saklarnya mati tidak ditampilkan dan
// tidak dihitung, konsisten dengan rekap per kelompok. Tanpa SQL baru.

type RingkasanSesi = {
  hadir: number;
  sakit: number;
  izin: number;
  alpa: number;
  total: number;
  persen_hadir: number | null;
};

function ringkasanSesiKosong(): RingkasanSesi {
  return { hadir: 0, sakit: 0, izin: 0, alpa: 0, total: 0, persen_hadir: null };
}

function selesaikanRingkasan(r: RingkasanSesi): RingkasanSesi {
  return {
    ...r,
    persen_hadir: r.total > 0 ? Math.round((r.hadir / r.total) * 1000) / 10 : null,
  };
}

async function sesiAbsensiAktif(
  c: Context<{ Bindings: Env; Variables: Variables }>,
): Promise<SesiAbsensi[]> {
  const pengaturan = await readPengaturan(c.env.DB);
  const saklar = parseSaklarSesi(pengaturan.saklar_sesi_absensi);
  return SESI_KEYS.filter((sesi) => saklar[sesi]);
}

const PESAN_SEMUA_SESI_MATI =
  "Semua sesi absensi (Pagi, Sore, Malam) sedang dinonaktifkan di Pengaturan. Hubungi admin untuk mengaktifkannya.";

async function balasRekapSiswa(
  c: Context<{ Bindings: Env; Variables: Variables }>,
) {
  const bulan = (c.req.query("bulan") ?? "").trim();
  if (!bulanValid(bulan)) {
    return c.json(
      { ok: false, message: "Bulan harus berformat YYYY-MM, contoh 2026-12." },
      400,
    );
  }
  const siswaId = Number(c.req.query("siswa_id"));
  if (!Number.isInteger(siswaId) || siswaId < 1) {
    return c.json(
      { ok: false, message: "Pilih siswa dulu untuk melihat rekapnya." },
      400,
    );
  }
  const sesiAktif = await sesiAbsensiAktif(c);
  if (sesiAktif.length === 0) {
    return c.json({ ok: false, message: PESAN_SEMUA_SESI_MATI }, 403);
  }
  const kelasUmumAda = await kelasUmumSiap(c.env.DB);
  const siswa = await c.env.DB.prepare(
    `SELECT s.id, s.nis, s.nisn, s.nama, s.jenis_kelamin, s.aktif,
            s.kelas_id AS kelompok_utama_id, k.nama AS kelompok_utama_nama,
            ${kelasUmumAda ? "s.kelas_umum_id" : "NULL"} AS kelas_umum_id,
            ${kelasUmumAda ? "kum.nama" : "NULL"} AS kelas_umum_nama
     FROM siswa s
     LEFT JOIN kelas k ON k.id = s.kelas_id
     ${kelasUmumAda ? "LEFT JOIN kelas_umum kum ON kum.id = s.kelas_umum_id" : ""}
     WHERE s.id = ?`,
  )
    .bind(siswaId)
    .first<{
      id: number;
      nis: string | null;
      nisn: string | null;
      nama: string;
      jenis_kelamin: string | null;
      aktif: number;
      kelompok_utama_id: number | null;
      kelompok_utama_nama: string | null;
      kelas_umum_id: number | null;
      kelas_umum_nama: string | null;
    }>();
  if (!siswa) {
    return c.json({ ok: false, message: "Siswa tidak ditemukan." }, 404);
  }
  const tandaSesi = sesiAktif.map(() => "?").join(", ");
  const [rincianResult, cabangResult] = await Promise.all([
    c.env.DB.prepare(
      `SELECT a.tanggal, a.sesi, a.status, a.keterangan,
              a.kelas_id AS kelompok_id, k.nama AS kelompok_nama
       FROM absensi a
       LEFT JOIN kelas k ON k.id = a.kelas_id
       WHERE a.siswa_id = ? AND substr(a.tanggal, 1, 7) = ?
         AND a.sesi IN (${tandaSesi})
       ORDER BY a.tanggal,
         CASE a.sesi WHEN 'pagi' THEN 1 WHEN 'sore' THEN 2 ELSE 3 END`,
    )
      .bind(siswaId, bulan, ...sesiAktif)
      .all<{
        tanggal: string;
        sesi: SesiAbsensi;
        status: string;
        keterangan: string | null;
        kelompok_id: number;
        kelompok_nama: string | null;
      }>(),
    c.env.DB.prepare(
      `SELECT h.hari, h.kelas_id, k.nama AS kelas_nama
       FROM siswa_kelas_hari h JOIN kelas k ON k.id = h.kelas_id
       WHERE h.siswa_id = ? ORDER BY h.hari`,
    )
      .bind(siswaId)
      .all<{ hari: number; kelas_id: number; kelas_nama: string }>(),
  ]);
  const perSesi = new Map<SesiAbsensi, RingkasanSesi>(
    sesiAktif.map((sesi) => [sesi, ringkasanSesiKosong()]),
  );
  const gabungan = ringkasanSesiKosong();
  const rincian = (rincianResult.results ?? []).map((row) => {
    const ringkas = perSesi.get(row.sesi);
    for (const target of ringkas ? [ringkas, gabungan] : [gabungan]) {
      if (row.status === "H") target.hadir += 1;
      else if (row.status === "S") target.sakit += 1;
      else if (row.status === "I") target.izin += 1;
      else if (row.status === "A") target.alpa += 1;
      target.total += 1;
    }
    const hari = hariDariTanggal(row.tanggal);
    return {
      tanggal: row.tanggal,
      hari,
      nama_hari: NAMA_HARI[hari - 1],
      sesi: row.sesi,
      sesi_label: SESI_LABEL[row.sesi],
      status: row.status,
      keterangan: row.keterangan,
      kelompok_id: row.kelompok_id,
      kelompok_nama: row.kelompok_nama,
      // Cabang = terabsen di kelompok lain dari kelompok utamanya.
      // Siswa belum berkelompok utama tidak dilabeli cabang.
      cabang:
        siswa.kelompok_utama_id !== null &&
        row.kelompok_id !== siswa.kelompok_utama_id,
    };
  });
  const ringkasan: Record<string, RingkasanSesi> = {};
  for (const sesi of sesiAktif) {
    ringkasan[sesi] = selesaikanRingkasan(perSesi.get(sesi) ?? ringkasanSesiKosong());
  }
  ringkasan.gabungan = selesaikanRingkasan(gabungan);
  return c.json({
    ok: true,
    bulan,
    sesi_aktif: sesiAktif,
    siswa: {
      id: siswa.id,
      nis: siswa.nis,
      nisn: siswa.nisn,
      nama: siswa.nama,
      jenis_kelamin: siswa.jenis_kelamin,
      aktif: siswa.aktif === 1,
      kelas_umum_id: siswa.kelas_umum_id,
      kelas_umum_nama: siswa.kelas_umum_nama,
      kelompok_utama_id: siswa.kelompok_utama_id,
      kelompok_utama_nama: siswa.kelompok_utama_nama,
      cabang: (cabangResult.results ?? []).map((row) => ({
        hari: row.hari,
        nama_hari: NAMA_HARI[row.hari - 1],
        kelas_id: row.kelas_id,
        kelas_nama: row.kelas_nama,
      })),
    },
    ringkasan,
    rincian,
    total: rincian.length,
  });
}

app.get(
  "/api/absensi/rekap-siswa",
  requireAuth,
  requireMenuAbsensi,
  requireAbsensiSiap(),
  balasRekapSiswa,
);

app.get(
  "/api/absensi/rekap-siswa/export-data",
  requireAuth,
  requireMenuAbsensi,
  requireAbsensiSiap(),
  requireFitur("export_excel", "export Excel"),
  balasRekapSiswa,
);

app.get(
  "/api/absensi/rekap-siswa/cetak-data",
  requireAuth,
  requireMenuAbsensi,
  requireAbsensiSiap(),
  requireFitur("cetak", "cetak"),
  balasRekapSiswa,
);

type RekapKelasUmumRow = {
  siswa_id: number;
  nis: string | null;
  nisn: string | null;
  nama: string;
  jenis_kelamin: string | null;
  aktif: number;
  kelompok_utama_id: number | null;
  kelompok_utama_nama: string | null;
  [kolom: string]: string | number | null;
};

async function balasRekapKelasUmum(
  c: Context<{ Bindings: Env; Variables: Variables }>,
) {
  const bulan = (c.req.query("bulan") ?? "").trim();
  if (!bulanValid(bulan)) {
    return c.json(
      { ok: false, message: "Bulan harus berformat YYYY-MM, contoh 2026-12." },
      400,
    );
  }
  const kelasUmumId = Number(c.req.query("kelas_umum_id"));
  if (!Number.isInteger(kelasUmumId) || kelasUmumId < 1) {
    return c.json(
      { ok: false, message: "Pilih kelas umum dulu untuk melihat rekapnya." },
      400,
    );
  }
  if (!(await kelasUmumSiap(c.env.DB))) {
    return c.json({ ok: false, kode: "sql_0005_belum", message: PESAN_SQL_0005 }, 503);
  }
  const sesiAktif = await sesiAbsensiAktif(c);
  if (sesiAktif.length === 0) {
    return c.json({ ok: false, message: PESAN_SEMUA_SESI_MATI }, 403);
  }
  const kelasUmum = await c.env.DB.prepare(
    "SELECT id, nama, aktif FROM kelas_umum WHERE id = ?",
  )
    .bind(kelasUmumId)
    .first<{ id: number; nama: string; aktif: number }>();
  if (!kelasUmum) {
    return c.json({ ok: false, message: "Kelas umum tidak ditemukan." }, 404);
  }
  const tandaSesi = sesiAktif.map(() => "?").join(", ");
  // Satu query agregat: hitungan H/S/I/A per sesi untuk semua siswa kelas
  // umum ini. Roster = siswa aktif kelas umum ini (termasuk belum
  // berkelompok) ditambah siswa nonaktif yang masih punya catatan bulan
  // ini, agar catatan mereka tidak hilang dari rekap wali kelas; siswa
  // nonaktif tanpa catatan bulan ini tidak ditampilkan.
  const kolomHitung = SESI_KEYS.flatMap((sesi) => [
    `SUM(CASE WHEN a.sesi = '${sesi}' AND a.status = 'H' THEN 1 ELSE 0 END) AS ${sesi}_hadir`,
    `SUM(CASE WHEN a.sesi = '${sesi}' AND a.status = 'S' THEN 1 ELSE 0 END) AS ${sesi}_sakit`,
    `SUM(CASE WHEN a.sesi = '${sesi}' AND a.status = 'I' THEN 1 ELSE 0 END) AS ${sesi}_izin`,
    `SUM(CASE WHEN a.sesi = '${sesi}' AND a.status = 'A' THEN 1 ELSE 0 END) AS ${sesi}_alpa`,
    `SUM(CASE WHEN a.sesi = '${sesi}' THEN 1 ELSE 0 END) AS ${sesi}_total`,
  ]).join(",\n            ");
  const [result, cabangResult] = await Promise.all([
    c.env.DB.prepare(
      `SELECT s.id AS siswa_id, s.nis, s.nisn, s.nama, s.jenis_kelamin,
              s.aktif, s.kelas_id AS kelompok_utama_id,
              ku.nama AS kelompok_utama_nama,
              ${kolomHitung}
       FROM siswa s
       LEFT JOIN kelas ku ON ku.id = s.kelas_id
       LEFT JOIN absensi a
         ON a.siswa_id = s.id AND substr(a.tanggal, 1, 7) = ?
            AND a.sesi IN (${tandaSesi})
       WHERE s.kelas_umum_id = ? AND (
         s.aktif = 1
         OR EXISTS (SELECT 1 FROM absensi a2
                    WHERE a2.siswa_id = s.id
                      AND substr(a2.tanggal, 1, 7) = ?
                      AND a2.sesi IN (${tandaSesi}))
       )
       GROUP BY s.id
       ORDER BY s.aktif DESC, s.nama COLLATE NOCASE
       LIMIT ?`,
    )
      .bind(bulan, ...sesiAktif, kelasUmumId, bulan, ...sesiAktif, MAKS_ABSENSI)
      .all<RekapKelasUmumRow>(),
    c.env.DB.prepare(
      `SELECT h.siswa_id, h.hari, h.kelas_id, k.nama AS kelas_nama
       FROM siswa_kelas_hari h
       JOIN kelas k ON k.id = h.kelas_id
       JOIN siswa s ON s.id = h.siswa_id
       WHERE s.kelas_umum_id = ? ORDER BY h.hari`,
    )
      .bind(kelasUmumId)
      .all<{ siswa_id: number; hari: number; kelas_id: number; kelas_nama: string }>(),
  ]);
  const petaCabang = new Map<number, Array<Record<string, unknown>>>();
  for (const row of cabangResult.results ?? []) {
    const daftar = petaCabang.get(row.siswa_id) ?? [];
    daftar.push({
      hari: row.hari,
      nama_hari: NAMA_HARI[row.hari - 1],
      kelas_id: row.kelas_id,
      kelas_nama: row.kelas_nama,
    });
    petaCabang.set(row.siswa_id, daftar);
  }
  const rekap = (result.results ?? []).map((row) => {
    const sesi: Record<string, RingkasanSesi> = {};
    const gabungan = ringkasanSesiKosong();
    for (const kunci of sesiAktif) {
      const ringkas: RingkasanSesi = {
        hadir: Number(row[`${kunci}_hadir`] ?? 0),
        sakit: Number(row[`${kunci}_sakit`] ?? 0),
        izin: Number(row[`${kunci}_izin`] ?? 0),
        alpa: Number(row[`${kunci}_alpa`] ?? 0),
        total: Number(row[`${kunci}_total`] ?? 0),
        persen_hadir: null,
      };
      sesi[kunci] = selesaikanRingkasan(ringkas);
      gabungan.hadir += ringkas.hadir;
      gabungan.sakit += ringkas.sakit;
      gabungan.izin += ringkas.izin;
      gabungan.alpa += ringkas.alpa;
      gabungan.total += ringkas.total;
    }
    return {
      siswa_id: row.siswa_id,
      nis: row.nis,
      nisn: row.nisn,
      nama: row.nama,
      jenis_kelamin: row.jenis_kelamin,
      aktif: row.aktif === 1,
      kelompok_utama_id: row.kelompok_utama_id,
      kelompok_utama_nama: row.kelompok_utama_nama,
      cabang: petaCabang.get(row.siswa_id) ?? [],
      sesi,
      gabungan: selesaikanRingkasan(gabungan),
    };
  });
  return c.json({
    ok: true,
    bulan,
    sesi_aktif: sesiAktif,
    kelas_umum: {
      id: kelasUmum.id,
      nama: kelasUmum.nama,
      aktif: kelasUmum.aktif === 1,
    },
    rekap,
    total: rekap.length,
  });
}

app.get(
  "/api/absensi/rekap-kelas-umum",
  requireAuth,
  requireMenuAbsensi,
  requireAbsensiSiap(),
  balasRekapKelasUmum,
);

app.get(
  "/api/absensi/rekap-kelas-umum/export-data",
  requireAuth,
  requireMenuAbsensi,
  requireAbsensiSiap(),
  requireFitur("export_excel", "export Excel"),
  balasRekapKelasUmum,
);

app.get(
  "/api/absensi/rekap-kelas-umum/cetak-data",
  requireAuth,
  requireMenuAbsensi,
  requireAbsensiSiap(),
  requireFitur("cetak", "cetak"),
  balasRekapKelasUmum,
);

// ===== Siswa Non Muqim: daftar centang + absensi kehadiran =====

const MAKS_NON_MUQIM = 1000;
const PESAN_SQL_0002 =
  "Menu Siswa Non Muqim belum siap. Jalankan dulu isi file migrations/0002_non_muqim.sql sekali di D1 Console, lalu muat ulang halaman ini.";

async function nonMuqimSiap(db: D1Database): Promise<boolean> {
  const [kolom, tabel] = await Promise.all([
    db
      .prepare("SELECT name FROM pragma_table_info('siswa') WHERE name = 'non_muqim'")
      .first<{ name: string }>(),
    db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'absensi_non_muqim'",
      )
      .first<{ name: string }>(),
  ]);
  return Boolean(kolom && tabel);
}

function requireNonMuqimSiap() {
  return async (c: Context<{ Bindings: Env; Variables: Variables }>, next: Next) => {
    if (!(await nonMuqimSiap(c.env.DB))) {
      return c.json({ ok: false, kode: "sql_0002_belum", message: PESAN_SQL_0002 }, 503);
    }
    await next();
  };
}

const requireMenuNonMuqim = requireMenu("non_muqim", "Siswa Non Muqim");

type SiswaNonMuqimRow = {
  id: number;
  nis: string | null;
  nisn: string | null;
  nama: string;
  jenis_kelamin: string | null;
  kelas_id: number | null;
  kelas_nama: string | null;
  kelas_umum_nama: string | null;
  aktif: number;
  non_muqim: number;
};

app.get(
  "/api/non-muqim/daftar",
  requireAuth,
  requireRole(...PERAN_TULIS),
  requireMenuNonMuqim,
  requireNonMuqimSiap(),
  async (c) => {
    const saring = (c.req.query("saring") ?? "semua").trim().toLowerCase();
    if (!["semua", "non_muqim", "bukan"].includes(saring)) {
      return c.json(
        {
          ok: false,
          message: "Saringan tidak dikenal. Gunakan semua, non_muqim, atau bukan.",
        },
        400,
      );
    }
    const cari = (c.req.query("cari") ?? "").trim().slice(0, 100);
    const where: string[] = [];
    const bind: unknown[] = [];
    if (saring === "non_muqim") where.push("s.non_muqim = 1");
    else if (saring === "bukan") where.push("s.non_muqim = 0");
    if (cari) {
      where.push(
        "(s.nama LIKE ? ESCAPE '\\' OR s.nis LIKE ? ESCAPE '\\' OR s.nisn LIKE ? ESCAPE '\\')",
      );
      const pola = `%${escapeLike(cari)}%`;
      bind.push(pola, pola, pola);
    }
    const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
    const kelasUmumAda = await kelasUmumSiap(c.env.DB);
    const [daftar, terpilih] = await Promise.all([
      c.env.DB.prepare(
        `SELECT s.id, s.nis, s.nisn, s.nama, s.jenis_kelamin, s.kelas_id,
                k.nama AS kelas_nama,
                ${kelasUmumAda ? "kum.nama" : "NULL"} AS kelas_umum_nama,
                s.aktif, s.non_muqim
         FROM siswa s LEFT JOIN kelas k ON k.id = s.kelas_id
         ${kelasUmumAda ? "LEFT JOIN kelas_umum kum ON kum.id = s.kelas_umum_id" : ""}
         ${whereSql}
         ORDER BY s.non_muqim DESC, s.aktif DESC, k.nama COLLATE NOCASE, s.nama COLLATE NOCASE
         LIMIT ?`,
      )
        .bind(...bind, MAKS_NON_MUQIM)
        .all<SiswaNonMuqimRow>(),
      c.env.DB.prepare("SELECT id FROM siswa WHERE non_muqim = 1 ORDER BY nama COLLATE NOCASE")
        .all<{ id: number }>(),
    ]);
    const siswa = (daftar.results ?? []).map((row) => ({
      id: row.id,
      nis: row.nis,
      nisn: row.nisn,
      nama: row.nama,
      jenis_kelamin: row.jenis_kelamin,
      kelas_id: row.kelas_id,
      kelas_nama: row.kelas_nama,
      kelompok_nama: row.kelas_nama,
      kelas_umum_nama: row.kelas_umum_nama,
      aktif: row.aktif === 1,
      non_muqim: row.non_muqim === 1,
    }));
    return c.json({
      ok: true,
      siswa,
      non_muqim_ids: (terpilih.results ?? []).map((row) => row.id),
      total: siswa.length,
    });
  },
);

app.put(
  "/api/non-muqim/daftar",
  requireAuth,
  requireRole(...PERAN_TULIS),
  requireMenuNonMuqim,
  requireNonMuqimSiap(),
  async (c) => {
    const body = await readJson(c);
    const mentah = body?.siswa_ids;
    if (!Array.isArray(mentah)) {
      return c.json({ ok: false, message: "Daftar siswa terpilih tidak valid." }, 400);
    }
    if (mentah.length > MAKS_NON_MUQIM) {
      return c.json(
        {
          ok: false,
          message: `Terlalu banyak siswa dipilih. Maksimal ${MAKS_NON_MUQIM} siswa sekali simpan.`,
        },
        400,
      );
    }
    const terpilih: number[] = [];
    const terlihat = new Set<number>();
    for (const nilai of mentah) {
      const id = Number(nilai);
      if (!Number.isInteger(id) || id < 1) {
        return c.json(
          { ok: false, message: "Ada ID siswa yang tidak valid dalam pilihan." },
          400,
        );
      }
      if (!terlihat.has(id)) {
        terlihat.add(id);
        terpilih.push(id);
      }
    }
    const ada = new Set<number>();
    for (let i = 0; i < terpilih.length; i += 50) {
      const potongan = terpilih.slice(i, i + 50);
      const tanda = potongan.map(() => "?").join(", ");
      const rows = await c.env.DB.prepare(`SELECT id FROM siswa WHERE id IN (${tanda})`)
        .bind(...potongan)
        .all<{ id: number }>();
      for (const row of rows.results ?? []) ada.add(row.id);
    }
    if (ada.size !== terpilih.length) {
      const hilang = terpilih.filter((id) => !ada.has(id));
      return c.json(
        {
          ok: false,
          message: `Siswa dengan ID ${hilang.join(", ")} tidak ditemukan. Muat ulang daftar lalu coba lagi.`,
        },
        400,
      );
    }
    const lama = await c.env.DB.prepare("SELECT id FROM siswa WHERE non_muqim = 1")
      .all<{ id: number }>();
    const lamaIds = new Set((lama.results ?? []).map((row) => row.id));
    const masuk = terpilih.filter((id) => !lamaIds.has(id)).length;
    const keluar = [...lamaIds].filter((id) => !terlihat.has(id)).length;

    const pernyataan = [
      c.env.DB.prepare(
        "UPDATE siswa SET non_muqim = 0, updated_at = datetime('now') WHERE non_muqim = 1",
      ),
    ];
    for (let i = 0; i < terpilih.length; i += 50) {
      const potongan = terpilih.slice(i, i + 50);
      const tanda = potongan.map(() => "?").join(", ");
      pernyataan.push(
        c.env.DB.prepare(
          `UPDATE siswa SET non_muqim = 1, updated_at = datetime('now') WHERE id IN (${tanda})`,
        ).bind(...potongan),
      );
    }
    await c.env.DB.batch(pernyataan);

    const ringkas: string[] = [];
    if (masuk > 0) ringkas.push(`${masuk} siswa menjadi non muqim`);
    if (keluar > 0) ringkas.push(`${keluar} siswa bukan non muqim lagi`);
    return c.json({
      ok: true,
      non_muqim_ids: terpilih,
      total_non_muqim: terpilih.length,
      masuk,
      keluar,
      message:
        ringkas.length > 0
          ? `Daftar siswa non muqim disimpan: ${ringkas.join(", ")}. Sekarang ${terpilih.length} siswa.`
          : `Daftar siswa non muqim tidak berubah (${terpilih.length} siswa).`,
    });
  },
);

type BarisAbsensiRow = {
  siswa_id: number;
  nis: string | null;
  nisn: string | null;
  nama: string;
  jenis_kelamin: string | null;
  kelas_nama: string | null;
  kelas_umum_nama: string | null;
  status: string | null;
  keterangan: string | null;
};

app.get(
  "/api/non-muqim/absensi",
  requireAuth,
  requireMenuNonMuqim,
  requireNonMuqimSiap(),
  async (c) => {
    const tanggal = (c.req.query("tanggal") ?? "").trim();
    if (!tanggal || !tanggalValid(tanggal)) {
      return c.json(
        { ok: false, message: "Tanggal harus berformat YYYY-MM-DD, contoh 2026-12-15." },
        400,
      );
    }
    const kelasUmumAda = await kelasUmumSiap(c.env.DB);
    const result = await c.env.DB.prepare(
      `SELECT s.id AS siswa_id, s.nis, s.nisn, s.nama, s.jenis_kelamin,
              k.nama AS kelas_nama,
              ${kelasUmumAda ? "kum.nama" : "NULL"} AS kelas_umum_nama,
              a.status, a.keterangan
       FROM siswa s
       LEFT JOIN kelas k ON k.id = s.kelas_id
       ${kelasUmumAda ? "LEFT JOIN kelas_umum kum ON kum.id = s.kelas_umum_id" : ""}
       LEFT JOIN absensi_non_muqim a ON a.siswa_id = s.id AND a.tanggal = ?
       WHERE s.non_muqim = 1 AND s.aktif = 1
       ORDER BY k.nama COLLATE NOCASE, s.nama COLLATE NOCASE
       LIMIT ?`,
    )
      .bind(tanggal, MAKS_NON_MUQIM)
      .all<BarisAbsensiRow>();
    const baris = (result.results ?? []).map((row) => ({
      ...row,
      kelompok_nama: row.kelas_nama,
    }));
    const ringkasan = { hadir: 0, sakit: 0, izin: 0, alpa: 0, belum: 0 };
    for (const row of baris) {
      if (row.status === "H") ringkasan.hadir += 1;
      else if (row.status === "S") ringkasan.sakit += 1;
      else if (row.status === "I") ringkasan.izin += 1;
      else if (row.status === "A") ringkasan.alpa += 1;
      else ringkasan.belum += 1;
    }
    return c.json({ ok: true, tanggal, baris, ringkasan, total: baris.length });
  },
);

app.put(
  "/api/non-muqim/absensi",
  requireAuth,
  requireMenuNonMuqim,
  requireNonMuqimSiap(),
  async (c) => {
    const body = await readJson(c);
    const tanggal = typeof body?.tanggal === "string" ? body.tanggal.trim() : "";
    if (!tanggal || !tanggalValid(tanggal)) {
      return c.json(
        { ok: false, message: "Tanggal harus berformat YYYY-MM-DD, contoh 2026-12-15." },
        400,
      );
    }
    const mentah = body?.baris;
    if (!Array.isArray(mentah) || mentah.length === 0) {
      return c.json(
        { ok: false, message: "Belum ada baris absensi yang dipilih untuk disimpan." },
        400,
      );
    }
    if (mentah.length > MAKS_NON_MUQIM) {
      return c.json(
        {
          ok: false,
          message: `Terlalu banyak baris absensi. Maksimal ${MAKS_NON_MUQIM} baris sekali simpan.`,
        },
        400,
      );
    }
    type Isian = { siswa_id: number; status: string; keterangan: string | null };
    const isian: Isian[] = [];
    const terlihat = new Set<number>();
    for (const item of mentah) {
      const siswaId = Number((item as JsonBody)?.siswa_id);
      const status =
        typeof (item as JsonBody)?.status === "string"
          ? ((item as JsonBody).status as string).trim().toUpperCase()
          : "";
      if (!Number.isInteger(siswaId) || siswaId < 1) {
        return c.json({ ok: false, message: "Ada ID siswa yang tidak valid." }, 400);
      }
      if (!["H", "S", "I", "A"].includes(status)) {
        return c.json(
          { ok: false, message: "Status absensi harus H, S, I, atau A." },
          400,
        );
      }
      if (terlihat.has(siswaId)) {
        return c.json(
          { ok: false, message: "Ada siswa yang muncul dua kali dalam absensi." },
          400,
        );
      }
      terlihat.add(siswaId);
      isian.push({
        siswa_id: siswaId,
        status,
        keterangan: teksOpsional((item as JsonBody)?.keterangan, 200),
      });
    }
    // Satu query untuk memastikan semua siswa memang non muqim aktif.
    const berhak = await c.env.DB.prepare(
      "SELECT id FROM siswa WHERE non_muqim = 1 AND aktif = 1",
    ).all<{ id: number }>();
    const berhakIds = new Set((berhak.results ?? []).map((row) => row.id));
    const tidakBerhak = isian.filter((item) => !berhakIds.has(item.siswa_id));
    if (tidakBerhak.length > 0) {
      return c.json(
        {
          ok: false,
          message:
            "Ada siswa yang bukan non muqim aktif dalam absensi ini. Muat ulang halaman lalu coba lagi.",
        },
        400,
      );
    }
    const pernyataan = isian.map((item) =>
      c.env.DB.prepare(
        `INSERT INTO absensi_non_muqim (siswa_id, tanggal, status, keterangan)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(siswa_id, tanggal) DO UPDATE SET
           status = excluded.status,
           keterangan = excluded.keterangan,
           updated_at = datetime('now')`,
      ).bind(item.siswa_id, tanggal, item.status, item.keterangan),
    );
    for (let i = 0; i < pernyataan.length; i += 100) {
      await c.env.DB.batch(pernyataan.slice(i, i + 100));
    }
    const ringkasan = { hadir: 0, sakit: 0, izin: 0, alpa: 0 };
    for (const item of isian) {
      if (item.status === "H") ringkasan.hadir += 1;
      else if (item.status === "S") ringkasan.sakit += 1;
      else if (item.status === "I") ringkasan.izin += 1;
      else ringkasan.alpa += 1;
    }
    return c.json({
      ok: true,
      tanggal,
      tersimpan: isian.length,
      ringkasan,
      message: `Absensi non muqim ${tanggal} disimpan: ${ringkasan.hadir} hadir, ${ringkasan.sakit} sakit, ${ringkasan.izin} izin, ${ringkasan.alpa} alpa.`,
    });
  },
);

type RekapNonMuqimRow = {
  siswa_id: number;
  nis: string | null;
  nisn: string | null;
  nama: string;
  jenis_kelamin: string | null;
  kelas_nama: string | null;
  kelas_umum_nama: string | null;
  hadir: number;
  sakit: number;
  izin: number;
  alpa: number;
  total: number;
};

function bulanValid(bulan: string): boolean {
  if (!/^\d{4}-\d{2}$/.test(bulan)) return false;
  const angka = Number(bulan.slice(5, 7));
  return angka >= 1 && angka <= 12;
}

async function ambilRekapNonMuqim(db: D1Database, bulan: string) {
  const kelasUmumAda = await kelasUmumSiap(db);
  const result = await db
    .prepare(
      `SELECT s.id AS siswa_id, s.nis, s.nisn, s.nama, s.jenis_kelamin,
              k.nama AS kelas_nama,
              ${kelasUmumAda ? "kum.nama" : "NULL"} AS kelas_umum_nama,
              SUM(CASE WHEN a.status = 'H' THEN 1 ELSE 0 END) AS hadir,
              SUM(CASE WHEN a.status = 'S' THEN 1 ELSE 0 END) AS sakit,
              SUM(CASE WHEN a.status = 'I' THEN 1 ELSE 0 END) AS izin,
              SUM(CASE WHEN a.status = 'A' THEN 1 ELSE 0 END) AS alpa,
              COUNT(a.id) AS total
       FROM siswa s
       LEFT JOIN kelas k ON k.id = s.kelas_id
       ${kelasUmumAda ? "LEFT JOIN kelas_umum kum ON kum.id = s.kelas_umum_id" : ""}
       LEFT JOIN absensi_non_muqim a
         ON a.siswa_id = s.id AND substr(a.tanggal, 1, 7) = ?
       WHERE s.non_muqim = 1 AND s.aktif = 1
       GROUP BY s.id
       ORDER BY k.nama COLLATE NOCASE, s.nama COLLATE NOCASE
       LIMIT ?`,
    )
    .bind(bulan, MAKS_NON_MUQIM)
    .all<RekapNonMuqimRow>();
  return (result.results ?? []).map((row) => ({
    ...row,
    kelompok_nama: row.kelas_nama,
    persen_hadir:
      row.total > 0 ? Math.round((row.hadir / row.total) * 1000) / 10 : null,
  }));
}

async function balasRekapNonMuqim(
  c: Context<{ Bindings: Env; Variables: Variables }>,
) {
  const bulan = (c.req.query("bulan") ?? "").trim();
  if (!bulanValid(bulan)) {
    return c.json(
      { ok: false, message: "Bulan harus berformat YYYY-MM, contoh 2026-12." },
      400,
    );
  }
  const rekap = await ambilRekapNonMuqim(c.env.DB, bulan);
  return c.json({ ok: true, bulan, rekap, total: rekap.length });
}

app.get(
  "/api/non-muqim/rekap",
  requireAuth,
  requireMenuNonMuqim,
  requireNonMuqimSiap(),
  balasRekapNonMuqim,
);

app.get(
  "/api/non-muqim/rekap/export-data",
  requireAuth,
  requireMenuNonMuqim,
  requireNonMuqimSiap(),
  requireFitur("export_excel", "export Excel"),
  balasRekapNonMuqim,
);

app.get(
  "/api/non-muqim/rekap/cetak-data",
  requireAuth,
  requireMenuNonMuqim,
  requireNonMuqimSiap(),
  requireFitur("cetak", "cetak"),
  balasRekapNonMuqim,
);

// ===== Menu Rapor Program Unggulan (migrasi 0007) =====
// Menu Nilai placeholder lama digantikan menu Rapor yang sekalian memuat
// input nilai. Kunci saklar lama "nilai" dipertahankan di data saklar agar
// pengaturan lama tidak rusak, tetapi tidak lagi ditampilkan; saklar menu
// Rapor memakai kunci baru "rapor" (data lama tanpa kunci = aktif).
// Keputusan desain:
// - Pengaturan rapor disimpan PER PERIODE (tahun ajaran + semester): saklar
//   pakai bobot, bobot Harian:Ujian, rentang tanggal kehadiran, nama
//   pembina/kepala, tempat.
// - Saklar bobot HIDUP (bawaan): nilai akhir dihitung saat dibaca dari
//   bobot periode itu, jadi mengubah bobot langsung menghitung ulang semua
//   nilai akhir. Saklar MATI (nilai sudah matang/fix): nilai akhir diisi
//   langsung dan disimpan di kolom rapor_nilai.nilai_akhir. Kedua mode
//   menyimpan datanya sendiri-sendiri; mengganti mode tidak menghapus data
//   mode lain, dan menyimpan nilai hanya menyentuh kolom mode yang aktif.
// - Satu komponen kosong berarti nilai akhir belum lengkap (null), tidak
//   pernah dianggap 0. Baris yang dikosongkan seluruhnya (kedua mode dan
//   deskripsi) dihapus.
// - Kehadiran rapor diambil dari tabel absensi dalam rentang tanggal
//   pengaturan, sesi yang saklarnya aktif saja, dihitung unik per tanggal
//   (tiga sesi dalam sehari tidak dihitung tiga kali). Bila dalam sehari
//   statusnya berbeda, yang dicatat status terberat: Alpa > Sakit > Izin.

const requireMenuRapor = requireMenu("rapor", "Rapor");

const PESAN_SQL_0007 =
  "Menu Rapor belum siap. Jalankan dulu isi file migrations/0007_rapor.sql sekali di D1 Console, lalu muat ulang halaman ini. Menu lain tetap dapat digunakan.";

async function raporSiap(db: D1Database): Promise<boolean> {
  const result = await db
    .prepare(
      `SELECT COUNT(*) AS jumlah FROM sqlite_master
       WHERE type = 'table' AND name IN ('rapor_nilai', 'rapor_catatan', 'rapor_pengaturan')`,
    )
    .first<{ jumlah: number }>();
  return (result?.jumlah ?? 0) === 3;
}

function requireRaporSiap() {
  return async (c: Context<{ Bindings: Env; Variables: Variables }>, next: Next) => {
    if (!(await raporSiap(c.env.DB))) {
      return c.json({ ok: false, kode: "sql_0007_belum", message: PESAN_SQL_0007 }, 503);
    }
    await next();
  };
}

// Saklar bobot nilai (migrasi 0009): kolom pakai_bobot di rapor_pengaturan
// dan nilai_akhir (langsung) di rapor_nilai. Sebelum SQL 0009 dijalankan,
// menu Rapor tetap jalan persis seperti semula dalam mode bobot; hanya
// mematikan saklar yang ditolak dengan pesan jelas.
const PESAN_SQL_0009 =
  "Saklar bobot nilai belum siap. Jalankan dulu isi file migrations/0009_saklar_bobot.sql sekali di D1 Console, lalu muat ulang halaman ini. Selama SQL itu belum dijalankan, rapor tetap memakai bobot Harian : Ujian seperti semula.";

async function saklarBobotSiap(db: D1Database): Promise<boolean> {
  const [kolomPengaturan, kolomNilai] = await Promise.all([
    db
      .prepare(
        "SELECT name FROM pragma_table_info('rapor_pengaturan') WHERE name = 'pakai_bobot'",
      )
      .first<{ name: string }>(),
    db
      .prepare(
        "SELECT name FROM pragma_table_info('rapor_nilai') WHERE name = 'nilai_akhir'",
      )
      .first<{ name: string }>(),
  ]);
  return Boolean(kolomPengaturan && kolomNilai);
}

// Potongan SELECT nilai rapor yang aman sebelum SQL 0009: nilai akhir
// langsung dibaca sebagai NULL bila kolomnya belum ada.
function pilihNilaiRapor(saklarSiap: boolean): string {
  return `siswa_id, mapel_id, kelompok_id, nilai_harian, nilai_ujian,
          ${saklarSiap ? "nilai_akhir" : "NULL"} AS nilai_akhir_langsung, deskripsi`;
}

type SemesterRapor = "ganjil" | "genap";

type PeriodeRapor = { tahun_ajaran: string; semester: SemesterRapor };

function periodeDariNilai(
  tahunValue: unknown,
  semesterValue: unknown,
): PeriodeRapor | null {
  const tahun = typeof tahunValue === "string" ? tahunValue.trim() : "";
  const semester =
    typeof semesterValue === "string" ? semesterValue.trim().toLowerCase() : "";
  if (!/^\d{4}\/\d{4}$/.test(tahun)) return null;
  const [awal, akhir] = tahun.split("/").map(Number);
  if (akhir !== awal + 1) return null;
  if (semester !== "ganjil" && semester !== "genap") return null;
  return { tahun_ajaran: tahun, semester };
}

const PESAN_PERIODE =
  "Periode tidak valid. Tahun ajaran berformat 2026/2027 dan semester Ganjil atau Genap.";

type PengaturanRapor = {
  tahun_ajaran: string;
  semester: SemesterRapor;
  pakai_bobot: boolean;
  saklar_bobot_siap: boolean;
  bobot_harian: number;
  bobot_ujian: number;
  tanggal_mulai: string | null;
  tanggal_akhir: string | null;
  nama_pembina: string | null;
  nama_kepala: string | null;
  tempat: string | null;
  tersimpan: boolean;
};

async function ambilPengaturanRapor(
  db: D1Database,
  periode: PeriodeRapor,
): Promise<PengaturanRapor> {
  const saklarSiap = await saklarBobotSiap(db);
  const row = await db
    .prepare(
      `SELECT tahun_ajaran, semester,
              ${saklarSiap ? "pakai_bobot" : "1"} AS pakai_bobot,
              bobot_harian, bobot_ujian, tanggal_mulai,
              tanggal_akhir, nama_pembina, nama_kepala, tempat
       FROM rapor_pengaturan WHERE tahun_ajaran = ? AND semester = ?`,
    )
    .bind(periode.tahun_ajaran, periode.semester)
    .first<
      Omit<PengaturanRapor, "tersimpan" | "pakai_bobot" | "saklar_bobot_siap"> & {
        pakai_bobot: number;
      }
    >();
  if (!row) {
    return {
      ...periode,
      pakai_bobot: true,
      saklar_bobot_siap: saklarSiap,
      bobot_harian: 60,
      bobot_ujian: 40,
      tanggal_mulai: null,
      tanggal_akhir: null,
      nama_pembina: null,
      nama_kepala: null,
      tempat: null,
      tersimpan: false,
    };
  }
  return {
    ...row,
    pakai_bobot: row.pakai_bobot !== 0,
    saklar_bobot_siap: saklarSiap,
    tersimpan: true,
  };
}

function bulatkanSatuDesimal(nilai: number): number {
  return Math.round(nilai * 10) / 10;
}

function nilaiAkhirRapor(
  nilai: {
    nilai_harian: number | null;
    nilai_ujian: number | null;
    nilai_akhir_langsung: number | null;
  },
  pengaturan: PengaturanRapor,
): number | null {
  if (!pengaturan.pakai_bobot) return nilai.nilai_akhir_langsung;
  if (nilai.nilai_harian === null || nilai.nilai_ujian === null) return null;
  return bulatkanSatuDesimal(
    (nilai.nilai_harian * pengaturan.bobot_harian +
      nilai.nilai_ujian * pengaturan.bobot_ujian) /
      100,
  );
}

function predikatRapor(akhir: number | null): string | null {
  if (akhir === null) return null;
  if (akhir >= 90) return "A";
  if (akhir >= 80) return "B";
  if (akhir >= 70) return "C";
  return "D";
}

function deskripsiBawaanRapor(predikat: string | null, mapelNama: string): string {
  switch (predikat) {
    case "A":
      return `Sangat baik dalam mengikuti pembelajaran ${mapelNama}. Pertahankan dan terus tingkatkan.`;
    case "B":
      return `Baik dalam mengikuti pembelajaran ${mapelNama}. Tingkatkan lagi ketekunan belajarnya.`;
    case "C":
      return `Cukup dalam mengikuti pembelajaran ${mapelNama}. Perlu lebih tekun dan rajin berlatih.`;
    case "D":
      return `Perlu bimbingan lebih dalam pembelajaran ${mapelNama}. Terus berlatih dan jangan mudah menyerah.`;
    default:
      return "";
  }
}

type SiswaRaporRow = {
  id: number;
  nis: string | null;
  nisn: string | null;
  nama: string;
  jenis_kelamin: string | null;
  kelas_id: number | null;
  kelompok_nama: string | null;
  kelas_umum_id: number | null;
  kelas_umum_nama: string | null;
  wali_kelas_umum: string | null;
  aktif: number;
  non_muqim: number;
};

// Daftar siswa aktif satu kelompok: anggota utama + siswa cabang masuk ke
// kelompok itu pada hari apa pun (berlabel cabang beserta harinya).
async function rosterKelompokRapor(
  db: D1Database,
  kelompokId: number,
): Promise<Array<SiswaRaporRow & { cabang: boolean; hari_cabang: number[] }>> {
  const kelasUmumAda = await kelasUmumSiap(db);
  const cabangAda = await cabangSiap(db);
  const pilihMuqim = await pilihNonMuqim(db);
  const pilihUmum = kelasUmumAda
    ? "s.kelas_umum_id, ku.nama AS kelas_umum_nama, ku.wali_kelas AS wali_kelas_umum,"
    : "NULL AS kelas_umum_id, NULL AS kelas_umum_nama, NULL AS wali_kelas_umum,";
  const joinUmum = kelasUmumAda
    ? "LEFT JOIN kelas_umum ku ON ku.id = s.kelas_umum_id"
    : "";
  const syaratCabang = cabangAda
    ? `OR EXISTS (SELECT 1 FROM siswa_kelas_hari h
                 WHERE h.siswa_id = s.id AND h.kelas_id = ?)`
    : "";
  const bind: unknown[] = [kelompokId];
  if (cabangAda) bind.push(kelompokId);
  const result = await db
    .prepare(
      `SELECT s.id, s.nis, s.nisn, s.nama, s.jenis_kelamin, s.kelas_id,
              k.nama AS kelompok_nama, ${pilihUmum} ${pilihMuqim} s.aktif
       FROM siswa s
       LEFT JOIN kelas k ON k.id = s.kelas_id
       ${joinUmum}
       WHERE s.aktif = 1 AND (s.kelas_id = ? ${syaratCabang})
       ORDER BY s.nama COLLATE NOCASE`,
    )
    .bind(...bind)
    .all<SiswaRaporRow>();
  const rows = result.results ?? [];
  const hariCabang = new Map<number, number[]>();
  if (cabangAda && rows.length > 0) {
    const cabang = await db
      .prepare(
        `SELECT siswa_id, hari FROM siswa_kelas_hari
         WHERE kelas_id = ? ORDER BY hari`,
      )
      .bind(kelompokId)
      .all<{ siswa_id: number; hari: number }>();
    for (const row of cabang.results ?? []) {
      const daftar = hariCabang.get(row.siswa_id) ?? [];
      daftar.push(row.hari);
      hariCabang.set(row.siswa_id, daftar);
    }
  }
  return rows.map((row) => ({
    ...row,
    cabang: row.kelas_id !== kelompokId,
    hari_cabang: hariCabang.get(row.id) ?? [],
  }));
}

async function rosterKelasUmumRapor(
  db: D1Database,
  kelasUmumId: number,
): Promise<SiswaRaporRow[]> {
  const pilihMuqim = await pilihNonMuqim(db);
  const result = await db
    .prepare(
      `SELECT s.id, s.nis, s.nisn, s.nama, s.jenis_kelamin, s.kelas_id,
              k.nama AS kelompok_nama, s.kelas_umum_id,
              ku.nama AS kelas_umum_nama, ku.wali_kelas AS wali_kelas_umum,
              ${pilihMuqim} s.aktif
       FROM siswa s
       LEFT JOIN kelas k ON k.id = s.kelas_id
       LEFT JOIN kelas_umum ku ON ku.id = s.kelas_umum_id
       WHERE s.aktif = 1 AND s.kelas_umum_id = ?
       ORDER BY s.nama COLLATE NOCASE`,
    )
    .bind(kelasUmumId)
    .all<SiswaRaporRow>();
  return result.results ?? [];
}

function siswaRaporPublik(row: SiswaRaporRow) {
  return {
    id: row.id,
    nis: row.nis,
    nisn: row.nisn,
    nama: row.nama,
    jenis_kelamin: row.jenis_kelamin,
    kelompok_id: row.kelas_id,
    kelompok_nama: row.kelompok_nama,
    kelas_umum_id: row.kelas_umum_id,
    kelas_umum_nama: row.kelas_umum_nama,
    wali_kelas_umum: row.wali_kelas_umum,
    aktif: row.aktif === 1,
    non_muqim: row.non_muqim === 1,
  };
}

app.get(
  "/api/rapor/pilihan",
  requireAuth,
  requireMenuRapor,
  requireRaporSiap(),
  async (c) => {
    const kelasUmumAda = await kelasUmumSiap(c.env.DB);
    const [kelompok, mapel, kelasUmum] = await Promise.all([
      c.env.DB.prepare(
        "SELECT id, nama FROM kelas WHERE aktif = 1 ORDER BY nama COLLATE NOCASE",
      ).all<{ id: number; nama: string }>(),
      c.env.DB.prepare(
        "SELECT id, nama, aktif FROM mapel ORDER BY aktif DESC, nama COLLATE NOCASE",
      ).all<{ id: number; nama: string; aktif: number }>(),
      kelasUmumAda
        ? c.env.DB.prepare(
            "SELECT id, nama FROM kelas_umum WHERE aktif = 1 ORDER BY nama COLLATE NOCASE",
          ).all<{ id: number; nama: string }>()
        : Promise.resolve({ results: [] as Array<{ id: number; nama: string }> }),
    ]);
    return c.json({
      ok: true,
      kelompok: kelompok.results ?? [],
      mapel: (mapel.results ?? []).map((row) => ({
        id: row.id,
        nama: row.nama,
        aktif: row.aktif === 1,
      })),
      kelas_umum: kelasUmum.results ?? [],
      kelas_umum_siap: kelasUmumAda,
    });
  },
);

app.get(
  "/api/rapor/pengaturan",
  requireAuth,
  requireMenuRapor,
  requireRaporSiap(),
  async (c) => {
    const periode = periodeDariNilai(
      c.req.query("tahun_ajaran"),
      c.req.query("semester"),
    );
    if (!periode) return c.json({ ok: false, message: PESAN_PERIODE }, 400);
    const pengaturan = await ambilPengaturanRapor(c.env.DB, periode);
    return c.json({ ok: true, pengaturan });
  },
);

app.put(
  "/api/rapor/pengaturan",
  requireAuth,
  requireRole(...PERAN_TULIS),
  requireMenuRapor,
  requireRaporSiap(),
  async (c) => {
    const body = await readJson(c);
    if (!body) return c.json({ ok: false, message: "Data tidak valid." }, 400);
    const periode = periodeDariNilai(body.tahun_ajaran, body.semester);
    if (!periode) return c.json({ ok: false, message: PESAN_PERIODE }, 400);
    // Saklar bobot: tidak dikirim berarti tetap hidup seperti semula.
    let pakaiBobot = true;
    if (body.pakai_bobot !== undefined) {
      if (
        body.pakai_bobot === true ||
        body.pakai_bobot === 1 ||
        body.pakai_bobot === "1"
      ) {
        pakaiBobot = true;
      } else if (
        body.pakai_bobot === false ||
        body.pakai_bobot === 0 ||
        body.pakai_bobot === "0"
      ) {
        pakaiBobot = false;
      } else {
        return c.json(
          { ok: false, message: "Saklar Pakai bobot nilai tidak valid." },
          400,
        );
      }
    }
    const saklarSiap = await saklarBobotSiap(c.env.DB);
    if (!pakaiBobot && !saklarSiap) {
      // Tolak seluruh simpan agar tidak ada pengaturan yang tersimpan
      // separuh; pengaturan lain tetap bisa disimpan dengan saklar hidup.
      return c.json(
        { ok: false, kode: "sql_0009_belum", message: PESAN_SQL_0009 },
        503,
      );
    }
    const pengaturanLama = await ambilPengaturanRapor(c.env.DB, periode);
    let bobotHarian = Number(body.bobot_harian);
    let bobotUjian = Number(body.bobot_ujian);
    const bobotValid =
      Number.isInteger(bobotHarian) &&
      Number.isInteger(bobotUjian) &&
      bobotHarian >= 0 &&
      bobotHarian <= 100 &&
      bobotUjian >= 0 &&
      bobotUjian <= 100 &&
      bobotHarian + bobotUjian === 100;
    if (!bobotValid) {
      if (pakaiBobot) {
        return c.json(
          {
            ok: false,
            message:
              "Bobot Harian dan Ujian harus bilangan 0–100 dan jumlahnya tepat 100, contoh 60 dan 40.",
          },
          400,
        );
      }
      // Saklar mati: bobot tidak dipakai, pertahankan bobot lama apa adanya
      // agar menghidupkan saklar lagi memakai bobot yang sama.
      bobotHarian = pengaturanLama.bobot_harian;
      bobotUjian = pengaturanLama.bobot_ujian;
    }
    const tanggalMulai = teksOpsional(body.tanggal_mulai, 10);
    const tanggalAkhir = teksOpsional(body.tanggal_akhir, 10);
    if (!tanggalValid(tanggalMulai) || !tanggalValid(tanggalAkhir)) {
      return c.json(
        { ok: false, message: "Tanggal kehadiran harus berformat YYYY-MM-DD." },
        400,
      );
    }
    if (tanggalMulai && tanggalAkhir && tanggalAkhir < tanggalMulai) {
      return c.json(
        {
          ok: false,
          message: "Tanggal akhir kehadiran tidak boleh sebelum tanggal mulai.",
        },
        400,
      );
    }
    if (Boolean(tanggalMulai) !== Boolean(tanggalAkhir)) {
      return c.json(
        {
          ok: false,
          message:
            "Rentang tanggal kehadiran diisi keduanya (mulai dan akhir) atau dikosongkan keduanya.",
        },
        400,
      );
    }
    // nama_pembina lama tidak lagi dipakai (tanda tangan rapor memakai wali
    // kelas kelas umum siswa); kolomnya dibiarkan utuh agar data lama aman.
    // Sebelum SQL 0009 kolom pakai_bobot belum ada; saklar pasti hidup di
    // titik ini (mematikan sudah ditolak di atas), jadi simpan seperti lama.
    if (saklarSiap) {
      await c.env.DB.prepare(
        `INSERT INTO rapor_pengaturan
           (tahun_ajaran, semester, pakai_bobot, bobot_harian, bobot_ujian,
            tanggal_mulai, tanggal_akhir, nama_kepala, tempat)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (tahun_ajaran, semester) DO UPDATE SET
           pakai_bobot = excluded.pakai_bobot,
           bobot_harian = excluded.bobot_harian,
           bobot_ujian = excluded.bobot_ujian,
           tanggal_mulai = excluded.tanggal_mulai,
           tanggal_akhir = excluded.tanggal_akhir,
           nama_kepala = excluded.nama_kepala,
           tempat = excluded.tempat,
           updated_at = datetime('now')`,
      )
        .bind(
          periode.tahun_ajaran,
          periode.semester,
          pakaiBobot ? 1 : 0,
          bobotHarian,
          bobotUjian,
          tanggalMulai,
          tanggalAkhir,
          teksOpsional(body.nama_kepala, 160),
          teksOpsional(body.tempat, 80),
        )
        .run();
    } else {
      await c.env.DB.prepare(
        `INSERT INTO rapor_pengaturan
           (tahun_ajaran, semester, bobot_harian, bobot_ujian, tanggal_mulai,
            tanggal_akhir, nama_kepala, tempat)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (tahun_ajaran, semester) DO UPDATE SET
           bobot_harian = excluded.bobot_harian,
           bobot_ujian = excluded.bobot_ujian,
           tanggal_mulai = excluded.tanggal_mulai,
           tanggal_akhir = excluded.tanggal_akhir,
           nama_kepala = excluded.nama_kepala,
           tempat = excluded.tempat,
           updated_at = datetime('now')`,
      )
        .bind(
          periode.tahun_ajaran,
          periode.semester,
          bobotHarian,
          bobotUjian,
          tanggalMulai,
          tanggalAkhir,
          teksOpsional(body.nama_kepala, 160),
          teksOpsional(body.tempat, 80),
        )
        .run();
    }
    const pengaturan = await ambilPengaturanRapor(c.env.DB, periode);
    return c.json({
      ok: true,
      pengaturan,
      message: `Pengaturan rapor ${periode.tahun_ajaran} semester ${periode.semester} tersimpan.`,
    });
  },
);

type NilaiRaporRow = {
  siswa_id: number;
  mapel_id: number;
  kelompok_id: number | null;
  nilai_harian: number | null;
  nilai_ujian: number | null;
  nilai_akhir_langsung: number | null;
  deskripsi: string | null;
};

// Daftar nilai satu mapel. Menu Rapor lama memilih per kelompok
// (anggota utama + cabang), tab Input Nilai Rapor Sementara memilih per
// kelas umum (siswa aktif kelas umum itu urut abjad, kelompok siswa jadi
// keterangan). Datanya satu sumber (rapor_nilai periode yang sama), jadi
// input di mana pun tampil di kedua menu.
async function balasNilaiRapor(
  c: Context<{ Bindings: Env; Variables: Variables }>,
  sementara = false,
) {
    const periode = periodeDariNilai(
      c.req.query("tahun_ajaran"),
      c.req.query("semester"),
    );
    if (!periode) return c.json({ ok: false, message: PESAN_PERIODE }, 400);
    const kelompokId = Number(c.req.query("kelompok_id"));
    const kelasUmumId = Number(c.req.query("kelas_umum_id"));
    const mapelId = Number(c.req.query("mapel_id"));
    if (sementara) {
      if (!Number.isInteger(kelasUmumId) || kelasUmumId <= 0) {
        return c.json({ ok: false, message: "Pilih kelas umum dulu." }, 400);
      }
      if (!(await kelasUmumSiap(c.env.DB))) {
        return c.json({ ok: false, kode: "sql_0005_belum", message: PESAN_SQL_0005 }, 503);
      }
    } else if (!Number.isInteger(kelompokId) || kelompokId <= 0) {
      return c.json({ ok: false, message: "Pilih kelompok dulu." }, 400);
    }
    if (!Number.isInteger(mapelId) || mapelId <= 0) {
      return c.json({ ok: false, message: "Pilih mapel dulu." }, 400);
    }
    const [kelompok, kelasUmum, mapel] = await Promise.all([
      sementara
        ? Promise.resolve(null)
        : c.env.DB.prepare("SELECT id, nama FROM kelas WHERE id = ?")
            .bind(kelompokId)
            .first<{ id: number; nama: string }>(),
      sementara
        ? c.env.DB.prepare("SELECT id, nama FROM kelas_umum WHERE id = ?")
            .bind(kelasUmumId)
            .first<{ id: number; nama: string }>()
        : Promise.resolve(null),
      c.env.DB.prepare("SELECT id, nama, aktif FROM mapel WHERE id = ?")
        .bind(mapelId)
        .first<{ id: number; nama: string; aktif: number }>(),
    ]);
    if (!sementara && !kelompok) return c.json({ ok: false, message: "Kelompok tidak ditemukan." }, 404);
    if (sementara && !kelasUmum) return c.json({ ok: false, message: "Kelas umum tidak ditemukan." }, 404);
    if (!mapel) return c.json({ ok: false, message: "Mapel tidak ditemukan." }, 404);
    if (sementara) {
      // Mapel boleh diinput selama hidup di minimal satu set saklar
      // (Umum atau Khusus Non Muqim); hanya yang mati di kedua set
      // yang ditolak.
      const pengaturanSementara = await ambilPengaturanRaporSementara(c.env.DB);
      const matiDiKeduaSet =
        pengaturanSementara.mapel_nonaktif_ids.includes(mapelId) &&
        pengaturanSementara.mapel_non_muqim_nonaktif_ids.includes(mapelId);
      if (mapel.aktif !== 1 || matiDiKeduaSet) {
        return c.json(
          {
            ok: false,
            message: `Mapel ${mapel.nama} sedang dimatikan saklarnya di Rapor Sementara pada set Umum maupun set Khusus Non Muqim, jadi tidak bisa diinput di sini. Hidupkan dulu saklarnya minimal pada satu set di tab Cetak Rapor.`,
          },
          400,
        );
      }
    }
    const saklarSiap = await saklarBobotSiap(c.env.DB);
    const [pengaturan, roster, nilai] = await Promise.all([
      ambilPengaturanRapor(c.env.DB, periode),
      sementara
        ? rosterKelasUmumRapor(c.env.DB, kelasUmumId).then((rows) =>
            rows.map((row) => ({ ...row, cabang: false, hari_cabang: [] as number[] })),
          )
        : rosterKelompokRapor(c.env.DB, kelompokId),
      c.env.DB.prepare(
        `SELECT ${pilihNilaiRapor(saklarSiap)}
         FROM rapor_nilai
         WHERE mapel_id = ? AND tahun_ajaran = ? AND semester = ?`,
      )
        .bind(mapelId, periode.tahun_ajaran, periode.semester)
        .all<NilaiRaporRow>(),
    ]);
    const nilaiPerSiswa = new Map(
      (nilai.results ?? []).map((row) => [row.siswa_id, row]),
    );
    const baris = roster.map((siswa) => {
      const tersimpan = nilaiPerSiswa.get(siswa.id);
      const komponen = {
        nilai_harian: tersimpan?.nilai_harian ?? null,
        nilai_ujian: tersimpan?.nilai_ujian ?? null,
        nilai_akhir_langsung: tersimpan?.nilai_akhir_langsung ?? null,
      };
      const akhir = nilaiAkhirRapor(komponen, pengaturan);
      return {
        ...siswaRaporPublik(siswa),
        cabang: siswa.cabang,
        hari_cabang: siswa.hari_cabang,
        nama_hari_cabang: siswa.hari_cabang.map((hari) => NAMA_HARI[hari - 1]),
        ...komponen,
        nilai_akhir: akhir,
        predikat: predikatRapor(akhir),
        deskripsi: tersimpan?.deskripsi ?? null,
        kelompok_input_id: tersimpan?.kelompok_id ?? null,
      };
    });
    return c.json({
      ok: true,
      periode,
      ...(sementara ? { kelas_umum: kelasUmum } : { kelompok }),
      mapel: { id: mapel.id, nama: mapel.nama },
      pengaturan,
      ...(sementara
        ? {
            kkm: kkmMapelSementara(
              await ambilPengaturanRaporSementara(c.env.DB),
              mapelId,
            ),
          }
        : {}),
      baris,
      total: baris.length,
    });
}

app.get(
  "/api/rapor/nilai",
  requireAuth,
  requireMenuRapor,
  requireRaporSiap(),
  (c) => balasNilaiRapor(c),
);

const MAKS_BARIS_RAPOR = 1000;

function nilaiKomponenDari(value: unknown): number | null | undefined {
  if (value === null || value === undefined || value === "") return null;
  const angka = Number(value);
  if (!Number.isFinite(angka) || angka < 0 || angka > 100) return undefined;
  return bulatkanSatuDesimal(angka);
}

// Simpan nilai satu mapel. Rapor lama per kelompok, Rapor Sementara
// (sementara=true) per kelas umum: deskripsi tidak ikut diisi di sana,
// jadi deskripsi lama dipertahankan apa adanya dan tidak pernah terhapus
// oleh simpan dari menu itu; kelompok_id baris lama dipertahankan, baris
// baru diisi kelompok utama siswa (null bila belum berkelompok).
async function simpanNilaiRapor(
  c: Context<{ Bindings: Env; Variables: Variables }>,
  sementara = false,
) {
    const body = await readJson(c);
    if (!body) return c.json({ ok: false, message: "Data tidak valid." }, 400);
    const periode = periodeDariNilai(body.tahun_ajaran, body.semester);
    if (!periode) return c.json({ ok: false, message: PESAN_PERIODE }, 400);
    const kelompokId = Number(body.kelompok_id);
    const kelasUmumId = Number(body.kelas_umum_id);
    const mapelId = Number(body.mapel_id);
    if (sementara) {
      if (!Number.isInteger(kelasUmumId) || kelasUmumId <= 0) {
        return c.json({ ok: false, message: "Pilih kelas umum dulu." }, 400);
      }
      if (!(await kelasUmumSiap(c.env.DB))) {
        return c.json({ ok: false, kode: "sql_0005_belum", message: PESAN_SQL_0005 }, 503);
      }
    } else if (!Number.isInteger(kelompokId) || kelompokId <= 0) {
      return c.json({ ok: false, message: "Pilih kelompok dulu." }, 400);
    }
    if (!Number.isInteger(mapelId) || mapelId <= 0) {
      return c.json({ ok: false, message: "Pilih mapel dulu." }, 400);
    }
    if (!Array.isArray(body.baris) || body.baris.length > MAKS_BARIS_RAPOR) {
      return c.json(
        { ok: false, message: `Baris nilai tidak valid atau lebih dari ${MAKS_BARIS_RAPOR}.` },
        400,
      );
    }
    const saklarSiap = await saklarBobotSiap(c.env.DB);
    const [kelompok, kelasUmum, mapel, roster, pengaturan, nilaiLama] = await Promise.all([
      sementara
        ? Promise.resolve(null)
        : c.env.DB.prepare("SELECT id, nama FROM kelas WHERE id = ?")
            .bind(kelompokId)
            .first<{ id: number; nama: string }>(),
      sementara
        ? c.env.DB.prepare("SELECT id, nama FROM kelas_umum WHERE id = ?")
            .bind(kelasUmumId)
            .first<{ id: number; nama: string }>()
        : Promise.resolve(null),
      c.env.DB.prepare("SELECT id, nama, aktif FROM mapel WHERE id = ?")
        .bind(mapelId)
        .first<{ id: number; nama: string; aktif: number }>(),
      sementara
        ? rosterKelasUmumRapor(c.env.DB, kelasUmumId).then((rows) =>
            rows.map((row) => ({ ...row, cabang: false, hari_cabang: [] as number[] })),
          )
        : rosterKelompokRapor(c.env.DB, kelompokId),
      ambilPengaturanRapor(c.env.DB, periode),
      c.env.DB.prepare(
        `SELECT ${pilihNilaiRapor(saklarSiap)}
         FROM rapor_nilai
         WHERE mapel_id = ? AND tahun_ajaran = ? AND semester = ?`,
      )
        .bind(mapelId, periode.tahun_ajaran, periode.semester)
        .all<NilaiRaporRow>(),
    ]);
    if (!sementara && !kelompok) return c.json({ ok: false, message: "Kelompok tidak ditemukan." }, 404);
    if (sementara && !kelasUmum) return c.json({ ok: false, message: "Kelas umum tidak ditemukan." }, 404);
    if (!mapel) return c.json({ ok: false, message: "Mapel tidak ditemukan." }, 404);
    if (sementara) {
      // Mapel boleh diinput selama hidup di minimal satu set saklar
      // (Umum atau Khusus Non Muqim); hanya yang mati di kedua set
      // yang ditolak.
      const pengaturanSementara = await ambilPengaturanRaporSementara(c.env.DB);
      const matiDiKeduaSet =
        pengaturanSementara.mapel_nonaktif_ids.includes(mapelId) &&
        pengaturanSementara.mapel_non_muqim_nonaktif_ids.includes(mapelId);
      if (mapel.aktif !== 1 || matiDiKeduaSet) {
        return c.json(
          {
            ok: false,
            message: `Mapel ${mapel.nama} sedang dimatikan saklarnya di Rapor Sementara pada set Umum maupun set Khusus Non Muqim, jadi tidak bisa diinput di sini. Hidupkan dulu saklarnya minimal pada satu set di tab Cetak Rapor.`,
          },
          400,
        );
      }
    }
    const anggota = new Map(roster.map((siswa) => [siswa.id, siswa]));
    const lamaPerSiswa = new Map(
      (nilaiLama.results ?? []).map((row) => [row.siswa_id, row]),
    );
    // Hanya kolom mode yang aktif yang dibaca dari kiriman dan diubah;
    // kolom mode lain dipertahankan persis seperti tersimpan, sehingga
    // mengganti saklar bolak-balik tidak menghilangkan nilai apa pun.
    // Kiriman kolom mode nonaktif diabaikan, bukan ditolak.
    type BarisNilai = {
      siswa_id: number;
      kelompok_id: number | null;
      nilai_harian: number | null;
      nilai_ujian: number | null;
      nilai_akhir_langsung: number | null;
      deskripsi: string | null;
    };
    const bersih: BarisNilai[] = [];
    const terlihat = new Set<number>();
    for (const item of body.baris as JsonBody[]) {
      const siswaId = Number(item?.siswa_id);
      const siswa = anggota.get(siswaId);
      if (!siswa) {
        return c.json(
          {
            ok: false,
            message: sementara
              ? "Ada siswa yang bukan siswa aktif kelas umum ini. Muat ulang daftar nilai lalu coba lagi."
              : "Ada siswa yang bukan anggota utama atau cabang kelompok ini. Muat ulang daftar nilai lalu coba lagi.",
          },
          400,
        );
      }
      if (terlihat.has(siswaId)) {
        return c.json(
          { ok: false, message: `Siswa ${siswa.nama} muncul dua kali dalam kiriman nilai.` },
          400,
        );
      }
      terlihat.add(siswaId);
      const lama = lamaPerSiswa.get(siswaId);
      let harian = lama?.nilai_harian ?? null;
      let ujian = lama?.nilai_ujian ?? null;
      let akhirLangsung = lama?.nilai_akhir_langsung ?? null;
      if (pengaturan.pakai_bobot) {
        const harianBaru = nilaiKomponenDari(item.nilai_harian);
        const ujianBaru = nilaiKomponenDari(item.nilai_ujian);
        if (harianBaru === undefined || ujianBaru === undefined) {
          return c.json(
            {
              ok: false,
              message: `Nilai ${siswa.nama} harus angka 0–100 atau dikosongkan.`,
            },
            400,
          );
        }
        harian = harianBaru;
        ujian = ujianBaru;
      } else {
        const akhirBaru = nilaiKomponenDari(item.nilai_akhir_langsung);
        if (akhirBaru === undefined) {
          return c.json(
            {
              ok: false,
              message: `Nilai akhir ${siswa.nama} harus angka 0–100 atau dikosongkan.`,
            },
            400,
          );
        }
        akhirLangsung = akhirBaru;
      }
      bersih.push({
        siswa_id: siswaId,
        // Rapor lama: kelompok yang dipilih. Rapor Sementara: kelompok
        // baris lama dipertahankan, baris baru mengikuti kelompok utama
        // siswa (null bila belum berkelompok) agar leger/cetak Rapor lama
        // tidak berubah gara-gara input per kelas umum.
        kelompok_id: sementara
          ? (lama?.kelompok_id ?? siswa.kelas_id ?? null)
          : kelompokId,
        nilai_harian: harian,
        nilai_ujian: ujian,
        nilai_akhir_langsung: akhirLangsung,
        deskripsi: sementara
          ? (lama?.deskripsi ?? null)
          : teksOpsional(item.deskripsi, 500),
      });
    }
    const pernyataan: D1PreparedStatement[] = [];
    let tersimpan = 0;
    let dihapus = 0;
    for (const baris of bersih) {
      if (
        baris.nilai_harian === null &&
        baris.nilai_ujian === null &&
        baris.nilai_akhir_langsung === null &&
        !baris.deskripsi
      ) {
        pernyataan.push(
          c.env.DB.prepare(
            `DELETE FROM rapor_nilai
             WHERE siswa_id = ? AND mapel_id = ? AND tahun_ajaran = ? AND semester = ?`,
          ).bind(baris.siswa_id, mapelId, periode.tahun_ajaran, periode.semester),
        );
        dihapus += 1;
      } else if (saklarSiap) {
        pernyataan.push(
          c.env.DB.prepare(
            `INSERT INTO rapor_nilai
               (siswa_id, mapel_id, kelompok_id, tahun_ajaran, semester,
                nilai_harian, nilai_ujian, nilai_akhir, deskripsi)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT (siswa_id, mapel_id, tahun_ajaran, semester) DO UPDATE SET
               kelompok_id = excluded.kelompok_id,
               nilai_harian = excluded.nilai_harian,
               nilai_ujian = excluded.nilai_ujian,
               nilai_akhir = excluded.nilai_akhir,
               deskripsi = excluded.deskripsi,
               updated_at = datetime('now')`,
          ).bind(
            baris.siswa_id,
            mapelId,
            baris.kelompok_id,
            periode.tahun_ajaran,
            periode.semester,
            baris.nilai_harian,
            baris.nilai_ujian,
            baris.nilai_akhir_langsung,
            baris.deskripsi,
          ),
        );
        tersimpan += 1;
      } else {
        // Sebelum SQL 0009 mode pasti bobot dan kolom nilai_akhir belum ada.
        pernyataan.push(
          c.env.DB.prepare(
            `INSERT INTO rapor_nilai
               (siswa_id, mapel_id, kelompok_id, tahun_ajaran, semester,
                nilai_harian, nilai_ujian, deskripsi)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT (siswa_id, mapel_id, tahun_ajaran, semester) DO UPDATE SET
               kelompok_id = excluded.kelompok_id,
               nilai_harian = excluded.nilai_harian,
               nilai_ujian = excluded.nilai_ujian,
               deskripsi = excluded.deskripsi,
               updated_at = datetime('now')`,
          ).bind(
            baris.siswa_id,
            mapelId,
            baris.kelompok_id,
            periode.tahun_ajaran,
            periode.semester,
            baris.nilai_harian,
            baris.nilai_ujian,
            baris.deskripsi,
          ),
        );
        tersimpan += 1;
      }
    }
    for (let i = 0; i < pernyataan.length; i += 100) {
      await c.env.DB.batch(pernyataan.slice(i, i + 100));
    }
    return c.json({
      ok: true,
      tersimpan,
      dihapus,
      message: sementara
        ? `Nilai ${mapel.nama} kelas umum ${kelasUmum?.nama} tersimpan untuk ${tersimpan} siswa${dihapus > 0 ? `, ${dihapus} baris kosong dibersihkan` : ""}.`
        : `Nilai ${mapel.nama} kelompok ${kelompok?.nama} tersimpan untuk ${tersimpan} siswa${dihapus > 0 ? `, ${dihapus} baris kosong dibersihkan` : ""}.`,
    });
}

app.put(
  "/api/rapor/nilai",
  requireAuth,
  requireMenuRapor,
  requireRaporSiap(),
  (c) => simpanNilaiRapor(c),
);

async function rosterSumberRapor(
  c: Context<{ Bindings: Env; Variables: Variables }>,
  sumber: string,
  id: number,
): Promise<
  | { nama: string; roster: SiswaRaporRow[] }
  | { error: string; status: 400 | 404 | 503 }
> {
  if (sumber === "kelompok") {
    const kelompok = await c.env.DB.prepare("SELECT id, nama FROM kelas WHERE id = ?")
      .bind(id)
      .first<{ id: number; nama: string }>();
    if (!kelompok) return { error: "Kelompok tidak ditemukan.", status: 404 };
    return { nama: kelompok.nama, roster: await rosterKelompokRapor(c.env.DB, id) };
  }
  if (sumber === "kelas_umum") {
    if (!(await kelasUmumSiap(c.env.DB))) {
      return { error: PESAN_SQL_0005, status: 503 };
    }
    const kelasUmum = await c.env.DB.prepare(
      "SELECT id, nama FROM kelas_umum WHERE id = ?",
    )
      .bind(id)
      .first<{ id: number; nama: string }>();
    if (!kelasUmum) return { error: "Kelas umum tidak ditemukan.", status: 404 };
    return { nama: kelasUmum.nama, roster: await rosterKelasUmumRapor(c.env.DB, id) };
  }
  return { error: "Sumber daftar harus kelompok atau kelas_umum.", status: 400 };
}

app.get(
  "/api/rapor/catatan",
  requireAuth,
  requireMenuRapor,
  requireRaporSiap(),
  async (c) => {
    const periode = periodeDariNilai(
      c.req.query("tahun_ajaran"),
      c.req.query("semester"),
    );
    if (!periode) return c.json({ ok: false, message: PESAN_PERIODE }, 400);
    const sumber = (c.req.query("sumber") ?? "").trim();
    const id = Number(c.req.query("id"));
    if (!Number.isInteger(id) || id <= 0) {
      return c.json({ ok: false, message: "Pilih kelompok atau kelas umum dulu." }, 400);
    }
    const hasil = await rosterSumberRapor(c, sumber, id);
    if ("error" in hasil) {
      return c.json({ ok: false, message: hasil.error }, hasil.status);
    }
    const catatan = await c.env.DB.prepare(
      `SELECT siswa_id, catatan FROM rapor_catatan
       WHERE tahun_ajaran = ? AND semester = ?`,
    )
      .bind(periode.tahun_ajaran, periode.semester)
      .all<{ siswa_id: number; catatan: string }>();
    const catatanPerSiswa = new Map(
      (catatan.results ?? []).map((row) => [row.siswa_id, row.catatan]),
    );
    const baris = hasil.roster.map((siswa) => ({
      ...siswaRaporPublik(siswa),
      catatan: catatanPerSiswa.get(siswa.id) ?? "",
    }));
    return c.json({
      ok: true,
      periode,
      sumber,
      id,
      nama: hasil.nama,
      baris,
      total: baris.length,
    });
  },
);

app.put(
  "/api/rapor/catatan",
  requireAuth,
  requireMenuRapor,
  requireRaporSiap(),
  async (c) => {
    const body = await readJson(c);
    if (!body) return c.json({ ok: false, message: "Data tidak valid." }, 400);
    const periode = periodeDariNilai(body.tahun_ajaran, body.semester);
    if (!periode) return c.json({ ok: false, message: PESAN_PERIODE }, 400);
    if (!Array.isArray(body.baris) || body.baris.length > MAKS_BARIS_RAPOR) {
      return c.json(
        { ok: false, message: `Baris catatan tidak valid atau lebih dari ${MAKS_BARIS_RAPOR}.` },
        400,
      );
    }
    const ids = (body.baris as JsonBody[]).map((item) => Number(item?.siswa_id));
    if (ids.some((id) => !Number.isInteger(id) || id <= 0)) {
      return c.json({ ok: false, message: "Ada siswa yang tidak valid dalam kiriman catatan." }, 400);
    }
    if (new Set(ids).size !== ids.length) {
      return c.json({ ok: false, message: "Ada siswa yang muncul dua kali dalam kiriman catatan." }, 400);
    }
    const adaSiswa = new Set<number>();
    for (let i = 0; i < ids.length; i += 100) {
      const potongan = ids.slice(i, i + 100);
      if (potongan.length === 0) continue;
      const result = await c.env.DB.prepare(
        `SELECT id FROM siswa WHERE id IN (${potongan.map(() => "?").join(",")})`,
      )
        .bind(...potongan)
        .all<{ id: number }>();
      for (const row of result.results ?? []) adaSiswa.add(row.id);
    }
    const hilang = ids.find((id) => !adaSiswa.has(id));
    if (hilang !== undefined) {
      return c.json(
        { ok: false, message: "Ada siswa yang tidak ditemukan. Muat ulang daftar catatan lalu coba lagi." },
        400,
      );
    }
    const pernyataan: D1PreparedStatement[] = [];
    let tersimpan = 0;
    let dihapus = 0;
    for (const item of body.baris as JsonBody[]) {
      const siswaId = Number(item.siswa_id);
      const catatan = teksOpsional(item.catatan, 1000);
      if (!catatan) {
        pernyataan.push(
          c.env.DB.prepare(
            `DELETE FROM rapor_catatan
             WHERE siswa_id = ? AND tahun_ajaran = ? AND semester = ?`,
          ).bind(siswaId, periode.tahun_ajaran, periode.semester),
        );
        dihapus += 1;
      } else {
        pernyataan.push(
          c.env.DB.prepare(
            `INSERT INTO rapor_catatan (siswa_id, tahun_ajaran, semester, catatan)
             VALUES (?, ?, ?, ?)
             ON CONFLICT (siswa_id, tahun_ajaran, semester) DO UPDATE SET
               catatan = excluded.catatan, updated_at = datetime('now')`,
          ).bind(siswaId, periode.tahun_ajaran, periode.semester, catatan),
        );
        tersimpan += 1;
      }
    }
    for (let i = 0; i < pernyataan.length; i += 100) {
      await c.env.DB.batch(pernyataan.slice(i, i + 100));
    }
    return c.json({
      ok: true,
      tersimpan,
      dihapus,
      message: `Catatan pembina tersimpan untuk ${tersimpan} siswa${dihapus > 0 ? `, ${dihapus} catatan kosong dibersihkan` : ""}.`,
    });
  },
);

type MapelLeger = { id: number; nama: string; aktif: boolean };

async function ambilLegerRapor(
  c: Context<{ Bindings: Env; Variables: Variables }>,
  periode: PeriodeRapor,
  sumber: string,
  id: number,
) {
  const hasil = await rosterSumberRapor(c, sumber, id);
  if ("error" in hasil) return hasil;
  const saklarSiap = await saklarBobotSiap(c.env.DB);
  const [pengaturan, mapelResult, nilaiResult] = await Promise.all([
    ambilPengaturanRapor(c.env.DB, periode),
    c.env.DB.prepare(
      "SELECT id, nama, aktif FROM mapel ORDER BY aktif DESC, nama COLLATE NOCASE",
    ).all<{ id: number; nama: string; aktif: number }>(),
    c.env.DB.prepare(
      `SELECT ${pilihNilaiRapor(saklarSiap)}
       FROM rapor_nilai WHERE tahun_ajaran = ? AND semester = ?`,
    )
      .bind(periode.tahun_ajaran, periode.semester)
      .all<NilaiRaporRow>(),
  ]);
  const nilaiPerSiswaMapel = new Map<string, NilaiRaporRow>();
  const mapelBerisi = new Set<number>();
  for (const row of nilaiResult.results ?? []) {
    nilaiPerSiswaMapel.set(`${row.siswa_id}:${row.mapel_id}`, row);
    mapelBerisi.add(row.mapel_id);
  }
  // Kolom leger: semua mapel aktif, ditambah mapel nonaktif yang masih
  // punya nilai pada periode ini agar nilainya tidak hilang dari leger.
  const mapel: MapelLeger[] = (mapelResult.results ?? [])
    .filter((row) => row.aktif === 1 || mapelBerisi.has(row.id))
    .map((row) => ({ id: row.id, nama: row.nama, aktif: row.aktif === 1 }));
  const mapelAktif = mapel.filter((item) => item.aktif);
  let siswaBelumLengkap = 0;
  let selKosong = 0;
  const baris = hasil.roster.map((siswa) => {
    const nilai: Record<string, number | null> = {};
    const akhirLengkap: number[] = [];
    let belum = 0;
    for (const item of mapel) {
      const tersimpan = nilaiPerSiswaMapel.get(`${siswa.id}:${item.id}`);
      const akhir = tersimpan
        ? nilaiAkhirRapor(tersimpan, pengaturan)
        : null;
      nilai[String(item.id)] = akhir;
      if (akhir !== null) akhirLengkap.push(akhir);
      if (item.aktif && akhir === null) belum += 1;
    }
    if (belum > 0) siswaBelumLengkap += 1;
    selKosong += belum;
    return {
      ...siswaRaporPublik(siswa),
      nilai,
      rata_rata:
        akhirLengkap.length > 0
          ? bulatkanSatuDesimal(
              akhirLengkap.reduce((total, angka) => total + angka, 0) /
                akhirLengkap.length,
            )
          : null,
      mapel_terisi: akhirLengkap.length,
      mapel_belum: belum,
    };
  });
  return {
    nama: hasil.nama,
    pengaturan,
    mapel,
    baris,
    kelengkapan: {
      total_siswa: baris.length,
      total_mapel_aktif: mapelAktif.length,
      siswa_belum_lengkap: siswaBelumLengkap,
      sel_kosong: selKosong,
      lengkap: selKosong === 0,
    },
  };
}

async function balasLegerRapor(
  c: Context<{ Bindings: Env; Variables: Variables }>,
) {
  const periode = periodeDariNilai(
    c.req.query("tahun_ajaran"),
    c.req.query("semester"),
  );
  if (!periode) return c.json({ ok: false, message: PESAN_PERIODE }, 400);
  const sumber = (c.req.query("sumber") ?? "").trim();
  const id = Number(c.req.query("id"));
  if (!Number.isInteger(id) || id <= 0) {
    return c.json({ ok: false, message: "Pilih kelompok atau kelas umum dulu." }, 400);
  }
  const leger = await ambilLegerRapor(c, periode, sumber, id);
  if ("error" in leger) {
    return c.json({ ok: false, message: leger.error }, leger.status);
  }
  return c.json({ ok: true, periode, sumber, id, ...leger, total: leger.baris.length });
}

app.get("/api/rapor/leger", requireAuth, requireMenuRapor, requireRaporSiap(), balasLegerRapor);
app.get(
  "/api/rapor/leger/export-data",
  requireAuth,
  requireMenuRapor,
  requireRaporSiap(),
  requireFitur("export_excel", "export Excel"),
  balasLegerRapor,
);
app.get(
  "/api/rapor/leger/cetak-data",
  requireAuth,
  requireMenuRapor,
  requireRaporSiap(),
  requireFitur("cetak", "cetak"),
  balasLegerRapor,
);

async function kehadiranRapor(
  db: D1Database,
  pengaturan: PengaturanRapor,
  siswaIds: number[],
): Promise<Map<number, { sakit: number; izin: number; alpa: number }>> {
  const hasil = new Map<number, { sakit: number; izin: number; alpa: number }>();
  if (
    !pengaturan.tanggal_mulai ||
    !pengaturan.tanggal_akhir ||
    siswaIds.length === 0 ||
    !(await absensiSiap(db))
  ) {
    return hasil;
  }
  const pengaturanUmum = await readPengaturan(db);
  const saklarSesi = parseSaklarSesi(pengaturanUmum.saklar_sesi_absensi);
  const sesiAktif = SESI_KEYS.filter((sesi) => saklarSesi[sesi]);
  if (sesiAktif.length === 0) return hasil;
  for (let i = 0; i < siswaIds.length; i += 100) {
    const potongan = siswaIds.slice(i, i + 100);
    const result = await db
      .prepare(
        `SELECT siswa_id,
                SUM(CASE WHEN status_hari = 'S' THEN 1 ELSE 0 END) AS sakit,
                SUM(CASE WHEN status_hari = 'I' THEN 1 ELSE 0 END) AS izin,
                SUM(CASE WHEN status_hari = 'A' THEN 1 ELSE 0 END) AS alpa
         FROM (
           SELECT siswa_id, tanggal,
                  CASE MAX(CASE status
                             WHEN 'A' THEN 3 WHEN 'S' THEN 2
                             WHEN 'I' THEN 1 ELSE 0 END)
                    WHEN 3 THEN 'A' WHEN 2 THEN 'S' WHEN 1 THEN 'I'
                    ELSE 'H' END AS status_hari
           FROM absensi
           WHERE tanggal BETWEEN ? AND ?
             AND sesi IN (${sesiAktif.map(() => "?").join(",")})
             AND siswa_id IN (${potongan.map(() => "?").join(",")})
           GROUP BY siswa_id, tanggal
         )
         GROUP BY siswa_id`,
      )
      .bind(pengaturan.tanggal_mulai, pengaturan.tanggal_akhir, ...sesiAktif, ...potongan)
      .all<{ siswa_id: number; sakit: number; izin: number; alpa: number }>();
    for (const row of result.results ?? []) {
      hasil.set(row.siswa_id, {
        sakit: row.sakit,
        izin: row.izin,
        alpa: row.alpa,
      });
    }
  }
  return hasil;
}

app.get(
  "/api/rapor/cetak",
  requireAuth,
  requireMenuRapor,
  requireRaporSiap(),
  requireFitur("cetak", "cetak"),
  async (c) => {
    const periode = periodeDariNilai(
      c.req.query("tahun_ajaran"),
      c.req.query("semester"),
    );
    if (!periode) return c.json({ ok: false, message: PESAN_PERIODE }, 400);
    const sumber = (c.req.query("sumber") ?? "").trim();
    const id = Number(c.req.query("id"));
    if (!Number.isInteger(id) || id <= 0) {
      return c.json({ ok: false, message: "Pilih siswa, kelompok, atau kelas umum dulu." }, 400);
    }
    let roster: SiswaRaporRow[];
    let namaSumber: string;
    if (sumber === "siswa") {
      const kelasUmumAda = await kelasUmumSiap(c.env.DB);
      const pilihUmum = kelasUmumAda
        ? "s.kelas_umum_id, ku.nama AS kelas_umum_nama, ku.wali_kelas AS wali_kelas_umum,"
        : "NULL AS kelas_umum_id, NULL AS kelas_umum_nama, NULL AS wali_kelas_umum,";
      const joinUmum = kelasUmumAda
        ? "LEFT JOIN kelas_umum ku ON ku.id = s.kelas_umum_id"
        : "";
      const pilihMuqim = await pilihNonMuqim(c.env.DB);
      const siswa = await c.env.DB.prepare(
        `SELECT s.id, s.nis, s.nisn, s.nama, s.jenis_kelamin, s.kelas_id,
                k.nama AS kelompok_nama, ${pilihUmum} ${pilihMuqim} s.aktif
         FROM siswa s
         LEFT JOIN kelas k ON k.id = s.kelas_id
         ${joinUmum}
         WHERE s.id = ?`,
      )
        .bind(id)
        .first<SiswaRaporRow>();
      if (!siswa) return c.json({ ok: false, message: "Siswa tidak ditemukan." }, 404);
      roster = [siswa];
      namaSumber = siswa.nama;
    } else {
      const hasil = await rosterSumberRapor(c, sumber, id);
      if ("error" in hasil) {
        return c.json({ ok: false, message: hasil.error }, hasil.status);
      }
      roster = hasil.roster;
      namaSumber = hasil.nama;
    }
    const pengaturanUmum = await readPengaturan(c.env.DB);
    const saklarSiap = await saklarBobotSiap(c.env.DB);
    const [pengaturan, mapelResult, nilaiResult, catatanResult] = await Promise.all([
      ambilPengaturanRapor(c.env.DB, periode),
      c.env.DB.prepare(
        "SELECT id, nama, aktif FROM mapel ORDER BY aktif DESC, nama COLLATE NOCASE",
      ).all<{ id: number; nama: string; aktif: number }>(),
      c.env.DB.prepare(
        `SELECT ${pilihNilaiRapor(saklarSiap)}
         FROM rapor_nilai WHERE tahun_ajaran = ? AND semester = ?`,
      )
        .bind(periode.tahun_ajaran, periode.semester)
        .all<NilaiRaporRow>(),
      c.env.DB.prepare(
        `SELECT siswa_id, catatan FROM rapor_catatan
         WHERE tahun_ajaran = ? AND semester = ?`,
      )
        .bind(periode.tahun_ajaran, periode.semester)
        .all<{ siswa_id: number; catatan: string }>(),
    ]);
    const mapelPerId = new Map(
      (mapelResult.results ?? []).map((row) => [
        row.id,
        { id: row.id, nama: row.nama, aktif: row.aktif === 1 },
      ]),
    );
    const mapelAktif = [...mapelPerId.values()].filter((item) => item.aktif);
    const nilaiPerSiswa = new Map<number, NilaiRaporRow[]>();
    for (const row of nilaiResult.results ?? []) {
      const daftar = nilaiPerSiswa.get(row.siswa_id) ?? [];
      daftar.push(row);
      nilaiPerSiswa.set(row.siswa_id, daftar);
    }
    const catatanPerSiswa = new Map(
      (catatanResult.results ?? []).map((row) => [row.siswa_id, row.catatan]),
    );
    const rentangAda = Boolean(pengaturan.tanggal_mulai && pengaturan.tanggal_akhir);
    const kehadiran = await kehadiranRapor(
      c.env.DB,
      pengaturan,
      roster.map((siswa) => siswa.id),
    );
    let siswaBelumLengkap = 0;
    let selKosong = 0;
    const daftar = roster.map((siswa) => {
      const barisNilai = (nilaiPerSiswa.get(siswa.id) ?? [])
        .filter((row) =>
          pengaturan.pakai_bobot
            ? row.nilai_harian !== null || row.nilai_ujian !== null
            : row.nilai_akhir_langsung !== null,
        )
        .map((row) => {
          const mapel = mapelPerId.get(row.mapel_id);
          const akhir = nilaiAkhirRapor(row, pengaturan);
          const predikat = predikatRapor(akhir);
          return {
            mapel_id: row.mapel_id,
            mapel_nama: mapel?.nama ?? "-",
            mapel_aktif: mapel?.aktif ?? false,
            nilai_harian: row.nilai_harian,
            nilai_ujian: row.nilai_ujian,
            nilai_akhir_langsung: row.nilai_akhir_langsung,
            nilai_akhir: akhir,
            predikat,
            deskripsi: row.deskripsi,
            deskripsi_tampil:
              row.deskripsi || deskripsiBawaanRapor(predikat, mapel?.nama ?? "program ini"),
          };
        })
        .sort((a, b) => a.mapel_nama.localeCompare(b.mapel_nama, "id"));
      const akhirLengkap = barisNilai
        .map((row) => row.nilai_akhir)
        .filter((angka): angka is number => angka !== null);
      const lengkapPerMapel = new Set(
        barisNilai.filter((row) => row.nilai_akhir !== null).map((row) => row.mapel_id),
      );
      const belum = mapelAktif.filter((item) => !lengkapPerMapel.has(item.id)).length;
      if (belum > 0) siswaBelumLengkap += 1;
      selKosong += belum;
      const hadir = kehadiran.get(siswa.id);
      return {
        siswa: siswaRaporPublik(siswa),
        nilai: barisNilai,
        rata_rata:
          akhirLengkap.length > 0
            ? bulatkanSatuDesimal(
                akhirLengkap.reduce((total, angka) => total + angka, 0) /
                  akhirLengkap.length,
              )
            : null,
        kehadiran: rentangAda
          ? {
              sakit: hadir?.sakit ?? 0,
              izin: hadir?.izin ?? 0,
              alpa: hadir?.alpa ?? 0,
            }
          : null,
        catatan: catatanPerSiswa.get(siswa.id) ?? null,
        mapel_belum: belum,
      };
    });
    return c.json({
      ok: true,
      periode,
      sumber,
      id,
      nama_sumber: namaSumber,
      nama_madrasah:
        pengaturanUmum.nama_madrasah ?? DEFAULT_PENGATURAN.nama_madrasah,
      pengaturan,
      rentang_kehadiran_ada: rentangAda,
      daftar,
      total: daftar.length,
      kelengkapan: {
        total_siswa: daftar.length,
        total_mapel_aktif: mapelAktif.length,
        siswa_belum_lengkap: siswaBelumLengkap,
        sel_kosong: selKosong,
        lengkap: selKosong === 0,
      },
    });
  },
);

// ===== Menu Rapor Sementara (format Pencapaian Kompetensi) =====
// Menu terpisah dari Rapor lama (yang tetap utuh untuk dipakai lagi nanti),
// meniru format cetakan contoh Ahmad: kop Kementerian Agama, kotak judul
// "PENCAPAIAN KOMPETENSI PESERTA DIDIK / PROGRAM UNGGULAN", tabel
// NO | Mata Pelajaran Program Unggulan | KKM | Nilai Angka/Huruf |
// Keterangan. Tanpa SQL baru: nilai memakai rapor_nilai + pengaturan
// periode rapor yang sudah ada (saklar bobot dihormati), pengaturan kecil
// menu ini (KKM, tanggal diberikan, alamat/kontak kop) disimpan sebagai
// kunci pada tabel pengaturan key-value yang sudah ada. Saklar menu
// sendiri "rapor_sementara" bawaan aktif (data saklar lama tanpa kunci
// ini dianggap aktif, sama seperti saklar rapor dulu).

const requireMenuRaporSementara = requireMenu("rapor_sementara", "Rapor Sementara");

const KKM_BAWAAN_RAPOR_SEMENTARA = 78;
const ALAMAT_KOP_BAWAAN =
  "Jl. Manggar 139 A Gebang-Patrang Telp (0331) 44 30806";
const NAMA_KEPALA_BAWAAN = "Hj. Ilmi Mufidah, S.Pd.I";

type PengaturanRaporSementara = {
  // KKM umum lama: kini hanya bawaan untuk mapel yang belum diatur
  // KKM-nya sendiri (termasuk mapel baru).
  kkm: number;
  // KKM per mapel (mapel_id -> KKM), satu KKM untuk kedua set saklar
  // (Umum dan Khusus Non Muqim). Mapel yang tidak ada di sini memakai
  // KKM umum di atas.
  kkm_per_mapel: Record<string, number>;
  // Dua set saklar "Tampil di Rapor Sementara": set Umum untuk siswa
  // muqim (kunci lama rapor_sementara_mapel_nonaktif, artinya tidak
  // berubah) dan set Khusus Non Muqim untuk siswa non muqim (kunci
  // rapor_sementara_mapel_non_muqim_nonaktif). Isinya id mapel yang
  // saklarnya dimatikan pada set itu; bawaan kosong = semua mapel aktif
  // tampil, mapel baru otomatis hidup di kedua set, id mapel yang sudah
  // dihapus diabaikan saat dipakai.
  mapel_nonaktif_ids: number[];
  mapel_non_muqim_nonaktif_ids: number[];
  // Tanggal tersimpan (null = belum pernah diatur, cetak memakai hari ini).
  tanggal_tersimpan: string | null;
  // Tanggal yang benar-benar tercetak.
  tanggal_diberikan: string;
  alamat_kop: string;
  kontak_kop: string;
};

async function ambilPengaturanRaporSementara(
  db: D1Database,
): Promise<PengaturanRaporSementara> {
  const pengaturan = await readPengaturan(db);
  const kkmMentah = Number(pengaturan.rapor_sementara_kkm);
  const kkm =
    Number.isFinite(kkmMentah) && kkmMentah >= 0 && kkmMentah <= 100
      ? kkmMentah
      : KKM_BAWAAN_RAPOR_SEMENTARA;
  const kkmPerMapel: Record<string, number> = {};
  try {
    const parsed = JSON.parse(
      pengaturan.rapor_sementara_kkm_per_mapel ?? "{}",
    ) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      for (const [idMentah, nilaiMentah] of Object.entries(
        parsed as Record<string, unknown>,
      )) {
        const id = Number(idMentah);
        const nilai = Number(nilaiMentah);
        if (
          Number.isInteger(id) &&
          id > 0 &&
          Number.isFinite(nilai) &&
          nilai >= 0 &&
          nilai <= 100
        ) {
          kkmPerMapel[String(id)] = nilai;
        }
      }
    }
  } catch {
    // Data rusak: abaikan, semua mapel memakai KKM umum.
  }
  const tanggalTersimpan =
    pengaturan.rapor_sementara_tanggal &&
    tanggalValid(pengaturan.rapor_sementara_tanggal)
      ? pengaturan.rapor_sementara_tanggal
      : null;
  const parseDaftarId = (mentah: string | undefined): number[] => {
    try {
      const parsed = JSON.parse(mentah ?? "[]") as unknown;
      if (!Array.isArray(parsed)) return [];
      return [
        ...new Set(
          parsed
            .map((nilai) => Number(nilai))
            .filter((nilai) => Number.isInteger(nilai) && nilai > 0),
        ),
      ];
    } catch {
      return [];
    }
  };
  // Bawaan saklar mengikuti aturan Ahmad: Fiqih Junior khusus anak non
  // muqim (mati di set Umum, hidup di set Khusus Non Muqim), sedangkan
  // Amtsilaty dan Intensif Bahasa Arab bawaan mati di set Non Muqim
  // (anak non muqim hanya Fiqih Junior, B. Inggris, Al-Qur'an).
  // Pengaturan yang sudah disimpan Ahmad tidak ditimpa: daftar id mapel
  // yang pernah ditampilkan pada kartu Saklar Mapel dicatat pada kunci
  // rapor_sementara_saklar_diatur_ids saat saklar disimpan; mapel di
  // luar daftar itu (mis. Fiqih Junior yang baru ditambahkan) memakai
  // bawaan di atas, mapel di dalam daftar mengikuti daftar tersimpan.
  // Data lama sebelum pencatatan itu ada: bawaan hanya diterapkan pada
  // Fiqih Junior (mapel baru) dan, bila set Non Muqim belum pernah
  // disimpan sama sekali, pada Amtsilaty/Bahasa Arab di set Non Muqim.
  const namaNormal = (nama: string) =>
    nama.toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
  const adalahFiqihJunior = (nama: string) =>
    namaNormal(nama) === "FIQIH JUNIOR" || namaNormal(nama) === "FIQH JUNIOR";
  const bawaanMatiNonMuqim = (nama: string) => {
    const n = namaNormal(nama);
    return n.includes("AMTSILAT") || n.includes("ARAB");
  };
  const tersimpanUmum = parseDaftarId(
    pengaturan.rapor_sementara_mapel_nonaktif,
  );
  const tersimpanNonMuqim = parseDaftarId(
    pengaturan.rapor_sementara_mapel_non_muqim_nonaktif,
  );
  const diaturMentah = pengaturan.rapor_sementara_saklar_diatur_ids;
  const diaturIds = diaturMentah === undefined ? null : parseDaftarId(diaturMentah);
  const setNonMuqimPernahDisimpan =
    pengaturan.rapor_sementara_mapel_non_muqim_nonaktif !== undefined;
  let mapelNonaktifIds = tersimpanUmum;
  let mapelNonMuqimNonaktifIds = tersimpanNonMuqim;
  try {
    const mapelSemua = await db
      .prepare("SELECT id, nama FROM mapel")
      .all<{ id: number; nama: string }>();
    const umum = new Set(tersimpanUmum);
    const nonMuqim = new Set(tersimpanNonMuqim);
    for (const mapel of mapelSemua.results ?? []) {
      const belumDiatur = diaturIds !== null && !diaturIds.includes(mapel.id);
      if (belumDiatur) {
        if (adalahFiqihJunior(mapel.nama)) umum.add(mapel.id);
        else umum.delete(mapel.id);
        if (bawaanMatiNonMuqim(mapel.nama)) nonMuqim.add(mapel.id);
        else nonMuqim.delete(mapel.id);
      } else if (diaturIds === null) {
        if (adalahFiqihJunior(mapel.nama)) {
          umum.add(mapel.id);
          nonMuqim.delete(mapel.id);
        } else if (!setNonMuqimPernahDisimpan && bawaanMatiNonMuqim(mapel.nama)) {
          nonMuqim.add(mapel.id);
        }
      }
    }
    mapelNonaktifIds = [...umum];
    mapelNonMuqimNonaktifIds = [...nonMuqim];
  } catch {
    // Tabel mapel belum ada (sebelum SQL fondasi): pakai daftar tersimpan.
  }
  return {
    kkm,
    kkm_per_mapel: kkmPerMapel,
    mapel_nonaktif_ids: mapelNonaktifIds,
    mapel_non_muqim_nonaktif_ids: mapelNonMuqimNonaktifIds,
    tanggal_tersimpan: tanggalTersimpan,
    tanggal_diberikan: tanggalTersimpan ?? tanggalHariIniJakarta(),
    alamat_kop:
      pengaturan.rapor_sementara_alamat_kop ?? ALAMAT_KOP_BAWAAN,
    kontak_kop: pengaturan.rapor_sementara_kontak_kop ?? "",
  };
}

// KKM efektif satu mapel: KKM per mapel bila sudah diatur, selain itu
// KKM umum tersimpan (bawaan mapel baru, awalnya 78).
function kkmMapelSementara(
  pengaturan: PengaturanRaporSementara,
  mapelId: number,
): number {
  return pengaturan.kkm_per_mapel[String(mapelId)] ?? pengaturan.kkm;
}

const SATUAN_TERBILANG = [
  "",
  "Satu",
  "Dua",
  "Tiga",
  "Empat",
  "Lima",
  "Enam",
  "Tujuh",
  "Delapan",
  "Sembilan",
  "Sepuluh",
  "Sebelas",
];

function terbilangBulat(nilai: number): string {
  if (nilai === 0) return "Nol";
  if (nilai < 12) return SATUAN_TERBILANG[nilai];
  if (nilai < 20) return `${SATUAN_TERBILANG[nilai - 10]} Belas`;
  if (nilai < 100) {
    const sisa = nilai % 10;
    return `${SATUAN_TERBILANG[Math.floor(nilai / 10)]} Puluh${sisa ? ` ${SATUAN_TERBILANG[sisa]}` : ""}`;
  }
  if (nilai < 200) {
    const sisa = nilai - 100;
    return `Seratus${sisa ? ` ${terbilangBulat(sisa)}` : ""}`;
  }
  if (nilai < 1000) {
    const sisa = nilai % 100;
    return `${SATUAN_TERBILANG[Math.floor(nilai / 100)]} Ratus${sisa ? ` ${terbilangBulat(sisa)}` : ""}`;
  }
  return String(nilai);
}

// Terbilang nilai rapor: 0 "Nol", 80 "Delapan Puluh", 100 "Seratus",
// desimal dibaca per angka sesudah "Koma" (85,5 -> "Delapan Puluh Lima
// Koma Lima").
function terbilangNilai(angka: number): string {
  if (!Number.isFinite(angka) || angka <= 0) return "Nol";
  const bulat = Math.floor(angka);
  const pecahan = Math.round((angka - bulat) * 100);
  if (pecahan === 0) return terbilangBulat(bulat);
  if (pecahan === 100) return terbilangBulat(bulat + 1);
  const digitPecahan = String(pecahan).padStart(2, "0").replace(/0$/, "");
  const kataPecahan = [...digitPecahan]
    .map((digit) => (digit === "0" ? "Nol" : SATUAN_TERBILANG[Number(digit)]))
    .join(" ");
  return `${terbilangBulat(bulat)} Koma ${kataPecahan}`;
}

function angkaRomawi(nilai: number): string {
  const tabel: Array<[number, string]> = [
    [10, "X"],
    [9, "IX"],
    [5, "V"],
    [4, "IV"],
    [1, "I"],
  ];
  let sisa = nilai;
  let hasil = "";
  for (const [angka, huruf] of tabel) {
    while (sisa >= angka) {
      hasil += huruf;
      sisa -= angka;
    }
  }
  return hasil;
}

// "8A" -> "VIII A", "10B" -> "X B"; nama kelas yang tidak diawali angka
// tingkat ditampilkan apa adanya.
function kelasRomawi(nama: string | null): string {
  if (!nama) return "-";
  const cocok = nama.trim().match(/^(\d{1,2})\s*[- ]?\s*([A-Za-z].*)?$/);
  if (!cocok) return nama;
  const tingkat = Number(cocok[1]);
  if (tingkat < 1 || tingkat > 12) return nama;
  const rombongan = (cocok[2] ?? "").trim().toUpperCase();
  return rombongan ? `${angkaRomawi(tingkat)} ${rombongan}` : angkaRomawi(tingkat);
}

app.get(
  "/api/rapor-sementara/pilihan",
  requireAuth,
  requireMenuRaporSementara,
  requireRaporSiap(),
  async (c) => {
    const periode = periodeDariNilai(
      c.req.query("tahun_ajaran"),
      c.req.query("semester"),
    );
    if (!periode) return c.json({ ok: false, message: PESAN_PERIODE }, 400);
    const kelasUmumAda = await kelasUmumSiap(c.env.DB);
    const [kelompok, mapel, kelasUmum, pengaturanSementara, pengaturanRapor] =
      await Promise.all([
        c.env.DB.prepare(
          "SELECT id, nama FROM kelas WHERE aktif = 1 ORDER BY nama COLLATE NOCASE",
        ).all<{ id: number; nama: string }>(),
        c.env.DB.prepare(
          "SELECT id, nama, aktif FROM mapel ORDER BY aktif DESC, nama COLLATE NOCASE",
        ).all<{ id: number; nama: string; aktif: number }>(),
        kelasUmumAda
          ? c.env.DB.prepare(
              "SELECT id, nama FROM kelas_umum WHERE aktif = 1 ORDER BY nama COLLATE NOCASE",
            ).all<{ id: number; nama: string }>()
          : Promise.resolve({
              results: [] as Array<{ id: number; nama: string }>,
            }),
        ambilPengaturanRaporSementara(c.env.DB),
        ambilPengaturanRapor(c.env.DB, periode),
      ]);
    return c.json({
      ok: true,
      kelompok: kelompok.results ?? [],
      mapel: (mapel.results ?? []).map((row) => {
        const tampilUmum =
          row.aktif === 1 &&
          !pengaturanSementara.mapel_nonaktif_ids.includes(row.id);
        const tampilNonMuqim =
          row.aktif === 1 &&
          !pengaturanSementara.mapel_non_muqim_nonaktif_ids.includes(row.id);
        return {
          id: row.id,
          nama: row.nama,
          aktif: row.aktif === 1,
          tampil_umum: tampilUmum,
          tampil_non_muqim: tampilNonMuqim,
          // Gabungan kedua set: mapel yang hidup di minimal satu set
          // bisa dipilih di Input Nilai.
          tampil_sementara: tampilUmum || tampilNonMuqim,
          // KKM efektif mapel ini (per mapel bila diatur, selain itu
          // KKM umum sebagai bawaan).
          kkm: kkmMapelSementara(pengaturanSementara, row.id),
        };
      }),
      kelas_umum: kelasUmum.results ?? [],
      kelas_umum_siap: kelasUmumAda,
      pengaturan: pengaturanSementara,
      pakai_bobot: pengaturanRapor.pakai_bobot,
      tempat: pengaturanRapor.tempat?.trim() || "Jember",
      nama_kepala: pengaturanRapor.nama_kepala?.trim() || NAMA_KEPALA_BAWAAN,
    });
  },
);

app.put(
  "/api/rapor-sementara/pengaturan",
  requireAuth,
  requireRole(...PERAN_TULIS),
  requireMenuRaporSementara,
  requireRaporSiap(),
  async (c) => {
    const body = await readJson(c);
    const kkm =
      typeof body?.kkm === "number"
        ? body.kkm
        : typeof body?.kkm === "string" && body.kkm.trim() !== ""
          ? Number(body.kkm.replace(",", "."))
          : NaN;
    if (!Number.isFinite(kkm) || kkm < 0 || kkm > 100) {
      return c.json(
        { ok: false, message: "KKM harus angka antara 0 sampai 100." },
        400,
      );
    }
    const tanggalMentah =
      typeof body?.tanggal_diberikan === "string"
        ? body.tanggal_diberikan.trim()
        : "";
    if (tanggalMentah !== "" && !tanggalValid(tanggalMentah)) {
      return c.json(
        { ok: false, message: "Tanggal diberikan tidak valid." },
        400,
      );
    }
    const alamatKop =
      typeof body?.alamat_kop === "string" ? body.alamat_kop.trim() : "";
    const kontakKop =
      typeof body?.kontak_kop === "string" ? body.kontak_kop.trim() : "";
    if (alamatKop.length > 200 || kontakKop.length > 200) {
      return c.json(
        { ok: false, message: "Alamat/kontak kop terlalu panjang." },
        400,
      );
    }
    // KKM per mapel hanya diubah bila kiriman memuatnya, supaya simpan
    // KKM/kop lama tidak menghapus KKM per mapel yang sudah diatur.
    let kkmPerMapelBaru: Record<string, number> | null = null;
    if (body?.kkm_per_mapel !== undefined) {
      const mentah = body.kkm_per_mapel;
      if (!mentah || typeof mentah !== "object" || Array.isArray(mentah)) {
        return c.json(
          { ok: false, message: "KKM per mata pelajaran tidak valid." },
          400,
        );
      }
      const entri = Object.entries(mentah as Record<string, unknown>);
      if (entri.length > 500) {
        return c.json(
          { ok: false, message: "KKM per mata pelajaran tidak valid." },
          400,
        );
      }
      kkmPerMapelBaru = {};
      for (const [idMentah, nilaiMentah] of entri) {
        const id = Number(idMentah);
        const nilai =
          typeof nilaiMentah === "number"
            ? nilaiMentah
            : typeof nilaiMentah === "string" && nilaiMentah.trim() !== ""
              ? Number(nilaiMentah.replace(",", "."))
              : NaN;
        if (!Number.isInteger(id) || id <= 0) {
          return c.json(
            { ok: false, message: "KKM per mata pelajaran tidak valid." },
            400,
          );
        }
        if (!Number.isFinite(nilai) || nilai < 0 || nilai > 100) {
          return c.json(
            {
              ok: false,
              message: "KKM tiap mata pelajaran harus angka antara 0 sampai 100.",
            },
            400,
          );
        }
        kkmPerMapelBaru[String(id)] = nilai;
      }
    }
    // Saklar mapel hanya diubah bila kiriman memuat daftarnya, supaya
    // simpan KKM/kop lama tidak menghidupkan lagi mapel yang dimatikan
    // pada set Umum maupun set Khusus Non Muqim.
    const setSaklar: Array<[string, unknown]> = [
      ["rapor_sementara_mapel_nonaktif", body?.mapel_nonaktif_ids],
      [
        "rapor_sementara_mapel_non_muqim_nonaktif",
        body?.mapel_non_muqim_nonaktif_ids,
      ],
    ];
    for (const [kunci, daftar] of setSaklar) {
      if (daftar === undefined) continue;
      if (
        !Array.isArray(daftar) ||
        daftar.length > 500 ||
        daftar.some(
          (nilai: unknown) => !Number.isInteger(Number(nilai)) || Number(nilai) <= 0,
        )
      ) {
        return c.json(
          { ok: false, message: "Daftar saklar mapel tidak valid." },
          400,
        );
      }
      const ids = [...new Set(daftar.map((nilai: unknown) => Number(nilai)))];
      await upsertPengaturan(c.env.DB, kunci, JSON.stringify(ids));
    }
    // Catat mapel yang saklarnya ditampilkan/diatur pada kiriman ini,
    // supaya mapel baru sesudahnya (mis. Fiqih Junior) memakai saklar
    // bawaan dan tidak menggeser pengaturan Ahmad yang sudah tersimpan.
    if (Array.isArray(body?.mapel_saklar_ids)) {
      const ids = [
        ...new Set(
          (body.mapel_saklar_ids as unknown[])
            .map((nilai) => Number(nilai))
            .filter((nilai) => Number.isInteger(nilai) && nilai > 0),
        ),
      ].slice(0, 500);
      await upsertPengaturan(
        c.env.DB,
        "rapor_sementara_saklar_diatur_ids",
        JSON.stringify(ids),
      );
    }
    if (kkmPerMapelBaru !== null) {
      await upsertPengaturan(
        c.env.DB,
        "rapor_sementara_kkm_per_mapel",
        JSON.stringify(kkmPerMapelBaru),
      );
    }
    await upsertPengaturan(c.env.DB, "rapor_sementara_kkm", String(kkm));
    await upsertPengaturan(
      c.env.DB,
      "rapor_sementara_tanggal",
      tanggalMentah,
    );
    await upsertPengaturan(
      c.env.DB,
      "rapor_sementara_alamat_kop",
      alamatKop,
    );
    await upsertPengaturan(
      c.env.DB,
      "rapor_sementara_kontak_kop",
      kontakKop,
    );
    return c.json({
      ok: true,
      pengaturan: await ambilPengaturanRaporSementara(c.env.DB),
      message: "Pengaturan Rapor Sementara tersimpan.",
    });
  },
);

// Input Nilai di Rapor Sementara: data yang sama dengan menu Rapor lama,
// tetapi gerbangnya saklar menu rapor_sementara saja (saklar menu Rapor
// lama mati tidak menutup input di sini, dan sebaliknya). Semua peran
// yang masuk boleh input, sama seperti Input Nilai Rapor lama.
app.get(
  "/api/rapor-sementara/nilai",
  requireAuth,
  requireMenuRaporSementara,
  requireRaporSiap(),
  (c) => balasNilaiRapor(c, true),
);

app.put(
  "/api/rapor-sementara/nilai",
  requireAuth,
  requireMenuRaporSementara,
  requireRaporSiap(),
  (c) => simpanNilaiRapor(c, true),
);

app.get(
  "/api/rapor-sementara/cetak",
  requireAuth,
  requireMenuRaporSementara,
  requireRaporSiap(),
  requireFitur("cetak", "cetak"),
  async (c) => {
    const periode = periodeDariNilai(
      c.req.query("tahun_ajaran"),
      c.req.query("semester"),
    );
    if (!periode) return c.json({ ok: false, message: PESAN_PERIODE }, 400);
    const sumber = (c.req.query("sumber") ?? "").trim();
    const id = Number(c.req.query("id"));
    if (!Number.isInteger(id) || id <= 0) {
      return c.json(
        { ok: false, message: "Pilih siswa, kelompok, atau kelas umum dulu." },
        400,
      );
    }
    let roster: SiswaRaporRow[];
    let namaSumber: string;
    if (sumber === "siswa") {
      const kelasUmumAda = await kelasUmumSiap(c.env.DB);
      const pilihUmum = kelasUmumAda
        ? "s.kelas_umum_id, ku.nama AS kelas_umum_nama, ku.wali_kelas AS wali_kelas_umum,"
        : "NULL AS kelas_umum_id, NULL AS kelas_umum_nama, NULL AS wali_kelas_umum,";
      const joinUmum = kelasUmumAda
        ? "LEFT JOIN kelas_umum ku ON ku.id = s.kelas_umum_id"
        : "";
      const pilihMuqim = await pilihNonMuqim(c.env.DB);
      const siswa = await c.env.DB.prepare(
        `SELECT s.id, s.nis, s.nisn, s.nama, s.jenis_kelamin, s.kelas_id,
                k.nama AS kelompok_nama, ${pilihUmum} ${pilihMuqim} s.aktif
         FROM siswa s
         LEFT JOIN kelas k ON k.id = s.kelas_id
         ${joinUmum}
         WHERE s.id = ?`,
      )
        .bind(id)
        .first<SiswaRaporRow>();
      if (!siswa) {
        return c.json({ ok: false, message: "Siswa tidak ditemukan." }, 404);
      }
      roster = [siswa];
      namaSumber = siswa.nama;
    } else {
      const hasil = await rosterSumberRapor(c, sumber, id);
      if ("error" in hasil) {
        return c.json({ ok: false, message: hasil.error }, hasil.status);
      }
      roster = hasil.roster;
      namaSumber = hasil.nama;
    }
    const saklarSiap = await saklarBobotSiap(c.env.DB);
    const [pengaturanRapor, pengaturanSementara, mapelResult, nilaiResult] =
      await Promise.all([
        ambilPengaturanRapor(c.env.DB, periode),
        ambilPengaturanRaporSementara(c.env.DB),
        c.env.DB.prepare(
          "SELECT id, nama FROM mapel WHERE aktif = 1 ORDER BY nama COLLATE NOCASE",
        ).all<{ id: number; nama: string }>(),
        c.env.DB.prepare(
          `SELECT ${pilihNilaiRapor(saklarSiap)}
           FROM rapor_nilai WHERE tahun_ajaran = ? AND semester = ?`,
        )
          .bind(periode.tahun_ajaran, periode.semester)
          .all<NilaiRaporRow>(),
      ]);
    // No. Absen = urutan abjad nama di kelas umum siswa (siswa aktif saja),
    // diambil sekali untuk semua kelas umum yang terlibat, bukan per siswa.
    const noAbsenPerSiswa = new Map<number, number>();
    const kelasUmumIds = [
      ...new Set(
        roster
          .map((siswa) => siswa.kelas_umum_id)
          .filter((nilai): nilai is number => nilai !== null),
      ),
    ];
    if (kelasUmumIds.length > 0 && (await kelasUmumSiap(c.env.DB))) {
      const urutan = await c.env.DB.prepare(
        `SELECT id, kelas_umum_id FROM siswa
         WHERE aktif = 1 AND kelas_umum_id IN (${kelasUmumIds.map(() => "?").join(",")})
         ORDER BY kelas_umum_id, nama COLLATE NOCASE, id`,
      )
        .bind(...kelasUmumIds)
        .all<{ id: number; kelas_umum_id: number }>();
      const hitungPerKelas = new Map<number, number>();
      for (const row of urutan.results ?? []) {
        const nomor = (hitungPerKelas.get(row.kelas_umum_id) ?? 0) + 1;
        hitungPerKelas.set(row.kelas_umum_id, nomor);
        noAbsenPerSiswa.set(row.id, nomor);
      }
    }
    const nilaiPerSiswaMapel = new Map<string, NilaiRaporRow>();
    for (const row of nilaiResult.results ?? []) {
      nilaiPerSiswaMapel.set(`${row.siswa_id}:${row.mapel_id}`, row);
    }
    // Hanya mapel yang saklarnya hidup yang tercetak (nomor urut ulang
    // per siswa mengikuti daftar setnya); siswa non muqim memakai set
    // Khusus Non Muqim, siswa lain set Umum, termasuk pada cetak massal
    // campuran. Menu Rapor lama tidak terpengaruh saklar ini.
    const semuaMapelAktif = mapelResult.results ?? [];
    const mapelUmum = semuaMapelAktif.filter(
      (mapel) => !pengaturanSementara.mapel_nonaktif_ids.includes(mapel.id),
    );
    const mapelNonMuqim = semuaMapelAktif.filter(
      (mapel) =>
        !pengaturanSementara.mapel_non_muqim_nonaktif_ids.includes(mapel.id),
    );
    const setKosong: string[] = [];
    if (roster.some((siswa) => siswa.non_muqim !== 1) && mapelUmum.length === 0) {
      setKosong.push("Umum");
    }
    if (roster.some((siswa) => siswa.non_muqim === 1) && mapelNonMuqim.length === 0) {
      setKosong.push("Khusus Non Muqim");
    }
    if (setKosong.length > 0) {
      return c.json(
        {
          ok: false,
          message: `Semua mata pelajaran pada set ${setKosong.join(" dan set ")} sedang dimatikan saklarnya di Rapor Sementara, jadi rapor siswa pada set itu tidak bisa dicetak. Hidupkan minimal satu mapel pada set tersebut di kartu Saklar Mapel tab Cetak Rapor.`,
        },
        400,
      );
    }
    const daftar = roster.map((siswa) => ({
      siswa: {
        ...siswaRaporPublik(siswa),
        no_absen: noAbsenPerSiswa.get(siswa.id) ?? null,
        kelas_tampil: kelasRomawi(siswa.kelas_umum_nama),
      },
      nilai: (siswa.non_muqim === 1 ? mapelNonMuqim : mapelUmum).map((mapel) => {
        const tersimpan = nilaiPerSiswaMapel.get(`${siswa.id}:${mapel.id}`);
        const akhir = tersimpan
          ? nilaiAkhirRapor(tersimpan, pengaturanRapor)
          : null;
        const angka = akhir ?? 0;
        const kkmMapel = kkmMapelSementara(pengaturanSementara, mapel.id);
        return {
          mapel_id: mapel.id,
          mapel_nama: mapel.nama,
          kkm: kkmMapel,
          angka,
          huruf: terbilangNilai(angka),
          keterangan:
            angka <= 0
              ? "Mapel ini belum dipelajari"
              : angka >= kkmMapel
                ? "Tuntas"
                : "Tidak Tuntas",
        };
      }),
    }));
    return c.json({
      ok: true,
      periode,
      sumber,
      id,
      nama_sumber: namaSumber,
      kkm: pengaturanSementara.kkm,
      tanggal_diberikan: pengaturanSementara.tanggal_diberikan,
      alamat_kop: pengaturanSementara.alamat_kop,
      kontak_kop: pengaturanSementara.kontak_kop,
      tempat: pengaturanRapor.tempat?.trim() || "Jember",
      nama_kepala:
        pengaturanRapor.nama_kepala?.trim() || NAMA_KEPALA_BAWAAN,
      pakai_bobot: pengaturanRapor.pakai_bobot,
      daftar,
      total: daftar.length,
    });
  },
);

// ===== Import Excel nilai di Rapor Sementara =====
// Ahmad mengunggah daftar nilai ASAS (nilai matang/fix) dari Excel:
// file dibaca di browser, kolom nilai dipetakan ke mapel aplikasi oleh
// pengguna, lalu server mencocokkan siswa berdasarkan nama ternormalisasi
// + kelas umum. Nilai ditulis ke rapor_nilai.nilai_akhir (nilai akhir
// langsung) periode terpilih; nilai kosong dilewati dan tidak menghapus
// nilai lama, deskripsi/Harian/Ujian lama utuh, kelompok_id baris lama
// utuh dan baris baru mengikuti kelompok utama siswa. Semua data yang
// dibutuhkan dimuat sekali di awal (siswa, mapel, pengaturan), lalu
// pencocokan di memori dan penulisan DB.batch per 100 — tidak ada query
// per baris, aman untuk file 378 siswa / 1007 nilai.

const MAKS_BARIS_IMPORT_NILAI = 1000;
const MAKS_KOLOM_IMPORT_NILAI = 20;

function normalisasiNamaImport(teks: unknown): string {
  return String(teks ?? "")
    .replace(/['’`]/g, "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function normalisasiKelasImport(teks: unknown): string {
  return normalisasiNamaImport(teks).replace(/\s+/g, "");
}

type PemetaanImportNilai = {
  kunci: string;
  label: string;
  mapel_id: number | null;
  // Kolom NILAI berpasangan kolom JILID (daftar Amtsilati): baris
  // berlabel "Fiqih Junior" nilainya masuk mapel_fiqih_id (Fiqih Junior
  // khusus anak non muqim), baris lain masuk mapel_id (Amtsilaty).
  ada_jilid: boolean;
  mapel_fiqih_id: number | null;
  // Kolom nilai tersendiri FIQIH JUNIOR (format ASAS terbaru). Bila
  // kolom ini ada, jalur label JILID lama dinonaktifkan: mapel_fiqih_id
  // pada kolom berpasangan JILID diabaikan agar tidak bentrok/duplikat,
  // dan baris yang masih berlabel Fiqih Junior nilainya di kolom
  // Amtsilati ditahan (tidak masuk Amtsilaty).
  kolom_fiqih_junior: boolean;
};

type BarisImportNilai = {
  baris: number;
  nama: string;
  kelas_umum: string;
  nilai: Record<string, unknown>;
  jilid: string;
};

function bacaKirimanImportNilai(body: JsonBody | null):
  | {
      periode: PeriodeRapor;
      pemetaan: PemetaanImportNilai[];
      baris: BarisImportNilai[];
    }
  | { error: string; status: 400 } {
  const periode = periodeDariNilai(body?.tahun_ajaran, body?.semester);
  if (!periode) return { error: PESAN_PERIODE, status: 400 };
  if (
    !Array.isArray(body?.pemetaan) ||
    body.pemetaan.length === 0 ||
    body.pemetaan.length > MAKS_KOLOM_IMPORT_NILAI
  ) {
    return { error: "Pemetaan kolom nilai tidak valid.", status: 400 };
  }
  const adaKolomFiqihJunior = (body.pemetaan as JsonBody[]).some(
    (item) =>
      item?.kolom_fiqih_junior === true ||
      ["FIQIH JUNIOR", "FIQH JUNIOR"].includes(
        normalisasiNamaImport(
          typeof item?.label === "string" ? item.label : "",
        ),
      ),
  );
  const pemetaan: PemetaanImportNilai[] = [];
  const kunciTerlihat = new Set<string>();
  const mapelTerlihat = new Set<number>();
  for (const item of body.pemetaan as JsonBody[]) {
    const kunci = typeof item?.kunci === "string" ? item.kunci.trim() : "";
    const label =
      typeof item?.label === "string" ? item.label.trim().slice(0, 80) : "";
    const mapelId =
      item?.mapel_id === null || item?.mapel_id === undefined
        ? null
        : Number(item.mapel_id);
    const mapelFiqihIdMentah =
      item?.mapel_fiqih_id === null || item?.mapel_fiqih_id === undefined
        ? null
        : Number(item.mapel_fiqih_id);
    // File berkolom FIQIH JUNIOR tersendiri: jalur label JILID lama
    // tidak dipakai lagi, jadi pilihan labelnya diabaikan sepenuhnya.
    const mapelFiqihId = adaKolomFiqihJunior ? null : mapelFiqihIdMentah;
    const adaJilid = item?.ada_jilid === true;
    const kolomFiqihJunior =
      item?.kolom_fiqih_junior === true ||
      ["FIQIH JUNIOR", "FIQH JUNIOR"].includes(normalisasiNamaImport(label));
    if (!kunci || kunciTerlihat.has(kunci) || !label) {
      return { error: "Pemetaan kolom nilai tidak valid.", status: 400 };
    }
    if (mapelId !== null && (!Number.isInteger(mapelId) || mapelId <= 0)) {
      return { error: `Mapel untuk kolom ${label} tidak valid.`, status: 400 };
    }
    if (
      mapelFiqihId !== null &&
      (!Number.isInteger(mapelFiqihId) || mapelFiqihId <= 0 || mapelFiqihId === mapelId)
    ) {
      return {
        error: `Mapel Fiqih Junior untuk kolom ${label} tidak valid. Pilih mapel Fiqih Junior yang berbeda dari mapel kolom ini.`,
        status: 400,
      };
    }
    if (
      (mapelId !== null && mapelTerlihat.has(mapelId)) ||
      (mapelFiqihId !== null && mapelTerlihat.has(mapelFiqihId))
    ) {
      return {
        error:
          "Satu mapel dipilih untuk dua kolom Excel. Pilih mapel yang berbeda atau lewati salah satu kolom.",
        status: 400,
      };
    }
    kunciTerlihat.add(kunci);
    if (mapelId !== null) mapelTerlihat.add(mapelId);
    if (mapelFiqihId !== null) mapelTerlihat.add(mapelFiqihId);
    pemetaan.push({
      kunci,
      label,
      mapel_id: mapelId,
      ada_jilid: adaJilid,
      mapel_fiqih_id: adaJilid ? mapelFiqihId : null,
      kolom_fiqih_junior: kolomFiqihJunior,
    });
  }
  if (mapelTerlihat.size === 0) {
    return {
      error: "Pilih minimal satu kolom nilai yang dipetakan ke mapel.",
      status: 400,
    };
  }
  if (
    !Array.isArray(body?.baris) ||
    body.baris.length === 0 ||
    body.baris.length > MAKS_BARIS_IMPORT_NILAI
  ) {
    return {
      error: `Baris nilai tidak valid atau lebih dari ${MAKS_BARIS_IMPORT_NILAI}.`,
      status: 400,
    };
  }
  const baris: BarisImportNilai[] = [];
  for (const item of body.baris as JsonBody[]) {
    const nama = typeof item?.nama === "string" ? item.nama.trim() : "";
    if (!nama || nama.length > 160) continue;
    baris.push({
      baris: Number.isInteger(Number(item?.baris)) ? Number(item.baris) : 0,
      nama,
      kelas_umum:
        typeof item?.kelas_umum === "string"
          ? item.kelas_umum.trim().slice(0, 40)
          : "",
      nilai:
        item?.nilai && typeof item.nilai === "object"
          ? (item.nilai as Record<string, unknown>)
          : {},
      jilid: typeof item?.jilid === "string" ? item.jilid.trim().slice(0, 60) : "",
    });
  }
  if (baris.length === 0) {
    return { error: "Tidak ada baris siswa yang dapat dibaca.", status: 400 };
  }
  return { periode, pemetaan, baris };
}

type SiswaImportNilai = {
  id: number;
  nama: string;
  kelas_id: number | null;
  kelas_umum_nama: string | null;
  aktif: number;
};

async function analisisImportNilaiRaporSementara(
  db: D1Database,
  periode: PeriodeRapor,
  pemetaan: PemetaanImportNilai[],
  barisInput: BarisImportNilai[],
) {
  if (!(await kelasUmumSiap(db))) {
    return { error: PESAN_SQL_0005, status: 503 as const };
  }
  if (!(await saklarBobotSiap(db))) {
    return {
      error:
        "Import nilai belum siap. Jalankan dulu isi file migrations/0009_saklar_bobot.sql sekali di D1 Console, lalu muat ulang halaman ini.",
      status: 503 as const,
    };
  }
  const mapelIds = [
    ...new Set(
      pemetaan
        .flatMap((item) => [item.mapel_id, item.mapel_fiqih_id])
        .filter((id): id is number => id !== null),
    ),
  ];
  const [siswaResult, mapelResult, pengaturanRapor, pengaturanSementara] =
    await Promise.all([
      db
        .prepare(
          `SELECT s.id, s.nama, s.kelas_id, s.aktif,
                  ku.nama AS kelas_umum_nama
           FROM siswa s
           LEFT JOIN kelas_umum ku ON ku.id = s.kelas_umum_id`,
        )
        .all<SiswaImportNilai>(),
      db
        .prepare(
          `SELECT id, nama, aktif FROM mapel
           WHERE id IN (${mapelIds.map(() => "?").join(",")})`,
        )
        .bind(...mapelIds)
        .all<{ id: number; nama: string; aktif: number }>(),
      ambilPengaturanRapor(db, periode),
      ambilPengaturanRaporSementara(db),
    ]);
  const mapelPerId = new Map(
    (mapelResult.results ?? []).map((row) => [row.id, row]),
  );
  for (const item of pemetaan) {
    if (item.mapel_id !== null && !mapelPerId.has(item.mapel_id)) {
      return {
        error: `Mapel untuk kolom ${item.label} tidak ditemukan. Muat ulang halaman lalu coba lagi.`,
        status: 400 as const,
      };
    }
    if (item.mapel_fiqih_id !== null && !mapelPerId.has(item.mapel_fiqih_id)) {
      return {
        error: `Mapel Fiqih Junior untuk kolom ${item.label} tidak ditemukan. Muat ulang halaman lalu coba lagi.`,
        status: 400 as const,
      };
    }
  }
  const peringatan: string[] = [];
  if (pengaturanRapor.pakai_bobot) {
    peringatan.push(
      `Saklar bobot periode ${periode.tahun_ajaran} semester ${periode.semester} sedang HIDUP. Nilai dari Excel tetap disimpan sebagai nilai akhir langsung, tetapi cetakan rapor memakai bobot Harian : Ujian (${pengaturanRapor.bobot_harian}:${pengaturanRapor.bobot_ujian}) sehingga nilai ini belum tampil di cetakan sampai saklar bobot dimatikan di menu Rapor > Pengaturan periode ini.`,
    );
  }
  const adaBarisFiqihJunior = barisInput.some(
    (baris) => normalisasiNamaImport(baris.jilid) === "FIQIH JUNIOR",
  );
  if (
    adaBarisFiqihJunior &&
    pemetaan.some((item) => item.ada_jilid && item.mapel_fiqih_id === null)
  ) {
    peringatan.push(
      pemetaan.some((item) => item.kolom_fiqih_junior)
        ? "File ini sudah mempunyai kolom FIQIH JUNIOR tersendiri, jadi nilai Fiqih Junior dibaca dari kolom itu. Baris yang kolom JILID-nya masih berlabel Fiqih Junior: nilai pada kolom Amtsilati baris itu DITAHAN (tidak dimasukkan ke Amtsilaty) — pindahkan nilai itu ke kolom FIQIH JUNIOR lalu import lagi; nilai lain tetap bisa disimpan sekarang."
        : "File ini mempunyai baris berlabel Fiqih Junior (anak non muqim), tetapi mapel Fiqih Junior belum dipilih pada pemetaan kolom Amtsilati — kemungkinan mapel Fiqih Junior belum ditambahkan di menu Kelompok & Mapel. Nilai Fiqih Junior baris itu DITAHAN (tidak disimpan dan tidak dimasukkan ke Amtsilaty). Tambahkan mapel Fiqih Junior, pilih pada pemetaan, lalu import lagi; nilai lain tetap bisa disimpan sekarang.",
    );
  }
  for (const item of pemetaan) {
    for (const targetId of [item.mapel_id, item.mapel_fiqih_id]) {
    if (targetId === null) continue;
    const mapel = mapelPerId.get(targetId)!;
    const matiDiKeduaSet =
      pengaturanSementara.mapel_nonaktif_ids.includes(mapel.id) &&
      pengaturanSementara.mapel_non_muqim_nonaktif_ids.includes(mapel.id);
    if (mapel.aktif !== 1) {
      peringatan.push(
        `Mapel ${mapel.nama} sedang tidak aktif; nilainya tetap disimpan dan tampil di menu Rapor lama, tetapi tidak tampil di cetakan Rapor Sementara.`,
      );
    } else if (matiDiKeduaSet) {
      peringatan.push(
        `Saklar mapel ${mapel.nama} mati di kedua set (Umum dan Khusus Non Muqim); nilainya tetap disimpan dan tampil di menu Rapor lama, tetapi tidak tampil di cetakan Rapor Sementara sampai saklarnya dihidupkan minimal pada satu set di tab Cetak Rapor.`,
      );
    }
    }
  }

  const siswaPerNama = new Map<string, SiswaImportNilai[]>();
  for (const siswa of siswaResult.results ?? []) {
    const kunci = normalisasiNamaImport(siswa.nama);
    const daftar = siswaPerNama.get(kunci) ?? [];
    daftar.push(siswa);
    siswaPerNama.set(kunci, daftar);
  }

  // Nama+kelas yang sama muncul lebih dari sekali di file: ambigu,
  // seluruh barisnya dilaporkan dan tidak ada yang disimpan.
  const hitungKunciFile = new Map<string, number>();
  for (const baris of barisInput) {
    const kunci = `${normalisasiNamaImport(baris.nama)}|${normalisasiKelasImport(baris.kelas_umum)}`;
    hitungKunciFile.set(kunci, (hitungKunciFile.get(kunci) ?? 0) + 1);
  }
  const duplikatPerKunci = new Map<
    string,
    { nama: string; kelas_umum: string; baris: number[] }
  >();

  const tidakDitemukan: Array<{
    baris: number;
    nama: string;
    kelas_umum: string;
    pesan: string;
  }> = [];
  const kelasBeda: Array<{
    baris: number;
    nama: string;
    kelas_umum: string;
    kelas_aplikasi: string;
  }> = [];
  const nilaiBermasalah: Array<{
    baris: number;
    nama: string;
    kelas_umum: string;
    kolom: string;
    nilai: string;
    pesan: string;
  }> = [];
  const fiqihDitahan: Array<{
    baris: number;
    nama: string;
    kelas_umum: string;
    nilai: string;
  }> = [];
  const siap: Array<{
    siswa_id: number;
    mapel_id: number;
    kelompok_id: number | null;
    nilai: number;
  }> = [];
  const jumlahPerMapel = new Map<number, number>();
  let siswaCocok = 0;
  let nilaiKosong = 0;

  for (const baris of barisInput) {
    const kunciFile = `${normalisasiNamaImport(baris.nama)}|${normalisasiKelasImport(baris.kelas_umum)}`;
    if ((hitungKunciFile.get(kunciFile) ?? 0) > 1) {
      const catatan = duplikatPerKunci.get(kunciFile) ?? {
        nama: baris.nama,
        kelas_umum: baris.kelas_umum,
        baris: [],
      };
      catatan.baris.push(baris.baris);
      duplikatPerKunci.set(kunciFile, catatan);
      continue;
    }
    const kandidat = siswaPerNama.get(normalisasiNamaImport(baris.nama)) ?? [];
    const aktif = kandidat.filter((siswa) => siswa.aktif === 1);
    const kelasFile = normalisasiKelasImport(baris.kelas_umum);
    const persis = aktif.filter(
      (siswa) =>
        kelasFile !== "" &&
        normalisasiKelasImport(siswa.kelas_umum_nama) === kelasFile,
    );
    if (persis.length > 1) {
      const catatan = duplikatPerKunci.get(kunciFile) ?? {
        nama: baris.nama,
        kelas_umum: baris.kelas_umum,
        baris: [],
      };
      catatan.baris.push(baris.baris);
      duplikatPerKunci.set(kunciFile, catatan);
      continue;
    }
    if (persis.length === 0) {
      if (aktif.length > 0) {
        kelasBeda.push({
          baris: baris.baris,
          nama: baris.nama,
          kelas_umum: baris.kelas_umum,
          kelas_aplikasi: [
            ...new Set(aktif.map((siswa) => siswa.kelas_umum_nama ?? "—")),
          ].join(", "),
        });
      } else {
        tidakDitemukan.push({
          baris: baris.baris,
          nama: baris.nama,
          kelas_umum: baris.kelas_umum,
          pesan:
            kandidat.length > 0
              ? "Nama ada di aplikasi tetapi siswanya tidak aktif."
              : "Nama tidak ditemukan di Data Siswa.",
        });
      }
      continue;
    }
    const siswa = persis[0];
    siswaCocok += 1;
    const barisFiqihJunior =
      normalisasiNamaImport(baris.jilid) === "FIQIH JUNIOR";
    for (const item of pemetaan) {
      // Baris Fiqih Junior pada kolom berpasangan JILID masuk mapel
      // Fiqih Junior; bila mapel itu belum dipetakan nilainya ditahan,
      // tidak pernah dimasukkan ke Amtsilaty. Baris lain (Akselerasi,
      // JILID 1-5, SAFINAH, kosong) tetap Amtsilaty seperti semula.
      const targetFiqih = item.ada_jilid && barisFiqihJunior;
      const targetMapelId = targetFiqih ? item.mapel_fiqih_id : item.mapel_id;
      const mentah = baris.nilai[item.kunci];
      const mentahKosong =
        mentah === null ||
        mentah === undefined ||
        (typeof mentah === "string" &&
          ["", "-", "–", "—"].includes(mentah.trim()));
      if (targetMapelId === null) {
        if (targetFiqih && !mentahKosong) {
          fiqihDitahan.push({
            baris: baris.baris,
            nama: baris.nama,
            kelas_umum: baris.kelas_umum,
            nilai: String(mentah).trim().slice(0, 40),
          });
        }
        continue;
      }
      if (mentahKosong) {
        nilaiKosong += 1;
        continue;
      }
      const teks =
        typeof mentah === "number" ? String(mentah) : String(mentah).trim();
      const angka = /^-?\d+([.,]\d+)?$/.test(teks)
        ? Number(teks.replace(",", "."))
        : NaN;
      if (!Number.isFinite(angka) || angka < 0 || angka > 100) {
        nilaiBermasalah.push({
          baris: baris.baris,
          nama: baris.nama,
          kelas_umum: baris.kelas_umum,
          kolom: targetFiqih ? `${item.label} (Fiqih Junior)` : item.label,
          nilai: teks.slice(0, 40),
          pesan: Number.isFinite(angka)
            ? "Nilai di luar 0–100."
            : "Nilai bukan angka.",
        });
        continue;
      }
      siap.push({
        siswa_id: siswa.id,
        mapel_id: targetMapelId,
        kelompok_id: siswa.kelas_id ?? null,
        nilai: bulatkanSatuDesimal(angka),
      });
      jumlahPerMapel.set(
        targetMapelId,
        (jumlahPerMapel.get(targetMapelId) ?? 0) + 1,
      );
    }
  }

  const duplikat = [...duplikatPerKunci.values()];
  return {
    periode,
    pakai_bobot: pengaturanRapor.pakai_bobot,
    peringatan,
    ringkasan: {
      baris_terbaca: barisInput.length,
      siswa_cocok: siswaCocok,
      nilai_akan_disimpan: siap.length,
      nilai_kosong_dilewati: nilaiKosong,
      tidak_ditemukan: tidakDitemukan.length,
      kelas_beda: kelasBeda.length,
      duplikat: duplikat.reduce((total, item) => total + item.baris.length, 0),
      nilai_bermasalah: nilaiBermasalah.length,
      fiqih_ditahan: fiqihDitahan.length,
    },
    per_mapel: pemetaan.flatMap((item) => {
      const hasil: Array<{
        kolom: string;
        mapel_id: number;
        mapel_nama: string;
        jumlah: number;
      }> = [];
      if (item.mapel_id !== null) {
        hasil.push({
          kolom: item.label,
          mapel_id: item.mapel_id,
          mapel_nama: mapelPerId.get(item.mapel_id)?.nama ?? "",
          jumlah: jumlahPerMapel.get(item.mapel_id) ?? 0,
        });
      }
      if (item.mapel_fiqih_id !== null) {
        hasil.push({
          kolom: `${item.label} (baris Fiqih Junior)`,
          mapel_id: item.mapel_fiqih_id,
          mapel_nama: mapelPerId.get(item.mapel_fiqih_id)?.nama ?? "",
          jumlah: jumlahPerMapel.get(item.mapel_fiqih_id) ?? 0,
        });
      }
      return hasil;
    }),
    tidak_ditemukan: tidakDitemukan,
    kelas_beda: kelasBeda,
    duplikat,
    nilai_bermasalah: nilaiBermasalah,
    fiqih_ditahan: fiqihDitahan,
    siap,
  };
}

async function tanganiImportNilaiRaporSementara(
  c: Context<{ Bindings: Env; Variables: Variables }>,
  eksekusi: boolean,
) {
  const body = await readJson(c);
  const kiriman = bacaKirimanImportNilai(body);
  if ("error" in kiriman) {
    return c.json({ ok: false, message: kiriman.error }, kiriman.status);
  }
  const hasil = await analisisImportNilaiRaporSementara(
    c.env.DB,
    kiriman.periode,
    kiriman.pemetaan,
    kiriman.baris,
  );
  if ("error" in hasil) {
    return c.json({ ok: false, message: hasil.error }, hasil.status);
  }
  const { siap, ...publik } = hasil;
  if (!eksekusi) {
    return c.json({ ok: true, ...publik });
  }
  // Hanya nilai_akhir yang ditulis/diperbarui; kolom lain (Harian,
  // Ujian, deskripsi, kelompok_id baris lama) tidak disentuh sama
  // sekali oleh ON CONFLICT ini. Baris baru memakai kelompok utama
  // siswa sebagai kelompok_id.
  const pernyataan = siap.map((item) =>
    c.env.DB.prepare(
      `INSERT INTO rapor_nilai
         (siswa_id, mapel_id, kelompok_id, tahun_ajaran, semester, nilai_akhir)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (siswa_id, mapel_id, tahun_ajaran, semester) DO UPDATE SET
         nilai_akhir = excluded.nilai_akhir,
         updated_at = datetime('now')`,
    ).bind(
      item.siswa_id,
      item.mapel_id,
      item.kelompok_id,
      kiriman.periode.tahun_ajaran,
      kiriman.periode.semester,
      item.nilai,
    ),
  );
  for (let i = 0; i < pernyataan.length; i += 100) {
    await c.env.DB.batch(pernyataan.slice(i, i + 100));
  }
  return c.json({
    ok: true,
    ...publik,
    tersimpan: siap.length,
    message: `${siap.length} nilai tersimpan untuk ${hasil.ringkasan.siswa_cocok} siswa pada periode ${kiriman.periode.tahun_ajaran} semester ${kiriman.periode.semester}. Nilai kosong dilewati dan nilai lama tidak dihapus.`,
  });
}

// Gerbang import sama dengan Input Nilai menu ini (saklar menu Rapor
// Sementara) ditambah saklar fitur import_excel; semua peran yang masuk
// boleh import, sama seperti menginput nilai manual.
app.post(
  "/api/rapor-sementara/import-nilai/pratinjau",
  requireAuth,
  requireMenuRaporSementara,
  requireRaporSiap(),
  requireFitur("import_excel", "import Excel"),
  (c) => tanganiImportNilaiRaporSementara(c, false),
);

app.post(
  "/api/rapor-sementara/import-nilai",
  requireAuth,
  requireMenuRaporSementara,
  requireRaporSiap(),
  requireFitur("import_excel", "import Excel"),
  (c) => tanganiImportNilaiRaporSementara(c, true),
);

app.all("/api/*", (c) =>
  c.json({ ok: false, message: "Alamat API tidak ditemukan." }, 404),
);

app.all("*", async (c) => c.env.ASSETS.fetch(c.req.raw));

export default app;
