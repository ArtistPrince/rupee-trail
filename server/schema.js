// Tables are made on first use. To change them later, add a new step to the end; never edit an old one.

/** For the whole app: who can sign in, and which space is theirs. A person without an email is the owner of payments from before there were accounts. */
export const SHARED_STEPS = [
  `
  create table diary.people (id uuid primary key, email text unique, pass text, space text not null unique, created_at timestamptz not null default now());
  create table diary.sessions (token_hash text primary key, person_id uuid not null references diary.people(id) on delete cascade, created_at timestamptz not null default now(), expires_at timestamptz not null, device text);
  create table diary.tries (id uuid primary key, kind text not null, who text not null, at timestamptz not null default now());
  create table diary.phone_keys (id uuid primary key, person_id uuid not null references diary.people(id) on delete cascade, key_hash text not null unique, name text not null, created_at timestamptz not null default now(), last_used_at timestamptz, received int not null default 0, saved int not null default 0);
  create table diary.settings (key text primary key, value jsonb not null);
  `,
  `create table diary.resets (person_id uuid primary key references diary.people(id) on delete cascade, code text not null, tries int not null default 0, expires_at timestamptz not null);`,
];

/** For each person, in their own space. Its sessions, login_tries and phone_keys are from before there were accounts and are no longer used. */
export const STEPS = [
  `
  create table settings (key text primary key, value jsonb not null);
  create table sessions (token_hash text primary key, created_at timestamptz not null default now(), expires_at timestamptz not null, device text);
  create table login_tries (id bigserial primary key, who text not null, at timestamptz not null default now());
  create table phone_keys (id uuid primary key, key_hash text not null unique, name text not null, created_at timestamptz not null default now(), last_used_at timestamptz, received int not null default 0, saved int not null default 0);
  create table accounts (
    id uuid primary key, bank text, last4 text, kind text not null default 'bank', name text, owner text, is_invest boolean not null default false,
    created_at timestamptz not null default now()
  );
  create table categories (id text primary key, name text not null, grp text not null, icon text not null, sort int not null default 0, hidden boolean not null default false);
  create table imports (id uuid primary key, name text not null, kind text not null, account_id uuid references accounts(id) on delete set null, first_date text, last_date text,
    added int not null default 0, joined int not null default 0, asked int not null default 0, repeated int not null default 0, created_at timestamptz not null default now());
  create table entries (
    id uuid primary key, direction text not null check (direction in ('in','out')), amount bigint not null check (amount > 0),
    date text not null, time text, account_id uuid references accounts(id) on delete set null,
    label text, label_by text, category_id text references categories(id) on delete set null, category_by text,
    payee text, vpa text, ref text, channel text, is_refund boolean not null default false, note text,
    pair_id uuid, status text not null default 'ok' check (status in ('ok','ask','removed')),
    created_at timestamptz not null default now(), updated_at timestamptz not null default now()
  );
  create index entries_date on entries (date);
  create index entries_amount on entries (amount, direction);
  create index entries_ref on entries (ref);
  create table facts (
    id uuid primary key, entry_id uuid not null references entries(id) on delete cascade, source text not null, import_id uuid references imports(id) on delete cascade,
    fingerprint text not null unique, date text not null, time text, time_approx boolean not null default false, amount bigint not null, direction text not null,
    ref text, balance bigint, bank text, last4 text, payee text, vpa text, narration text, created_at timestamptz not null default now()
  );
  create index facts_entry on facts (entry_id);
  create index facts_ref on facts (ref);
  create table asks (id uuid primary key, entry_id uuid not null references entries(id) on delete cascade, other_ids uuid[] not null, why text not null, created_at timestamptz not null default now());
  create table offsets (id uuid primary key, in_id uuid not null references entries(id) on delete cascade, out_id uuid not null references entries(id) on delete cascade,
    amount bigint not null check (amount > 0), made_by text not null default 'you', created_at timestamptz not null default now(), unique (in_id, out_id));
  create table rules (key text primary key, label text, category_id text references categories(id) on delete cascade, created_at timestamptz not null default now());
  create table dues (id uuid primary key, person text not null, amount bigint not null check (amount > 0), given_on text not null, due_on text, note text,
    entry_id uuid references entries(id) on delete cascade, status text not null default 'open' check (status in ('open','cleared','dropped')), cleared_on text, created_at timestamptz not null default now());
  create table due_payments (id uuid primary key, due_id uuid not null references dues(id) on delete cascade, entry_id uuid references entries(id) on delete cascade, amount bigint not null check (amount > 0), paid_on text not null, unique (due_id, entry_id));
  create table splits (id uuid primary key, name text not null, icon text not null default '🔁', category_id text references categories(id) on delete set null, start_month text not null, active boolean not null default true, created_at timestamptz not null default now());
  create table split_members (id uuid primary key, split_id uuid not null references splits(id) on delete cascade, name text not null, share bigint not null check (share > 0), keys text[] not null default '{}', sort int not null default 0, active boolean not null default true);
  create table split_payments (id uuid primary key, member_id uuid not null references split_members(id) on delete cascade, month text not null, entry_id uuid references entries(id) on delete cascade, amount bigint not null, made_by text not null default 'auto', unique (member_id, month));
  create table split_skips (member_id uuid not null references split_members(id) on delete cascade, entry_id uuid not null references entries(id) on delete cascade, primary key (member_id, entry_id));
  create table push_devices (endpoint text primary key, keys jsonb not null, device text, created_at timestamptz not null default now());
  create table sent (key text primary key, title text not null, body text not null, at timestamptz not null default now());
  create table closed_months (month text primary key, closed_at timestamptz not null default now());
  create table unread (id uuid primary key, text text not null, text_hash text not null unique, bank text, created_at timestamptz not null default now());
  `,
  // What you owe friends. A payment with a due_payment_id was set against what the same person owes you, and goes when that one goes.
  `
  create table owes (id uuid primary key, person text not null, amount bigint not null check (amount > 0), given_on text not null, due_on text, note text, created_at timestamptz not null default now());
  create table owe_payments (id uuid primary key, owe_id uuid not null references owes(id) on delete cascade, entry_id uuid references entries(id) on delete set null,
    due_payment_id uuid references due_payments(id) on delete cascade, amount bigint not null check (amount > 0), paid_on text not null, created_at timestamptz not null default now());
  create index owe_payments_owe on owe_payments (owe_id);
  `,
  // Money in that is not for this person's dues, so it is never suggested for them again. `person` is the name as personKey writes it.
  `create table due_skips (person text not null, entry_id uuid not null references entries(id) on delete cascade, primary key (person, entry_id));`,
  // The day of the month a shared bill starts on. Its months are periods from that day.
  `alter table splits add column start_day int not null default 1 check (start_day between 1 and 31);`,
  // Which payment paid a shared bill in each period. No entry means the person said there was none. `keys` is who a chosen payment went to, so the next one is recognised.
  `create table split_bills (split_id uuid not null references splits(id) on delete cascade, month text not null, entry_id uuid unique references entries(id) on delete cascade, made_by text not null default 'auto', primary key (split_id, month));
  alter table splits add column keys text[] not null default '{}';`,
  // Whether a bank message was pasted in by the person, or came from the phone by itself.
  `alter table facts add column pasted boolean not null default false;`,
  // One payment used to tick the months ahead too. Extra money is usually for what was owed before, so those ticks go.
  `delete from split_payments where entry_id is not null and month > to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM');`,
];
