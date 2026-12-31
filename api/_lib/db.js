import postgres from 'postgres';

const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
export const hasDb = Boolean(url);

// prepare: false, damit auch Transaction-Pooler (Neon, Supabase) funktionieren.
export const sql = hasDb ? postgres(url, { prepare: false, max: 3, idle_timeout: 20, onnotice: () => {} }) : null;

// Eigenes Schema: liegt damit auch bei Supabase nicht in der öffentlichen REST-API.
const SCHEMA = `
  create schema if not exists zam;
  create table if not exists zam.users (
    id uuid primary key default gen_random_uuid(),
    email text not null unique,
    name text,
    avatar bytea,
    avatar_type text,
    avatar_v int not null default 0,
    created_at timestamptz not null default now()
  );
  create table if not exists zam.codes (
    email text primary key,
    hash text not null,
    tries int not null default 0,
    expires_at timestamptz not null
  );
  create table if not exists zam.sessions (
    hash text primary key,
    user_id uuid not null references zam.users on delete cascade,
    expires_at timestamptz not null
  );
  create table if not exists zam.hits (
    key text primary key,
    n int not null,
    reset_at timestamptz not null
  );
  create table if not exists zam.groups (
    id uuid primary key default gen_random_uuid(),
    code text not null unique,
    data jsonb not null,
    created_at timestamptz not null default now()
  );
  create table if not exists zam.group_images (
    group_id uuid primary key references zam.groups on delete cascade,
    bytes bytea not null,
    type text not null
  );
  create table if not exists zam.receipts (
    group_id uuid not null references zam.groups on delete cascade,
    game_id text not null,
    v text not null,
    bytes bytea not null,
    type text not null,
    primary key (group_id, game_id)
  );
  create table if not exists zam.members (
    group_id uuid not null references zam.groups on delete cascade,
    user_id uuid not null references zam.users on delete cascade,
    primary key (group_id, user_id)
  );
  create index if not exists members_user on zam.members (user_id);
`;

let ready;
/** Legt die Tabellen beim ersten Aufruf einer Instanz an. Mehrfach ausführbar. */
export const migrate = () => (ready ??= sql.begin(async (tx) => {
  await tx`select pg_advisory_xact_lock(7262)`;
  await tx.unsafe(SCHEMA);
}).catch((e) => { ready = undefined; throw e; }));

/** Zählt Zugriffe je Schlüssel. false, wenn das Limit im Zeitfenster überschritten ist. */
export async function allow(key, limit, seconds) {
  const [row] = await sql`
    insert into zam.hits (key, n, reset_at) values (${key}, 1, now() + ${seconds} * interval '1 second')
    on conflict (key) do update set
      n = case when zam.hits.reset_at < now() then 1 else zam.hits.n + 1 end,
      reset_at = case when zam.hits.reset_at < now() then excluded.reset_at else zam.hits.reset_at end
    returning n`;
  return row.n <= limit;
}
