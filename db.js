// Работа с PostgreSQL: схема, брони, справочники участников и команд, пользователи и сессии.
'use strict';

const crypto = require('node:crypto');
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
  max: 10,
});

const SESSION_DAYS = 365;

// ============ Схема ============
// Справочники people и teams пополняются при каждом сохранении брони и при входе через Telegram,
// поэтому подсказки в форме читаются из них напрямую, без distinct по истории броней.
const SCHEMA = `
create table if not exists users (
  id            bigint primary key,              -- id пользователя Telegram
  first_name    text not null default '',
  last_name     text not null default '',
  username      text not null default '',
  team_id       int,
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now()
);

create table if not exists sessions (
  token_hash  text primary key,
  user_id     bigint not null references users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);
create index if not exists sessions_user on sessions(user_id);

create table if not exists teams (
  id            serial primary key,
  name          text not null,
  use_count     int not null default 0,
  last_used_at  timestamptz,
  created_at    timestamptz not null default now()
);
create unique index if not exists teams_name_key on teams (lower(name));

create table if not exists people (
  id            serial primary key,
  name          text not null default '',
  email         text not null default '',        -- email или @username
  tg_user_id    bigint unique references users(id) on delete set null,
  key           text not null unique,            -- ключ уникальности: tg:<id>, e:<email>, n:<имя>
  use_count     int not null default 0,
  last_used_at  timestamptz,
  created_at    timestamptz not null default now()
);

create table if not exists bookings (
  id           text primary key,
  title        text not null,
  day          date not null,
  start_min    int not null check (start_min >= 0 and start_min < 1440),
  end_min      int not null check (end_min > start_min and end_min <= 1440),
  description  text not null default '',
  links        jsonb not null default '[]',
  color        text not null default 'peacock',
  author_id    int references people(id) on delete set null,
  team_id      int references teams(id) on delete set null,
  created_by   bigint references users(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists bookings_day on bookings(day);

create table if not exists booking_participants (
  booking_id  text not null references bookings(id) on delete cascade,
  person_id   int not null references people(id) on delete cascade,
  pos         int not null,
  primary key (booking_id, person_id)
);

-- имя, которое человек выбрал при первом входе (пусто — как в Telegram)
alter table users add column if not exists display_name text not null default '';
alter table users add column if not exists name_confirmed boolean not null default false;
-- присылать ли сообщения бота о новых встречах
alter table users add column if not exists notify boolean not null default true;

do $$ begin
  alter table users add constraint users_team_fk foreign key (team_id) references teams(id) on delete set null;
exception when duplicate_object then null; end $$;
`;

async function migrate() {
  await pool.query(SCHEMA);
}

async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const res = await fn(client);
    await client.query('commit');
    return res;
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

// ============ Справочники ============
// Находит человека в справочнике или добавляет нового. Совпадение — по id, затем по email/@username, затем по имени.
async function resolvePerson(c, p) {
  const name = (p.name || '').trim(), email = (p.email || '').trim();
  if (Number.isInteger(p.id)) {
    const r = await c.query('select id from people where id = $1', [p.id]);
    if (r.rows[0]) return r.rows[0].id;
  }
  if (email) {
    const r = await c.query('select id from people where lower(email) = lower($1) order by id limit 1', [email]);
    if (r.rows[0]) {
      if (name) await c.query(`update people set name = $2 where id = $1 and name = ''`, [r.rows[0].id, name]);
      return r.rows[0].id;
    }
  } else if (name) {
    const r = await c.query(`select id from people where email = '' and lower(name) = lower($1) order by id limit 1`, [name]);
    if (r.rows[0]) return r.rows[0].id;
  } else return null;
  const key = email ? 'e:' + email.toLowerCase() : 'n:' + name.toLowerCase();
  const r = await c.query(
    `insert into people (name, email, key) values ($1, $2, $3)
     on conflict (key) do update set name = case when people.name = '' then excluded.name else people.name end
     returning id`, [name, email, key]);
  return r.rows[0].id;
}

async function resolveTeam(c, name) {
  name = (name || '').trim();
  if (!name) return null;
  const r = await c.query(
    `insert into teams (name) values ($1)
     on conflict (lower(name)) do update set name = teams.name
     returning id`, [name]);
  return r.rows[0].id;
}

async function directory() {
  const [people, teams] = await Promise.all([
    pool.query(`
      select p.id, p.name, p.email, p.tg_user_id is not null as tg, coalesce(t.name, '') as team
      from people p
      left join users u on u.id = p.tg_user_id
      left join teams t on t.id = u.team_id
      order by p.use_count desc, p.last_used_at desc nulls last, p.name`),
    pool.query('select id, name from teams order by use_count desc, last_used_at desc nulls last, name'),
  ]);
  return { people: people.rows, teams: teams.rows };
}

// ============ Брони ============
const BOOKING_SELECT = `
  select b.id, b.title, to_char(b.day, 'YYYY-MM-DD') as date, b.start_min, b.end_min,
         b.description, b.links, b.color,
         extract(epoch from b.created_at) * 1000 as created_at,
         extract(epoch from b.updated_at) * 1000 as updated_at,
         a.id as author_id, a.name as author_name, a.email as author_email,
         coalesce(t.name, '') as team,
         u.id as cb_id, u.first_name as cb_first, u.last_name as cb_last, u.display_name as cb_shown,
         coalesce((
           select json_agg(json_build_object('id', p.id, 'name', p.name, 'email', p.email) order by bp.pos)
           from booking_participants bp join people p on p.id = bp.person_id
           where bp.booking_id = b.id
         ), '[]') as participants
  from bookings b
  left join people a on a.id = b.author_id
  left join teams t on t.id = b.team_id
  left join users u on u.id = b.created_by`;

const toEvent = r => ({
  id: r.id, title: r.title, date: r.date, start: r.start_min, end: r.end_min,
  description: r.description, links: r.links, color: r.color,
  participants: r.participants,
  author: r.author_id ? { id: r.author_id, name: r.author_name, email: r.author_email } : null,
  team: r.team,
  createdBy: r.cb_id ? { id: Number(r.cb_id), name: r.cb_shown || [r.cb_first, r.cb_last].filter(Boolean).join(' ') } : null,
  createdAt: Math.round(r.created_at), updatedAt: Math.round(r.updated_at),
});

async function listBookings() {
  const r = await pool.query(BOOKING_SELECT + ' order by b.day, b.start_min');
  return r.rows.map(toEvent);
}
async function getBooking(id, c = pool) {
  const r = await c.query(BOOKING_SELECT + ' where b.id = $1', [id]);
  return r.rows[0] ? toEvent(r.rows[0]) : null;
}

// Сохраняет бронь. Возвращает { event } или { conflict } — если время уже занято.
async function saveBooking(b, userId) {
  return tx(async c => {
    // брони одного дня сохраняются строго по очереди — два человека не займут одно время
    await c.query('select pg_advisory_xact_lock(hashtext($1))', ['confbook:' + b.date]);
    const clash = await c.query(
      'select id from bookings where id <> $1 and day = $2 and start_min < $4 and $3 < end_min order by start_min limit 1',
      [b.id, b.date, b.start, b.end]);
    if (clash.rows[0]) return { conflict: await getBooking(clash.rows[0].id, c) };

    const prev = (await c.query('select author_id, team_id from bookings where id = $1 for update', [b.id])).rows[0];
    const prevPeople = prev
      ? (await c.query('select person_id from booking_participants where booking_id = $1', [b.id])).rows.map(r => r.person_id)
      : [];
    const authorId = b.author ? await resolvePerson(c, b.author) : null;
    const teamId = await resolveTeam(c, b.team);
    const ids = [];
    for (const p of b.participants) {
      const id = await resolvePerson(c, p);
      if (id && !ids.includes(id)) ids.push(id);
    }

    await c.query(`
      insert into bookings (id, title, day, start_min, end_min, description, links, color, author_id, team_id, created_by)
      values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      on conflict (id) do update set
        title = excluded.title, day = excluded.day, start_min = excluded.start_min, end_min = excluded.end_min,
        description = excluded.description, links = excluded.links, color = excluded.color,
        author_id = excluded.author_id, team_id = excluded.team_id, updated_at = now()`,
      [b.id, b.title, b.date, b.start, b.end, b.description, JSON.stringify(b.links), b.color, authorId, teamId, userId]);
    await c.query('delete from booking_participants where booking_id = $1', [b.id]);
    if (ids.length) {
      await c.query(
        'insert into booking_participants (booking_id, person_id, pos) select $1, unnest($2::int[]), generate_subscripts($2::int[], 1)',
        [b.id, ids]);
    }

    // счётчики для сортировки подсказок: считаем только новых участников, автора и команду этой брони
    const fresh = ids.filter(id => !prevPeople.includes(id));
    if (authorId && (!prev || prev.author_id !== authorId) && !fresh.includes(authorId)) fresh.push(authorId);
    if (fresh.length) await c.query('update people set use_count = use_count + 1, last_used_at = now() where id = any($1)', [fresh]);
    if (teamId && (!prev || prev.team_id !== teamId)) {
      await c.query('update teams set use_count = use_count + 1, last_used_at = now() where id = $1', [teamId]);
    }
    // команда автора запоминается: в следующий раз подставится сама
    if (teamId && authorId) {
      await c.query('update users set team_id = $2 where id = (select tg_user_id from people where id = $1)', [authorId, teamId]);
    }
    // кого уведомить в Telegram: новых участников и нового автора, кроме того, кто сохраняет
    const added = ids.filter(id => !prevPeople.includes(id));
    if (authorId && (!prev || prev.author_id !== authorId) && !added.includes(authorId)) added.push(authorId);
    const notify = added.length
      ? (await c.query(
        `select p.tg_user_id, p.id = $3 as author from people p join users u on u.id = p.tg_user_id
         where p.id = any($1) and u.notify and p.tg_user_id is distinct from $2`,
        [added, userId, authorId])).rows.map(r => ({ tgId: Number(r.tg_user_id), author: r.author }))
      : [];
    return { event: await getBooking(b.id, c), notify };
  });
}

async function deleteBooking(id) {
  const r = await pool.query('delete from bookings where id = $1', [id]);
  return r.rowCount > 0;
}

// ============ Пользователи и сессии ============
// Пользователь Telegram заводится в users и в справочнике people (если его уже вписывали по @username — связываем).
async function upsertTgUser(u) {
  return tx(async c => {
    const { display_name: shown } = (await c.query(`
      insert into users (id, first_name, last_name, username) values ($1, $2, $3, $4)
      on conflict (id) do update set first_name = excluded.first_name, last_name = excluded.last_name,
        username = excluded.username, last_seen_at = now()
      returning display_name`,
      [u.id, u.first_name || '', u.last_name || '', u.username || ''])).rows[0];
    const name = shown || [u.first_name, u.last_name].filter(Boolean).join(' ') || (u.username ? '@' + u.username : '');
    const email = u.username ? '@' + u.username : '';
    let p = (await c.query('select id from people where tg_user_id = $1', [u.id])).rows[0];
    if (!p && email) {
      p = (await c.query('select id from people where lower(email) = lower($1) and tg_user_id is null order by id limit 1', [email])).rows[0];
    }
    if (p) {
      await c.query('update people set name = $2, email = $3, tg_user_id = $4 where id = $1', [p.id, name, email, u.id]);
    } else {
      await c.query(
        `insert into people (name, email, tg_user_id, key) values ($1, $2, $3, $4)
         on conflict (key) do update set name = excluded.name, email = excluded.email, tg_user_id = excluded.tg_user_id`,
        [name, email, u.id, 'tg:' + u.id]);
    }
    return u.id;
  });
}

const hashToken = t => crypto.createHash('sha256').update(t).digest('hex');

async function createSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  await pool.query(
    `insert into sessions (token_hash, user_id, expires_at) values ($1, $2, now() + make_interval(days => $3::int))`,
    [hashToken(token), userId, SESSION_DAYS]);
  return { token, maxAge: SESSION_DAYS * 86400 };
}

async function deleteSession(token) {
  await pool.query('delete from sessions where token_hash = $1', [hashToken(token)]);
}

const USER_SELECT = `
  select u.id, u.first_name, u.last_name, u.username, u.display_name, u.name_confirmed, u.notify,
         p.id as person_id, p.name as person_name, p.email as person_email,
         coalesce(t.name, '') as team
  from users u
  left join people p on p.tg_user_id = u.id
  left join teams t on t.id = u.team_id`;

const toUser = r => {
  if (!r) return null;
  const tgName = [r.first_name, r.last_name].filter(Boolean).join(' ');
  return {
    id: Number(r.id),
    name: r.display_name || tgName || (r.username ? '@' + r.username : ''),
    tgName,
    nameConfirmed: r.name_confirmed,
    notify: r.notify,
    username: r.username,
    person: r.person_id ? { id: r.person_id, name: r.person_name, email: r.person_email } : null,
    team: r.team,
  };
};

async function getUser(id) {
  return toUser((await pool.query(USER_SELECT + ' where u.id = $1', [id])).rows[0]);
}

// Имя, под которым человека видят в бронях и подсказках. Совпадает с именем в Telegram — храним пустым,
// тогда при смене имени в Telegram оно подтянется само.
async function setDisplayName(userId, name) {
  return tx(async c => {
    const u = (await c.query('select first_name, last_name, username from users where id = $1 for update', [userId])).rows[0];
    if (!u) return null;
    const tgName = [u.first_name, u.last_name].filter(Boolean).join(' ');
    const shown = name === tgName ? '' : name;
    await c.query('update users set display_name = $2, name_confirmed = true where id = $1', [userId, shown]);
    await c.query('update people set name = $2 where tg_user_id = $1', [userId, shown || tgName || (u.username ? '@' + u.username : '')]);
    return true;
  });
}

async function setNotify(userId, on) {
  await pool.query('update users set notify = $2 where id = $1', [userId, on]);
}

// Пользователь по токену сессии; срок сессии продлевается при использовании
async function sessionUser(token) {
  const h = hashToken(token);
  const r = await pool.query(
    `update sessions set expires_at = now() + make_interval(days => $2::int)
     where token_hash = $1 and expires_at > now() returning user_id`, [h, SESSION_DAYS]);
  if (!r.rows[0]) return null;
  pool.query('update users set last_seen_at = now() where id = $1', [r.rows[0].user_id]).catch(() => {});
  return getUser(r.rows[0].user_id);
}

async function cleanup() {
  await pool.query('delete from sessions where expires_at < now()');
}

module.exports = {
  pool, migrate, directory,
  listBookings, getBooking, saveBooking, deleteBooking,
  upsertTgUser, getUser, setDisplayName, setNotify, createSession, deleteSession, sessionUser, cleanup,
  SESSION_DAYS,
};
