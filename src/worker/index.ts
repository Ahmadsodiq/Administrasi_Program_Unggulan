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
  "jadwal",
  "absensi",
  "nilai",
  "persuratan",
  "pengaturan",
] as const;

const FITUR_KEYS = ["import_excel", "export_excel", "cetak"] as const;

type MenuKey = (typeof MENU_KEYS)[number];
type FiturKey = (typeof FITUR_KEYS)[number];
type SaklarMenu = Record<MenuKey, boolean>;
type SaklarFitur = Record<FiturKey, boolean>;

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
  jadwal: true,
  absensi: true,
  nilai: true,
  persuratan: true,
  pengaturan: true,
};

const DEFAULT_SAKLAR_FITUR: SaklarFitur = {
  import_excel: true,
  export_excel: true,
  cetak: true,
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
    saklar: {
      menu: parseSaklarMenu(pengaturan.saklar_menu),
      fitur: parseSaklarFitur(pengaturan.saklar_fitur),
    },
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
  return c.json({
    ok: true,
    hitungan: {
      siswa: siswa?.jumlah ?? 0,
      ustadz: ustadz?.jumlah ?? 0,
      kelas: kelas?.jumlah ?? 0,
      mapel: mapel?.jumlah ?? 0,
      pengguna: pengguna?.jumlah ?? 0,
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
    saklar: {
      menu: parseSaklarMenu(pengaturan.saklar_menu),
      fitur: parseSaklarFitur(pengaturan.saklar_fitur),
    },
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
    saklar: {
      menu: parseSaklarMenu(pengaturan.saklar_menu),
      fitur: parseSaklarFitur(pengaturan.saklar_fitur),
    },
  });
});

app.put("/api/saklar", requireAuth, requireRole("admin"), async (c) => {
  const body = await readJson(c);
  const menuInput = body?.menu;
  const fiturInput = body?.fitur;
  if (!menuInput || typeof menuInput !== "object" || !fiturInput || typeof fiturInput !== "object") {
    return c.json({ ok: false, message: "Data saklar tidak lengkap." }, 400);
  }
  const menu = { ...DEFAULT_SAKLAR_MENU };
  for (const key of MENU_KEYS) {
    if (typeof menuInput[key] !== "boolean") {
      return c.json({ ok: false, message: `Saklar menu ${key} tidak valid.` }, 400);
    }
    menu[key] = menuInput[key];
  }
  const fitur = { ...DEFAULT_SAKLAR_FITUR };
  for (const key of FITUR_KEYS) {
    if (typeof fiturInput[key] !== "boolean") {
      return c.json({ ok: false, message: `Saklar fitur ${key} tidak valid.` }, 400);
    }
    fitur[key] = fiturInput[key];
  }
  menu.dashboard = true;
  menu.pengaturan = true;
  await upsertPengaturan(c.env.DB, "saklar_menu", JSON.stringify(menu));
  await upsertPengaturan(c.env.DB, "saklar_fitur", JSON.stringify(fitur));
  return c.json({
    ok: true,
    saklar: { menu, fitur },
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
};

type MapelRow = {
  id: number;
  nama: string;
  kode: string | null;
  aktif: number;
  jumlah_ustadz?: number;
};

function kelasPublik(row: KelasRow) {
  return {
    id: row.id,
    nama: row.nama,
    tingkat: row.tingkat,
    wali_kelas: row.wali_kelas,
    aktif: row.aktif === 1,
    jumlah_siswa: row.jumlah_siswa ?? 0,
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
  return c.json({ ok: true, kelas: (result.results ?? []).map(kelasPublik) });
});

async function simpanKelas(
  c: Context<{ Bindings: Env; Variables: Variables }>,
  id: number | null,
) {
  const body = await readJson(c);
  const nama = teksWajib(body?.nama, 80);
  if (nama.length < 2) {
    return c.json({ ok: false, message: "Nama kelas/kelompok minimal 2 karakter." }, 400);
  }
  const duplikat = await c.env.DB.prepare(
    "SELECT id FROM kelas WHERE nama = ? COLLATE NOCASE AND (? IS NULL OR id <> ?)",
  )
    .bind(nama, id, id)
    .first<{ id: number }>();
  if (duplikat) {
    return c.json(
      { ok: false, message: `Kelas/kelompok "${nama}" sudah ada.` },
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
    if (!ada) return c.json({ ok: false, message: "Kelas/kelompok tidak ditemukan." }, 404);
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

app.post("/api/kelas", requireAuth, requireRole(...PERAN_TULIS), (c) => simpanKelas(c, null));

app.put("/api/kelas/:id", requireAuth, requireRole(...PERAN_TULIS), (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id < 1) {
    return c.json({ ok: false, message: "ID kelas tidak valid." }, 400);
  }
  return simpanKelas(c, id);
});

app.delete("/api/kelas/:id", requireAuth, requireRole(...PERAN_TULIS), async (c) => {
  const id = Number(c.req.param("id"));
  const ada = await c.env.DB.prepare("SELECT id, nama FROM kelas WHERE id = ?")
    .bind(id)
    .first<{ id: number; nama: string }>();
  if (!ada) return c.json({ ok: false, message: "Kelas/kelompok tidak ditemukan." }, 404);
  await c.env.DB.prepare("UPDATE siswa SET kelas_id = NULL WHERE kelas_id = ?")
    .bind(id)
    .run();
  await c.env.DB.prepare("DELETE FROM kelas WHERE id = ?").bind(id).run();
  return c.json({
    ok: true,
    message: `Kelas/kelompok "${ada.nama}" dihapus. Siswa di dalamnya kini belum berkelas.`,
  });
});

// ===== Anggota kelas: centang masuk-keluar =====

const MAKS_ANGGOTA_KELAS = 1000;

type SiswaAnggotaRow = {
  id: number;
  nis: string | null;
  nisn: string | null;
  nama: string;
  jenis_kelamin: string | null;
  kelas_id: number | null;
  kelas_nama: string | null;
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
  async (c) => {
    const kelasId = Number(c.req.param("id"));
    const kelas = await ambilKelasAtau404(c, kelasId);
    if (!kelas) {
      return c.json({ ok: false, message: "Kelas/kelompok tidak ditemukan." }, 404);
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
    const [daftar, anggota] = await Promise.all([
      c.env.DB.prepare(
        `SELECT s.id, s.nis, s.nisn, s.nama, s.jenis_kelamin, s.kelas_id,
                k.nama AS kelas_nama, s.aktif
         FROM siswa s LEFT JOIN kelas k ON k.id = s.kelas_id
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
    const siswa = (daftar.results ?? []).map((row) => ({
      id: row.id,
      nis: row.nis,
      nisn: row.nisn,
      nama: row.nama,
      jenis_kelamin: row.jenis_kelamin,
      kelas_id: row.kelas_id,
      kelas_nama: row.kelas_nama,
      aktif: row.aktif === 1,
      anggota: row.kelas_id === kelasId,
    }));
    return c.json({
      ok: true,
      kelas: { id: kelas.id, nama: kelas.nama, aktif: kelas.aktif === 1 },
      siswa,
      anggota_ids: (anggota.results ?? []).map((row) => row.id),
      total: siswa.length,
    });
  },
);

app.put(
  "/api/kelas/:id/anggota",
  requireAuth,
  requireRole(...PERAN_TULIS),
  async (c) => {
    const kelasId = Number(c.req.param("id"));
    const kelas = await ambilKelasAtau404(c, kelasId);
    if (!kelas) {
      return c.json({ ok: false, message: "Kelas/kelompok tidak ditemukan." }, 404);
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
    await c.env.DB.batch(pernyataan);

    const ringkas: string[] = [];
    if (masuk > 0) ringkas.push(`${masuk} siswa masuk`);
    if (pindah > 0) ringkas.push(`${pindah} siswa pindah dari kelas lain`);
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
          ? `Anggota "${kelas.nama}" disimpan: ${ringkas.join(", ")}. Sekarang ${terpilih.length} siswa.`
          : `Anggota "${kelas.nama}" tidak berubah (${terpilih.length} siswa).`,
    });
  },
);

app.get("/api/mapel", requireAuth, requireRole(...PERAN_TULIS), async (c) => {
  const cari = (c.req.query("cari") ?? "").trim();
  const where = [saringAktif(c, "m")];
  const bind: unknown[] = [];
  if (cari) {
    where.push("(m.nama LIKE ? OR m.kode LIKE ?)");
    const pola = `%${cari}%`;
    bind.push(pola, pola);
  }
  const result = await c.env.DB.prepare(
    `SELECT m.*, (SELECT COUNT(*) FROM ustadz u WHERE u.mapel_id = m.id AND u.aktif = 1) AS jumlah_ustadz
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
    `SELECT m.*, (SELECT COUNT(*) FROM ustadz u WHERE u.mapel_id = m.id AND u.aktif = 1) AS jumlah_ustadz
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

app.post("/api/mapel", requireAuth, requireRole(...PERAN_TULIS), (c) => simpanMapel(c, null));

app.put("/api/mapel/:id", requireAuth, requireRole(...PERAN_TULIS), (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id < 1) {
    return c.json({ ok: false, message: "ID mapel tidak valid." }, 400);
  }
  return simpanMapel(c, id);
});

app.delete("/api/mapel/:id", requireAuth, requireRole(...PERAN_TULIS), async (c) => {
  const id = Number(c.req.param("id"));
  const ada = await c.env.DB.prepare("SELECT id, nama FROM mapel WHERE id = ?")
    .bind(id)
    .first<{ id: number; nama: string }>();
  if (!ada) return c.json({ ok: false, message: "Mapel/program tidak ditemukan." }, 404);
  await c.env.DB.prepare("UPDATE ustadz SET mapel_id = NULL WHERE mapel_id = ?")
    .bind(id)
    .run();
  await c.env.DB.prepare("DELETE FROM mapel WHERE id = ?").bind(id).run();
  return c.json({
    ok: true,
    message: `Mapel/program "${ada.nama}" dihapus. Ustadz pengampunya kini belum bermapel.`,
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

function siswaPublik(row: SiswaRow) {
  return { ...row, aktif: row.aktif === 1 };
}

function ustadzPublik(row: UstadzRow) {
  return { ...row, aktif: row.aktif === 1 };
}

const PILIH_SISWA = `SELECT s.id, s.nis, s.nisn, s.nama, s.jenis_kelamin, s.kelas_id,
  k.nama AS kelas_nama, s.tempat_lahir, s.tanggal_lahir, s.nama_orang_tua,
  s.no_hp_orang_tua, s.alamat, s.tahun_ajaran, s.aktif
  FROM siswa s LEFT JOIN kelas k ON k.id = s.kelas_id`;

const PILIH_USTADZ = `SELECT u.id, u.nama, u.nip_nuptk, u.jenis_kelamin, u.no_hp,
  u.email, u.mapel_id, m.nama AS mapel_nama, u.aktif
  FROM ustadz u LEFT JOIN mapel m ON m.id = u.mapel_id`;

function saringSiswa(c: Context) {
  const cari = (c.req.query("cari") ?? "").trim();
  const kelasId = c.req.query("kelas_id");
  const where = [saringAktif(c, "s")];
  const bind: unknown[] = [];
  if (cari) {
    where.push("(s.nama LIKE ? OR s.nis LIKE ? OR s.nisn LIKE ?)");
    const pola = `%${cari}%`;
    bind.push(pola, pola, pola);
  }
  if (kelasId === "tanpa") {
    where.push("s.kelas_id IS NULL");
  } else if (kelasId && Number.isInteger(Number(kelasId))) {
    where.push("s.kelas_id = ?");
    bind.push(Number(kelasId));
  }
  return { where: where.join(" AND "), bind };
}

function saringUstadz(c: Context) {
  const cari = (c.req.query("cari") ?? "").trim();
  const mapelId = c.req.query("mapel_id");
  const where = [saringAktif(c, "u")];
  const bind: unknown[] = [];
  if (cari) {
    where.push("(u.nama LIKE ? OR u.nip_nuptk LIKE ? OR u.email LIKE ? OR m.nama LIKE ?)");
    const pola = `%${cari}%`;
    bind.push(pola, pola, pola, pola);
  }
  if (mapelId === "tanpa") {
    where.push("u.mapel_id IS NULL");
  } else if (mapelId && Number.isInteger(Number(mapelId))) {
    where.push("u.mapel_id = ?");
    bind.push(Number(mapelId));
  }
  return { where: where.join(" AND "), bind };
}

app.get("/api/siswa", requireAuth, async (c) => {
  const { where, bind } = saringSiswa(c);
  const { halaman, perHalaman, offset } = paginasi(c);
  const totalRow = await c.env.DB.prepare(
    `SELECT COUNT(*) AS jumlah FROM siswa s LEFT JOIN kelas k ON k.id = s.kelas_id WHERE ${where}`,
  )
    .bind(...bind)
    .first<{ jumlah: number }>();
  const result = await c.env.DB.prepare(
    `${PILIH_SISWA} WHERE ${where}
     ORDER BY s.aktif DESC, k.nama COLLATE NOCASE, s.nama COLLATE NOCASE
     LIMIT ? OFFSET ?`,
  )
    .bind(...bind, perHalaman, offset)
    .all<SiswaRow>();
  return c.json({
    ok: true,
    siswa: (result.results ?? []).map(siswaPublik),
    paginasi: hasilPaginasi(totalRow?.jumlah ?? 0, halaman, perHalaman),
  });
});

async function daftarSiswaSemua(c: Context<{ Bindings: Env; Variables: Variables }>) {
  const { where, bind } = saringSiswa(c);
  const result = await c.env.DB.prepare(
    `${PILIH_SISWA} WHERE ${where}
     ORDER BY s.aktif DESC, k.nama COLLATE NOCASE, s.nama COLLATE NOCASE LIMIT 5000`,
  )
    .bind(...bind)
    .all<SiswaRow>();
  return (result.results ?? []).map(siswaPublik);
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
  const kelasId = idOpsional(body?.kelas_id);
  if (kelasId === undefined) return { error: "Pilihan kelas/kelompok tidak valid." };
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
): Promise<string | null> {
  if (input.kelas_id !== null) {
    const kelas = await db
      .prepare("SELECT id FROM kelas WHERE id = ?")
      .bind(input.kelas_id)
      .first<{ id: number }>();
    if (!kelas) return "Kelas/kelompok yang dipilih tidak ditemukan.";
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
): D1PreparedStatement {
  const nilai = [
    input.nis,
    input.nisn,
    input.nama,
    input.jenis_kelamin,
    input.kelas_id,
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
        `INSERT INTO siswa (nis, nisn, nama, jenis_kelamin, kelas_id, tempat_lahir,
          tanggal_lahir, nama_orang_tua, no_hp_orang_tua, alamat, tahun_ajaran, aktif)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(...nilai);
  }
  return db
    .prepare(
      `UPDATE siswa SET nis = ?, nisn = ?, nama = ?, jenis_kelamin = ?, kelas_id = ?,
        tempat_lahir = ?, tanggal_lahir = ?, nama_orang_tua = ?, no_hp_orang_tua = ?,
        alamat = ?, tahun_ajaran = ?, aktif = ?, updated_at = datetime('now')
       WHERE id = ?`,
    )
    .bind(...nilai, id);
}

async function tulisSiswa(
  db: D1Database,
  input: SiswaInput,
  id: number | null,
): Promise<number> {
  const result = await pernyataanTulisSiswa(db, input, id).run();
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
  const masalah = await periksaSiswa(c.env.DB, input, id);
  if (masalah) return c.json({ ok: false, message: masalah }, 409);
  const siswaId = await tulisSiswa(c.env.DB, input, id);
  const row = await c.env.DB.prepare(`${PILIH_SISWA} WHERE s.id = ?`)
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
  await c.env.DB.prepare("DELETE FROM siswa WHERE id = ?").bind(id).run();
  return c.json({ ok: true, message: `Data siswa "${ada.nama}" dihapus.` });
});

app.get("/api/ustadz", requireAuth, requireRole(...PERAN_TULIS), async (c) => {
  const { where, bind } = saringUstadz(c);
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
  return c.json({
    ok: true,
    ustadz: (result.results ?? []).map(ustadzPublik),
    paginasi: hasilPaginasi(totalRow?.jumlah ?? 0, halaman, perHalaman),
  });
});

async function daftarUstadzSemua(c: Context<{ Bindings: Env; Variables: Variables }>) {
  const { where, bind } = saringUstadz(c);
  const result = await c.env.DB.prepare(
    `${PILIH_USTADZ} WHERE ${where}
     ORDER BY u.aktif DESC, u.nama COLLATE NOCASE LIMIT 5000`,
  )
    .bind(...bind)
    .all<UstadzRow>();
  return (result.results ?? []).map(ustadzPublik);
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
  mapel_id: number | null;
  aktif: boolean;
};

function bacaUstadzInput(body: JsonBody | null): { input?: UstadzInput; error?: string } {
  const nama = teksWajib(body?.nama, 120);
  if (nama.length < 2) return { error: "Nama ustadz/guru wajib diisi (minimal 2 karakter)." };
  const jenisKelamin = jenisKelaminDari(body?.jenis_kelamin);
  if (jenisKelamin === undefined) {
    return { error: "Jenis kelamin harus L (laki-laki) atau P (perempuan)." };
  }
  const mapelId = idOpsional(body?.mapel_id);
  if (mapelId === undefined) return { error: "Pilihan mapel/program tidak valid." };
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
      mapel_id: mapelId,
      aktif: aktifDari(body?.aktif),
    },
  };
}

async function periksaUstadz(
  db: D1Database,
  input: UstadzInput,
  kecualiId: number | null,
): Promise<string | null> {
  if (input.mapel_id !== null) {
    const mapel = await db
      .prepare("SELECT id FROM mapel WHERE id = ?")
      .bind(input.mapel_id)
      .first<{ id: number }>();
    if (!mapel) return "Mapel/program yang dipilih tidak ditemukan.";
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
    input.mapel_id,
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
): Promise<number> {
  const result = await pernyataanTulisUstadz(db, input, id).run();
  return id ?? Number(result.meta.last_row_id);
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
  const masalah = await periksaUstadz(c.env.DB, input, id);
  if (masalah) return c.json({ ok: false, message: masalah }, 409);
  const ustadzId = await tulisUstadz(c.env.DB, input, id);
  const row = await c.env.DB.prepare(`${PILIH_USTADZ} WHERE u.id = ?`)
    .bind(ustadzId)
    .first<UstadzRow>();
  return c.json(
    {
      ok: true,
      ustadz: row ? ustadzPublik(row) : null,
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
  await c.env.DB.prepare("DELETE FROM ustadz WHERE id = ?").bind(id).run();
  return c.json({ ok: true, message: `Data ustadz "${ada.nama}" dihapus.` });
});

const KOLOM_TEMPLATE = {
  siswa: [
    "NIS",
    "NISN",
    "Nama Siswa",
    "Jenis Kelamin",
    "Kelas/Kelompok",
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
  const kelasRows = await db
    .prepare("SELECT id, nama FROM kelas")
    .all<{ id: number; nama: string }>();
  const kelasByNama = new Map(
    (kelasRows.results ?? []).map((row) => [row.nama.trim().toLowerCase(), row.id]),
  );
  const kelasIds = new Set((kelasRows.results ?? []).map((row) => row.id));
  // Ambil semua siswa yang sudah ada sekali jalan. Query per baris (NIS, NISN,
  // lalu pemeriksaan duplikat) membuat import ratusan baris menabrak batas
  // query D1 per permintaan Worker (50 di paket gratis) dan gagal total.
  const siswaRows = await db
    .prepare("SELECT id, nis, nisn, nama FROM siswa")
    .all<{ id: number; nis: string | null; nisn: string | null; nama: string }>();
  const siswaByNis = new Map<string, { id: number; nama: string }>();
  const siswaByNisn = new Map<string, { id: number; nama: string }>();
  for (const row of siswaRows.results ?? []) {
    if (row.nis) siswaByNis.set(row.nis, row);
    if (row.nisn) siswaByNisn.set(row.nisn, row);
  }
  const nisDiFile = new Map<string, number>();
  const nisnDiFile = new Map<string, number>();
  const hasil: Array<HasilBaris & { input?: SiswaInput; existingId?: number }> = [];

  for (const [index, row] of rows.entries()) {
    const baris = Number(row.baris) || index + 2;
    const namaTampil = teksWajib(row.nama, 120) || "(tanpa nama)";
    const kelasNama = teksWajib(row.kelas_nama, 80);
    let kelasId: unknown = row.kelas_id;
    if (kelasNama) {
      const ditemukan = kelasByNama.get(kelasNama.toLowerCase());
      if (!ditemukan) {
        hasil.push({
          baris,
          nama: namaTampil,
          status: "bermasalah",
          pesan: `Kelas/kelompok "${kelasNama}" belum ada di menu Master. Buat dulu kelasnya atau kosongkan kolom ini.`,
        });
        continue;
      }
      kelasId = ditemukan;
    }
    const { input, error } = bacaSiswaInput({ ...row, kelas_id: kelasId });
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
      masalah = "Kelas/kelompok yang dipilih tidak ditemukan.";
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
    hasil.push({
      baris,
      nama: input.nama,
      status: existingId ? "perbarui" : "baru",
      pesan: existingId
        ? "Data siswa yang sudah ada akan diperbarui."
        : "Siswa baru akan ditambahkan.",
      input,
      existingId,
    });
  }
  return hasil;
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
    const hasil = await nilaiImportSiswa(c.env.DB, rows);
    return c.json({
      ok: true,
      ringkasan: ringkasanImport(hasil),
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
    const hasil = await nilaiImportSiswa(c.env.DB, rows);
    let ditambah = 0;
    let diperbarui = 0;
    // Tulis dengan batch (satu batch = satu query terhadap batas D1),
    // bukan satu query per siswa.
    const pernyataan: D1PreparedStatement[] = [];
    for (const item of hasil) {
      if (item.status === "bermasalah" || !item.input) continue;
      pernyataan.push(pernyataanTulisSiswa(c.env.DB, item.input, item.existingId ?? null));
      if (item.existingId) diperbarui += 1;
      else ditambah += 1;
    }
    for (let i = 0; i < pernyataan.length; i += 100) {
      await c.env.DB.batch(pernyataan.slice(i, i + 100));
    }
    const gagal = hasil.filter((h) => h.status === "bermasalah");
    return c.json({
      ok: true,
      ringkasan: { total: hasil.length, ditambah, diperbarui, gagal: gagal.length },
      baris_gagal: gagal.map(({ baris, nama, pesan }) => ({ baris, nama, pesan })),
      message: `Import selesai: ${ditambah} siswa ditambah, ${diperbarui} diperbarui, ${gagal.length} gagal.`,
    });
  },
);

async function nilaiImportUstadz(db: D1Database, rows: JsonBody[]) {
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
    .prepare("SELECT id, nama, nip_nuptk FROM ustadz")
    .all<{ id: number; nama: string; nip_nuptk: string | null }>();
  const ustadzByNip = new Map<string, { id: number; nama: string }>();
  const ustadzByNama = new Map<string, { id: number; nama: string }>();
  for (const row of ustadzRows.results ?? []) {
    if (row.nip_nuptk) ustadzByNip.set(row.nip_nuptk, row);
    const kunciNama = row.nama.trim().toLowerCase();
    if (!ustadzByNama.has(kunciNama)) ustadzByNama.set(kunciNama, row);
  }
  const nipDiFile = new Map<string, number>();
  const hasil: Array<HasilBaris & { input?: UstadzInput; existingId?: number }> = [];

  for (const [index, row] of rows.entries()) {
    const baris = Number(row.baris) || index + 2;
    const namaTampil = teksWajib(row.nama, 120) || "(tanpa nama)";
    const mapelNama = teksWajib(row.mapel_nama, 100);
    let mapelId: unknown = row.mapel_id;
    if (mapelNama) {
      const ditemukan = mapelByNama.get(mapelNama.toLowerCase());
      if (!ditemukan) {
        hasil.push({
          baris,
          nama: namaTampil,
          status: "bermasalah",
          pesan: `Mapel/program "${mapelNama}" belum ada di menu Master. Buat dulu mapelnya atau kosongkan kolom ini.`,
        });
        continue;
      }
      mapelId = ditemukan;
    }
    const { input, error } = bacaUstadzInput({ ...row, mapel_id: mapelId });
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
    if (input.mapel_id !== null && !mapelIds.has(input.mapel_id)) {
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
  return hasil;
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
    const hasil = await nilaiImportUstadz(c.env.DB, rows);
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
    const hasil = await nilaiImportUstadz(c.env.DB, rows);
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
    const gagal = hasil.filter((h) => h.status === "bermasalah");
    return c.json({
      ok: true,
      ringkasan: { total: hasil.length, ditambah, diperbarui, gagal: gagal.length },
      baris_gagal: gagal.map(({ baris, nama, pesan }) => ({ baris, nama, pesan })),
      message: `Import selesai: ${ditambah} ustadz ditambah, ${diperbarui} diperbarui, ${gagal.length} gagal.`,
    });
  },
);

app.all("/api/*", (c) =>
  c.json({ ok: false, message: "Alamat API tidak ditemukan." }, 404),
);

app.all("*", async (c) => c.env.ASSETS.fetch(c.req.raw));

export default app;
