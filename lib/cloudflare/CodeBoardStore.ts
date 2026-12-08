import { DurableObject } from "cloudflare:workers";

interface SqlCursor { toArray(): Record<string, unknown>[]; }
interface SqlStorage {
  exec(query: string, ...args: unknown[]): SqlCursor;
}
interface DurableObjectStorage {
  sql: SqlStorage;
  getAlarm(): Promise<number | null>;
  setAlarm(time: number): Promise<void>;
}
interface DurableObjectCtx { storage: DurableObjectStorage; }

export interface UserRow {
  id: string;
  email: string;
  name: string;
  image: string;
  apiKey: string;
  verified: boolean;
}
export interface BoardRow {
  key: string;
  name: string;
  description: string;
  files: unknown[];
  encrypt: boolean;
  autoVanish: boolean;
  fork: { status: boolean; key: string; name: string } | null;
  createdAt: number;
  author: string | null;
  madeBy: string | null;
  views: number;
}

const AUTO_VANISH_MS = 86400 * 1000;
const ALARM_INTERVAL_MS = 15 * 60 * 1000;

export class CodeBoardStore extends DurableObject {
  private sql: SqlStorage;
  private storage: DurableObjectStorage;
  constructor(ctx: DurableObjectCtx, env?: unknown) {
    super(ctx as never, env as never);
    this.storage = ctx.storage;
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT,
      name TEXT,
      image TEXT,
      apiKey TEXT,
      verified INTEGER DEFAULT 0
    )`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS boards (
      key TEXT PRIMARY KEY,
      name TEXT,
      description TEXT,
      files TEXT,
      encrypt INTEGER DEFAULT 0,
      autoVanish INTEGER DEFAULT 0,
      fork TEXT,
      createdAt INTEGER,
      author TEXT,
      madeBy TEXT,
      views INTEGER DEFAULT 0
    )`);
    // Migration for DBs created before the views counter existed.
    const cols = this.sql
      .exec("PRAGMA table_info(boards)")
      .toArray()
      .map((r) => String(r.name));
    if (!cols.includes("views")) {
      this.sql.exec("ALTER TABLE boards ADD COLUMN views INTEGER DEFAULT 0");
    }
    this.sql.exec("CREATE INDEX IF NOT EXISTS idx_boards_author ON boards(author)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS idx_boards_madeBy ON boards(madeBy)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS idx_boards_createdAt ON boards(createdAt)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS idx_users_apiKey ON users(apiKey)");
    // Full-text search over board name/description/files (standalone FTS5,
    // manually synced on insert/update/delete below).
    this.sql.exec(
      `CREATE VIRTUAL TABLE IF NOT EXISTS boards_fts USING fts5(key UNINDEXED, name, description, files)`
    );
    this.backfillFtsIfNeeded();
    // Schedule periodic auto-vanish cleanup (also enforced on read paths).
    void this.ensureAlarm();
  }

  private async ensureAlarm(): Promise<void> {
    try {
      const existing = await this.storage.getAlarm();
      if (!existing) await this.storage.setAlarm(Date.now() + ALARM_INTERVAL_MS);
    } catch {
      // storage alarm API unavailable in some test doubles; read-path expiry still applies.
    }
  }

  async alarm(): Promise<void> {
    const cutoff = Date.now() - AUTO_VANISH_MS;
    const expired = this.sql
      .exec("SELECT key FROM boards WHERE autoVanish = 1 AND createdAt < ?", cutoff)
      .toArray();
    for (const r of expired) {
      this.sql.exec("DELETE FROM boards WHERE key = ?", r.key);
      this.sql.exec("DELETE FROM boards_fts WHERE key = ?", r.key);
    }
    try {
      await this.storage.setAlarm(Date.now() + ALARM_INTERVAL_MS);
    } catch {}
  }

  private ftsText(b: BoardRow): string {
    let filesText = "";
    try {
      filesText = (b.files || [])
        .map((f: unknown) => {
          const ff = f as { name?: string; value?: string };
          return `${ff?.name ?? ""} ${ff?.value ?? ""}`;
        })
        .join("\n");
    } catch {}
    return filesText;
  }

  private ftsUpsert(b: BoardRow): void {
    this.sql.exec("DELETE FROM boards_fts WHERE key = ?", b.key);
    this.sql.exec(
      "INSERT INTO boards_fts (key, name, description, files) VALUES (?,?,?,?)",
      b.key,
      b.name ?? "",
      b.description ?? "",
      this.ftsText(b)
    );
  }

  private backfillFtsIfNeeded(): void {
    try {
      const boardsCount = Number(this.sql.exec("SELECT COUNT(*) AS c FROM boards").toArray()[0]?.c ?? 0);
      const ftsCount = Number(this.sql.exec("SELECT COUNT(*) AS c FROM boards_fts").toArray()[0]?.c ?? 0);
      if (boardsCount === ftsCount) return;
      this.sql.exec("DELETE FROM boards_fts");
      const rows = this.sql.exec("SELECT * FROM boards").toArray();
      for (const r of rows) this.ftsUpsert(rowToBoard(r));
    } catch {}
  }

  async getUserById(id: string): Promise<UserRow | null> {
    const rows = this.sql.exec("SELECT * FROM users WHERE id = ?", id).toArray();
    if (!rows.length) return null;
    return rowToUser(rows[0]);
  }
  async getUserByApiKey(apiKey: string): Promise<UserRow | null> {
    if (!apiKey) return null;
    const rows = this.sql.exec("SELECT * FROM users WHERE apiKey = ?", apiKey).toArray();
    if (!rows.length) return null;
    return rowToUser(rows[0]);
  }
  async upsertUser(u: UserRow): Promise<void> {
    this.sql.exec(
      `INSERT INTO users (id,email,name,image,apiKey,verified) VALUES (?,?,?,?,?,?)
       ON CONFLICT(id) DO UPDATE SET email=excluded.email, name=excluded.name, image=excluded.image, apiKey=excluded.apiKey, verified=excluded.verified`,
      u.id, u.email, u.name, u.image, u.apiKey, u.verified ? 1 : 0
    );
  }
  async getBoard(key: string): Promise<BoardRow | null> {
    const rows = this.sql.exec("SELECT * FROM boards WHERE key = ?", key).toArray();
    if (!rows.length) return null;
    return rowToBoard(rows[0]);
  }
  async insertBoard(b: BoardRow): Promise<void> {
    this.sql.exec(
      `INSERT INTO boards (key,name,description,files,encrypt,autoVanish,fork,createdAt,author,madeBy,views)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      b.key, b.name, b.description, JSON.stringify(b.files || []),
      b.encrypt ? 1 : 0, b.autoVanish ? 1 : 0,
      b.fork ? JSON.stringify(b.fork) : null,
      b.createdAt, b.author, b.madeBy, b.views ?? 0
    );
    this.ftsUpsert(b);
  }
  async updateBoard(key: string, patch: Partial<BoardRow>): Promise<void> {
    const existing = await this.getBoard(key);
    if (!existing) return;
    const merged = { ...existing, ...patch };
    this.sql.exec(
      `UPDATE boards SET name=?, description=?, files=?, encrypt=?, autoVanish=?, fork=?, author=?, madeBy=? WHERE key=?`,
      merged.name, merged.description, JSON.stringify(merged.files || []),
      merged.encrypt ? 1 : 0, merged.autoVanish ? 1 : 0,
      merged.fork ? JSON.stringify(merged.fork) : null,
      merged.author, merged.madeBy, key
    );
    this.ftsUpsert(merged);
  }
  async deleteBoard(key: string): Promise<void> {
    this.sql.exec("DELETE FROM boards WHERE key = ?", key);
    this.sql.exec("DELETE FROM boards_fts WHERE key = ?", key);
  }
  // Views are serialized per-DO, so this increment is atomic without locks.
  async incrementView(key: string): Promise<void> {
    this.sql.exec("UPDATE boards SET views = COALESCE(views,0) + 1 WHERE key = ?", key);
  }
  // Read paths purge expired autoVanish boards and default to a bounded page
  // instead of LIMIT -1 (an unbounded drain of the Durable Object).
  async listBoardsByAuthor(author: string, limit?: number, offset?: number): Promise<BoardRow[]> {
    this.purgeExpired();
    const lim = limit && limit > 0 ? Math.floor(limit) : 100;
    const off = offset && offset > 0 ? Math.floor(offset) : 0;
    const rows = this.sql
      .exec("SELECT * FROM boards WHERE author = ? ORDER BY createdAt DESC LIMIT ? OFFSET ?", author, lim, off)
      .toArray();
    return rows.map(rowToBoard);
  }
  async listBoardsByMadeBy(madeBy: string, limit?: number, offset?: number): Promise<BoardRow[]> {
    this.purgeExpired();
    const lim = limit && limit > 0 ? Math.floor(limit) : 100;
    const off = offset && offset > 0 ? Math.floor(offset) : 0;
    const rows = this.sql
      .exec("SELECT * FROM boards WHERE madeBy = ? ORDER BY createdAt DESC LIMIT ? OFFSET ?", madeBy, lim, off)
      .toArray();
    return rows.map(rowToBoard);
  }
  private purgeExpired(): void {
    const cutoff = Date.now() - AUTO_VANISH_MS;
    const expired = this.sql
      .exec("SELECT key FROM boards WHERE autoVanish = 1 AND createdAt < ?", cutoff)
      .toArray();
    for (const r of expired) {
      this.sql.exec("DELETE FROM boards WHERE key = ?", r.key);
      this.sql.exec("DELETE FROM boards_fts WHERE key = ?", r.key);
    }
  }
  async listAllBoardKeys(): Promise<string[]> {
    this.purgeExpired();
    const rows = this.sql.exec("SELECT key FROM boards ORDER BY key").toArray();
    return rows.map((r) => String(r.key));
  }
  // Cursor pagination over board keys (keyset on `key`) for sitemap/mass-fetch.
  async listBoardKeysPage(
    limit: number,
    cursor?: string | null
  ): Promise<{ keys: string[]; nextCursor: string | null }> {
    this.purgeExpired();
    const lim = limit && limit > 0 ? Math.floor(limit) : 1000;
    const rows = cursor
      ? this.sql
          .exec("SELECT key FROM boards WHERE key > ? ORDER BY key LIMIT ?", cursor, lim + 1)
          .toArray()
      : this.sql.exec("SELECT key FROM boards ORDER BY key LIMIT ?", lim + 1).toArray();
    const keys = rows.slice(0, lim).map((r) => String(r.key));
    const nextCursor = rows.length > lim && keys.length ? keys[keys.length - 1] : null;
    return { keys, nextCursor };
  }
  async searchBoards(q: string, limit = 20, offset = 0): Promise<BoardRow[]> {
    const terms = (q || "")
      .replace(/["^]/g, " ")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 8);
    if (!terms.length) return [];
    const match = terms.map((t) => `"${t}"*`).join(" OR ");
    const lim = Math.min(Math.max(Math.floor(limit) || 20, 1), 100);
    const off = Math.max(Math.floor(offset) || 0, 0);
    const cutoff = Date.now() - AUTO_VANISH_MS;
    const rows = this.sql
      .exec(
        `SELECT b.* FROM boards_fts f JOIN boards b ON b.key = f.key
         WHERE boards_fts MATCH ? AND NOT (b.autoVanish = 1 AND b.createdAt < ?)
         ORDER BY rank LIMIT ? OFFSET ?`,
        match, cutoff, lim, off
      )
      .toArray();
    return rows.map(rowToBoard);
  }

  // Additive migration helpers. Used only by the secret-guarded admin route
  // during a one-off Supabase -> Durable Object import; normal app traffic
  // never calls them. Existing rows are updated in place, new rows inserted.
  async countRows(): Promise<{ users: number; boards: number }> {
    const users = Number(this.sql.exec("SELECT COUNT(*) AS c FROM users").toArray()[0]?.c ?? 0);
    const boards = Number(this.sql.exec("SELECT COUNT(*) AS c FROM boards").toArray()[0]?.c ?? 0);
    return { users, boards };
  }

  async importRows(users: UserRow[], boards: BoardRow[]): Promise<{ users: number; boards: number }> {
    let importedUsers = 0;
    let importedBoards = 0;
    for (const u of users || []) {
      if (!u || !u.id) continue;
      this.sql.exec(
        `INSERT INTO users (id,email,name,image,apiKey,verified) VALUES (?,?,?,?,?,?)
         ON CONFLICT(id) DO UPDATE SET email=excluded.email, name=excluded.name,
           image=excluded.image, apiKey=excluded.apiKey, verified=excluded.verified`,
        String(u.id), String(u.email ?? ""), String(u.name ?? ""), String(u.image ?? ""),
        String(u.apiKey ?? ""), u.verified ? 1 : 0
      );
      importedUsers += 1;
    }
    for (const b of boards || []) {
      if (!b || !b.key) continue;
      const row: BoardRow = {
        key: String(b.key),
        name: String(b.name ?? ""),
        description: String(b.description ?? ""),
        files: Array.isArray(b.files) ? b.files : [],
        encrypt: Boolean(b.encrypt),
        autoVanish: Boolean(b.autoVanish),
        fork: b.fork ?? null,
        createdAt: Number(b.createdAt ?? Date.now()),
        author: b.author ?? null,
        madeBy: b.madeBy ?? null,
        views: Number(b.views ?? 0),
      };
      this.sql.exec(
        `INSERT INTO boards (key,name,description,files,encrypt,autoVanish,fork,createdAt,author,madeBy,views)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(key) DO UPDATE SET name=excluded.name, description=excluded.description,
           files=excluded.files, encrypt=excluded.encrypt, autoVanish=excluded.autoVanish,
           fork=excluded.fork, createdAt=excluded.createdAt, author=excluded.author,
           madeBy=excluded.madeBy, views=excluded.views`,
        row.key, row.name, row.description, JSON.stringify(row.files),
        row.encrypt ? 1 : 0, row.autoVanish ? 1 : 0,
        row.fork ? JSON.stringify(row.fork) : null,
        row.createdAt, row.author, row.madeBy, row.views
      );
      this.ftsUpsert(row);
      importedBoards += 1;
    }
    return { users: importedUsers, boards: importedBoards };
  }
}

function rowToUser(r: Record<string, unknown>): UserRow {
  return {
    id: String(r.id),
    email: String(r.email ?? ""),
    name: String(r.name ?? ""),
    image: String(r.image ?? ""),
    apiKey: String(r.apiKey ?? ""),
    verified: Boolean(r.verified),
  };
}
function rowToBoard(r: Record<string, unknown>): BoardRow {
  let files: unknown[] = [];
  try { files = JSON.parse(String(r.files ?? "[]")); } catch { files = []; }
  let fork = null;
  try { if (r.fork) fork = JSON.parse(String(r.fork)); } catch { fork = null; }
  return {
    key: String(r.key),
    name: String(r.name ?? ""),
    description: String(r.description ?? ""),
    files,
    encrypt: Boolean(r.encrypt),
    autoVanish: Boolean(r.autoVanish),
    fork,
    createdAt: Number(r.createdAt ?? Date.now()),
    author: r.author == null ? null : String(r.author),
    madeBy: r.madeBy == null ? null : String(r.madeBy),
    views: Number(r.views ?? 0),
  };
}
