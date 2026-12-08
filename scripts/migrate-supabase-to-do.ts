/**
 * Additive Supabase -> Durable Object migration helper.
 *
 * This script is intentionally offline/manual: it is NOT run by the build,
 * by the deploy, or by any automated test. It reads credentials only from
 * the environment (names below) and never prints their values.
 *
 * Required environment variable NAMES:
 *   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, WORKER_URL, MIGRATION_ADMIN_TOKEN
 *
 * Usage (from this repo, after exporting those variables):
 *   bun scripts/migrate-supabase-to-do.ts
 *
 * Operator checklist: back up the Supabase tables first, run against a
 * staging Worker, verify counts with `GET /api/admin/migrate`, and only then
 * consider a production run. Existing DO rows are updated in place, so the
 * import is idempotent.
 */
import { createClient } from '@supabase/supabase-js';

const REQUIRED = [
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'WORKER_URL',
  'MIGRATION_ADMIN_TOKEN',
] as const;

for (const name of REQUIRED) {
  if (!process.env[name]) throw new Error(`Missing required environment variable: ${name}`);
}

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const BATCH = 500;

function parseJson(value: unknown, fallback: unknown) {
  if (typeof value === 'string') {
    try { return JSON.parse(value); } catch { return fallback; }
  }
  return value ?? fallback;
}

async function* rows(table: 'Users' | 'Boards') {
  let from = 0;
  for (;;) {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .order(table === 'Users' ? 'id' : 'key')
      .range(from, from + BATCH - 1);
    if (error) throw new Error(`Supabase read failed for ${table}: ${error.message}`);
    if (!data || !data.length) return;
    yield data;
    if (data.length < BATCH) return;
    from += BATCH;
  }
}

async function post(path: string, body: unknown) {
  const response = await fetch(`${process.env.WORKER_URL!.replace(/\/+$/, '')}${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: process.env.MIGRATION_ADMIN_TOKEN!,
    },
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Worker import failed with HTTP ${response.status}`);
  return payload;
}

let totalUsers = 0;
let totalBoards = 0;

for await (const batch of rows('Users')) {
  const users = batch.map((r: any) => ({
    id: String(r.id),
    email: String(r.email ?? ''),
    name: String(r.name ?? ''),
    image: String(r.image ?? ''),
    apiKey: String(r.apiKey ?? ''),
    verified: Boolean(r.verified ?? false),
  }));
  const result = await post('/api/admin/migrate', { users, boards: [] });
  totalUsers += result?.imported?.users ?? users.length;
}

for await (const batch of rows('Boards')) {
  const boards = batch.map((r: any) => ({
    key: String(r.key),
    name: String(r.name ?? ''),
    description: String(r.description ?? ''),
    files: parseJson(r.files, []),
    encrypt: Boolean(r.encrypt),
    autoVanish: Boolean(r.autoVanish),
    fork: parseJson(r.fork, null),
    createdAt: Number(r.createdAt ?? Date.now()),
    author: r.author == null ? null : String(r.author),
    madeBy: r.madeBy == null ? null : String(r.madeBy),
    views: Number(r.views ?? 0),
  }));
  const result = await post('/api/admin/migrate', { users: [], boards });
  totalBoards += result?.imported?.boards ?? boards.length;
}

// Counts only — never log credentials, API keys or row contents.
console.log(`Imported users: ${totalUsers}`);
console.log(`Imported boards: ${totalBoards}`);
