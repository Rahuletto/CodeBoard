import { DurableObject } from "cloudflare:workers";

interface SqlCursor { toArray(): Record<string, unknown>[]; }
interface SqlStorage { exec(query: string, ...args: unknown[]): SqlCursor; }
interface DurableObjectCtx { storage: { sql: SqlStorage }; }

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
}

export class CodeBoardStore extends DurableObject {
  private sql: SqlStorage;
  constructor(ctx: DurableObjectCtx, env?: unknown) {
    super(ctx as never, env as never);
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
      madeBy TEXT
    )`);
  }

  async getUserById(id: string): Promise<UserRow | null> {
    const rows = this.sql.exec("SELECT * FROM users WHERE id = ?", id).toArray();
    if (!rows.length) return null;
    return rowToUser(rows[0]);
  }
  async getUserByApiKey(apiKey: string): Promise<UserRow | null> {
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
      `INSERT INTO boards (key,name,description,files,encrypt,autoVanish,fork,createdAt,author,madeBy)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      b.key, b.name, b.description, JSON.stringify(b.files || []),
      b.encrypt ? 1 : 0, b.autoVanish ? 1 : 0,
      b.fork ? JSON.stringify(b.fork) : null,
      b.createdAt, b.author, b.madeBy
    );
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
  }
  async deleteBoard(key: string): Promise<void> {
    this.sql.exec("DELETE FROM boards WHERE key = ?", key);
  }
  async listBoardsByAuthor(author: string): Promise<BoardRow[]> {
    const rows = this.sql.exec("SELECT * FROM boards WHERE author = ?", author).toArray();
    return rows.map(rowToBoard);
  }
  async listBoardsByMadeBy(madeBy: string): Promise<BoardRow[]> {
    const rows = this.sql.exec("SELECT * FROM boards WHERE madeBy = ?", madeBy).toArray();
    return rows.map(rowToBoard);
  }
  async listAllBoardKeys(): Promise<string[]> {
    const rows = this.sql.exec("SELECT key, autoVanish, createdAt FROM boards").toArray();
    const keys: string[] = [];
    for (const r of rows) {
      if (r.autoVanish) {
        if (Number(r.createdAt) + 86400 * 1000 < Date.now()) {
          this.sql.exec("DELETE FROM boards WHERE key = ?", r.key);
          continue;
        }
      }
      keys.push(String(r.key));
    }
    return keys;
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
  };
}
