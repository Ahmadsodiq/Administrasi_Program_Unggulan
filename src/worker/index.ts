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

app.all("/api/*", (c) =>
  c.json({ ok: false, message: "Alamat API tidak ditemukan." }, 404),
);

app.all("*", async (c) => c.env.ASSETS.fetch(c.req.raw));

export default app;
