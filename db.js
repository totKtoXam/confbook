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

// Часовой пояс зала: время брони хранится местным, поэтому «уже прошла» считаем по местным часам
const ROOM_TZ = /^[\w/+-]{1,64}$/.test(process.env.ROOM_TZ || '') ? process.env.ROOM_TZ : 'Asia/Almaty';
const NOT_ENDED = `(b.day + make_interval(mins => b.end_min)) > (now() at time zone '${ROOM_TZ}')`;
// человек p — в одной из команд брони b: у «Все» — участник группы и не исключён, у остальных — в составе
const IN_BOOKING_TEAMS = (b, p) => `exists (select 1 from booking_teams bt join teams t on t.id = bt.team_id where bt.booking_id = ${b} and (
  t.kind = 'all' and exists (select 1 from people gp where gp.id = ${p} and gp.in_group)
    and not exists (select 1 from team_excluded x where x.team_id = t.id and x.person_id = ${p})
  or t.kind <> 'all' and exists (select 1 from team_members m where m.team_id = t.id and m.person_id = ${p})))`;

// ============ Схема ============
// Справочник people пополняется при каждом сохранении брони и при входе через Telegram,
// поэтому подсказки в форме читаются из него напрямую, без distinct по истории броней. Команды заводят сами люди.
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
-- человек ввёл полное ФИО (обязательно в Переговорке и Foodbook; до этого приложение и бот Foodbook просят его)
alter table users add column if not exists full_name boolean not null default false;
-- присылать ли сообщения бота о новых встречах
alter table users add column if not exists notify boolean not null default true;

-- Модерация: кто входил до её появления, уже подтверждён; новые ждут решения администратора,
-- но доступ у них есть сразу. Заблокированных не пускает ни сайт, ни бот.
alter table users add column if not exists status text not null default 'approved';
alter table users alter column status set default 'pending';
alter table users add column if not exists status_at timestamptz;
alter table users add column if not exists status_by bigint;

-- Ничего не удаляется: сессии отзываются, брони отменяются, убранные участники помечаются
alter table sessions add column if not exists revoked_at timestamptz;
alter table bookings add column if not exists deleted_at timestamptz;
alter table bookings add column if not exists deleted_by bigint;
alter table bookings add column if not exists delete_reason text not null default '';
create index if not exists bookings_live_day on bookings(day) where deleted_at is null;

-- ответ на приглашение: pending — ещё не ответил, accepted — придёт, declined — не придёт.
-- У тех, кого добавили до появления ответов, считаем «придёт».
alter table booking_participants add column if not exists status text not null default 'accepted';
alter table booking_participants alter column status set default 'pending';
alter table booking_participants add column if not exists responded_at timestamptz;
alter table booking_participants add column if not exists removed_at timestamptz;

-- просьба отменить чужую бронь: pending → approved (отменили) | rejected (оставили) | void (бронь отменили иначе)
create table if not exists cancel_requests (
  id            serial primary key,
  booking_id    text not null references bookings(id),
  requested_by  bigint not null references users(id),
  reason        text not null,
  status        text not null default 'pending',
  decided_by    bigint,
  decided_at    timestamptz,
  created_at    timestamptz not null default now()
);
create index if not exists cancel_requests_open on cancel_requests(booking_id) where status = 'pending';
-- просьба перенести: kind = 'move', предложенное время (может не быть — тогда время выбирает автор);
-- закрывается (approved), когда бронь переносят — кнопкой из просьбы или обычным изменением
alter table cancel_requests add column if not exists kind text not null default 'cancel';
alter table cancel_requests add column if not exists new_day date;
alter table cancel_requests add column if not exists new_start int;
alter table cancel_requests add column if not exists new_end int;

-- настройки, которые меняет администратор: токен бота, группа для уведомлений
create table if not exists settings (
  key         text primary key,
  value       text not null default '',
  updated_at  timestamptz not null default now(),
  updated_by  bigint
);

-- за сколько минут до встречи напоминать в боте (0 — не напоминать); назначенный администратор
alter table users add column if not exists remind_min int not null default 15;
-- описание встречи в личных приглашениях (по умолчанию нет)
alter table users add column if not exists show_desc boolean not null default false;
-- описание с оформлением (Rich HTML Telegram, очищено richtext.js); description — тот же текст без оформления
alter table bookings add column if not exists description_html text not null default '';
alter table users add column if not exists is_admin boolean not null default false;
-- администратор выбрал в профиле «как обычный пользователь»: права администратора не действуют, пока не вернёт
alter table users add column if not exists as_user boolean not null default false;
-- заблокирован проверкой группы (а не администратором): вернётся в группу — разблокируется сам
alter table users add column if not exists blocked_by_group boolean not null default false;
-- кем был до блокировки проверкой группы: ждавший проверки, вернувшись в группу, снова ждёт её (если доступ не по группе)
alter table users add column if not exists blocked_from text;
-- участник рабочей группы (импорт администратора или вступление): виден в подсказках, даже если не входил;
-- tg_id — Telegram id того, кто ещё не входил (известен по вступлению в группу), для упоминания без @username
alter table people add column if not exists in_group boolean not null default false;
alter table people add column if not exists tg_id bigint;

-- отправленные напоминания: по одному на человека и время начала — перенесённая встреча напомнит снова
create table if not exists reminders (
  booking_id  text not null references bookings(id),
  user_id     bigint not null references users(id),
  starts_at   timestamp not null,
  sent_at     timestamptz not null default now(),
  primary key (booking_id, user_id, starts_at)
);

-- журнал сверок с группой: плановые и по кнопке «Сверить», а ещё разблокировки при вступлении в группу и при входе.
-- results — кого проверили: [{ id, name, ok }], ok = null — Telegram не ответил
create table if not exists group_checks (
  id         bigserial primary key,
  at         timestamptz not null default now(),
  kind       text not null,
  by_user    bigint,
  checked    int not null default 0,
  failed     int not null default 0,
  cancelled  int not null default 0,
  blocked    jsonb not null default '[]',
  unblocked  jsonb not null default '[]',
  skipped    jsonb not null default '[]',
  results    jsonb not null default '[]',
  error      text not null default '',
  ms         int not null default 0
);
-- справочник участников в той же сверке: { checked, added: [имена], removed: [имена] }
alter table group_checks add column if not exists people jsonb not null default '{}';
-- сверка состава команды с её группой: название команды (пусто — сверка рабочей группы); people — { added, removed } для команды
alter table group_checks add column if not exists team text not null default '';
-- id команды: по нему владелец видит журнал своей команды и после переименования; удалили команду — записи остаются у администратора
alter table group_checks add column if not exists team_id int;
create index if not exists group_checks_team on group_checks (team_id, id) where team_id is not null;

-- лента «Уведомления» в приложении: то же, что бот присылает в Telegram, — и тем, кто выключил сообщения бота.
-- event — снимок брони на момент события (её могли потом отменить), note — причина, кто позвал и т. п.
create table if not exists notifications (
  id          bigserial primary key,
  user_id     bigint not null references users(id),
  kind        text not null,
  title       text not null,
  event       jsonb,
  note        text not null default '',
  created_at  timestamptz not null default now(),
  read_at     timestamptz
);
create index if not exists notifications_user on notifications(user_id, id desc);

-- «Сообщить, если освободится»: человек ждёт, когда в этом времени не останется броней.
-- Как только освободилось — бот пишет и ожидание удаляется; прошедшие тоже удаляются.
create table if not exists slot_watches (
  id          serial primary key,
  user_id     bigint not null references users(id) on delete cascade,
  day         date not null,
  start_min   int not null,
  end_min     int not null,
  created_at  timestamptz not null default now()
);

-- «Напомнить о встрече» по чужой брони: напоминание придёт, как участнику, за выбранные в меню минуты
create table if not exists booking_follows (
  booking_id  text not null references bookings(id) on delete cascade,
  user_id     bigint not null references users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (booking_id, user_id)
);

-- Повторяющиеся брони: у каждой встречи серии своя строка в bookings, в серии — правило и до какой даты
create table if not exists booking_series (
  id          text primary key,
  rule        text not null,  -- weekly: раз в every недель по дням days (1 — пн … 7 — вс)
  until       date not null,
  created_by  bigint,
  created_at  timestamptz not null default now()
);
alter table booking_series add column if not exists every smallint not null default 1;
alter table booking_series add column if not exists days smallint[] not null default '{}';
alter table bookings add column if not exists series_id text references booking_series(id) on delete set null;
create index if not exists bookings_series on bookings(series_id) where series_id is not null;
-- когда нажали «Закончили» — зал освободили раньше времени
alter table bookings add column if not exists ended_at timestamptz;

-- Помещения: залы добавляет и скрывает администратор. Скрытый зал не выбрать для новой брони, его брони остаются.
-- Онлайн-созвон — бронь без зала (room_id = null): зал не занимает и ни с чем не пересекается.
-- Брони, сделанные до появления залов, — в первом зале.
create table if not exists rooms (
  id          serial primary key,
  name        text not null,
  hidden_at   timestamptz,
  created_at  timestamptz not null default now()
);
create unique index if not exists rooms_name_key on rooms (lower(name));
insert into rooms (id, name) values (1, 'Конференц-зал 1') on conflict do nothing;
select setval(pg_get_serial_sequence('rooms', 'id'), (select max(id) from rooms));
-- Зал по умолчанию — в него новые брони, когда в «Где» выбрано «Все»; null — выбирать каждый раз.
-- Тем, кто уже был, когда появилась настройка, — первый зал
do $$ begin
  if not exists (select 1 from information_schema.columns where table_name = 'users' and column_name = 'default_room_id') then
    alter table users add column default_room_id int references rooms(id) on delete set null;
    update users set default_room_id = 1;
  end if;
end $$;
alter table bookings add column if not exists room_id int default 1 references rooms(id);
-- «Сообщить, если освободится» — про время в своём зале
alter table slot_watches add column if not exists room_id int not null default 1 references rooms(id);
create unique index if not exists slot_watches_room_key on slot_watches (user_id, room_id, day, start_min, end_min);
drop index if exists slot_watches_key;

-- Команды с составом и владельцем. kind: public — видят все, вступить и добавить людей может любой;
-- closed — видят все, состав меняют владелец и администратор; hidden — видят владелец, участники и администратор.
-- Команды-названия без состава, вписанные в брони раньше, удаляются: у их броней команды больше нет.
alter table teams add column if not exists kind text;
alter table teams add column if not exists owner_id bigint references users(id) on delete set null;
delete from teams where kind is null;
alter table teams alter column kind set not null;
drop index if exists teams_name_key;
-- названия видимых всем команд не повторяются; скрытые — только у одного владельца
create unique index if not exists teams_open_name_key on teams (lower(name)) where kind <> 'hidden';
create unique index if not exists teams_hidden_name_key on teams (owner_id, lower(name)) where kind = 'hidden';
create table if not exists team_members (
  team_id    int not null references teams(id) on delete cascade,
  person_id  int not null references people(id) on delete cascade,
  added_by   bigint,
  added_at   timestamptz not null default now(),
  primary key (team_id, person_id)
);
-- менеджер команды меняет её состав
alter table team_members add column if not exists is_manager boolean not null default false;
-- «Все» — одна системная команда: её состав — участники группы (people.in_group), кроме исключённых администратором
create table if not exists team_excluded (
  team_id    int not null references teams(id) on delete cascade,
  person_id  int not null references people(id) on delete cascade,
  added_by   bigint,
  added_at   timestamptz not null default now(),
  primary key (team_id, person_id)
);
update teams set name = name || ' (команда)' where lower(name) = 'все' and kind not in ('all', 'hidden');
create unique index if not exists teams_all_key on teams (kind) where kind = 'all';
insert into teams (name, kind) select 'Все', 'all' where not exists (select 1 from teams where kind = 'all');
-- избранные команды — у каждого пользователя свои
create table if not exists team_favorites (
  user_id    bigint not null references users(id) on delete cascade,
  team_id    int not null references teams(id) on delete cascade,
  added_at   timestamptz not null default now(),
  primary key (user_id, team_id)
);
-- команды брони (несколько, по порядку выбора); bookings.team_id — первая из них, для старых версий.
-- Перенос старых броней: их единственная команда становится первой (повторный запуск ничего не меняет)
-- Группа Telegram команды (и тема): туда бот пишет о бронях с этой командой; '' — нет своей группы
alter table teams add column if not exists chat_id text not null default '';
alter table teams add column if not exists topic_id text not null default '';
-- описание встречи в сообщениях в группу команды (по умолчанию нет)
alter table teams add column if not exists show_desc boolean not null default false;
-- состав команды — по её группе: сверка убирает тех, кого там нет, вступивших и написавших в группе бот добавляет сам
alter table teams add column if not exists chat_sync boolean not null default false;
-- напоминание о встрече команды в её группу: за сколько минут до начала (0 — не напоминать)
alter table teams add column if not exists remind_min int not null default 10;
-- какие напоминания в группы команд уже ушли: группа (и тема) — одна запись, даже если в ней несколько команд брони
create table if not exists team_reminders (
  booking_id  text not null references bookings(id) on delete cascade,
  chat_key    text not null,
  starts_at   timestamp not null,
  sent_at     timestamptz not null default now(),
  primary key (booking_id, chat_key, starts_at)
);
create table if not exists booking_teams (
  booking_id text not null references bookings(id) on delete cascade,
  team_id    int not null references teams(id) on delete cascade,
  pos        int not null default 0,
  primary key (booking_id, team_id)
);
insert into booking_teams (booking_id, team_id) select id, team_id from bookings where team_id is not null on conflict do nothing;
-- участник в брони через команду: был в одной из её команд, когда бронь сохранили, или его добавил бот, когда он вступил
-- в команду. Ушёл из команды — уходит и из её будущих броней; добавленных вручную не трогаем. Старые брони размечаем один раз
do $$ begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = current_schema() and table_name = 'booking_participants' and column_name = 'by_team') then
    alter table booking_participants add column by_team boolean not null default false;
    update booking_participants bp set by_team = true where ${IN_BOOKING_TEAMS('bp.booking_id', 'bp.person_id')};
  end if;
end $$;

do $$ begin
  alter table users add constraint users_team_fk foreign key (team_id) references teams(id) on delete set null;
exception when duplicate_object then null; end $$;

-- Google Meet в брони: meet — галочка «Google Meet»; встречу создаём при первом «Подключиться» (meet_space — её имя
-- в API, meet_uri — ссылка; наружу ссылка не уходит, её выдаёт только /api/events/:id/meet участнику);
-- meet_ended_at — созвон завершён у всех, когда бронь закончилась или её отменили
alter table bookings add column if not exists meet boolean not null default false;
alter table bookings add column if not exists meet_space text;
alter table bookings add column if not exists meet_uri text;
alter table bookings add column if not exists meet_ended_at timestamptz;
-- Google-адрес человека в профиле: с ним Meet пускает на встречу брони без ожидания
alter table users add column if not exists google_email text not null default '';
-- кто подключался к созвону брони и с каким адресом; added — адрес уже добавлен в участники встречи Google
create table if not exists meet_joins (
  booking_id  text not null references bookings(id) on delete cascade,
  user_id     bigint not null references users(id) on delete cascade,
  email       text not null default '',
  at          timestamptz not null default now()
);
create index if not exists meet_joins_booking on meet_joins(booking_id, at);
create table if not exists meet_members (
  booking_id  text not null references bookings(id) on delete cascade,
  email       text not null,
  cohost      boolean not null default false,
  primary key (booking_id, email)
);
-- meet_open — открытый созвон: по ссылке входят все без стука (иначе — организация и участники брони, остальные
-- просят впустить); meet_space_open — с каким доступом встреча Google сейчас (чтобы поменять, когда переключили).
-- meet_nudge — напомнить через 3 минуты после начала тем участникам, кто так и не нажал «Подключиться»
alter table bookings add column if not exists meet_open boolean not null default false;
alter table bookings add column if not exists meet_space_open boolean not null default false;
alter table bookings add column if not exists meet_nudge boolean not null default true;
-- кому уже напомнили подключиться (один раз); joined_at — нажал «Уже подключился»
create table if not exists meet_nudges (
  booking_id  text not null references bookings(id) on delete cascade,
  user_id     bigint not null references users(id) on delete cascade,
  at          timestamptz not null default now(),
  joined_at   timestamptz,
  primary key (booking_id, user_id)
);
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

async function directory() {
  const [people] = await Promise.all([
    pool.query(`
      select p.id, p.name, p.email, p.tg_user_id is not null as tg, p.in_group, coalesce(t.name, '') as team
      from people p
      left join users u on u.id = p.tg_user_id
      left join teams t on t.id = u.team_id
      order by p.use_count desc, p.last_used_at desc nulls last, p.name`),
  ]);
  return { people: people.rows };
}

// ============ Брони ============
// Имя пользователя для подписей: выбранное, иначе из Telegram, иначе @username
const userName = a => `coalesce(nullif(${a}.display_name, ''), nullif(trim(${a}.first_name || ' ' || ${a}.last_name), ''), '@' || ${a}.username)`;

const BOOKING_SELECT = `
  select b.id, b.title, to_char(b.day, 'YYYY-MM-DD') as date, b.start_min, b.end_min,
         b.description, b.description_html, b.links, b.color, b.meet, b.meet_open, b.meet_nudge,
         extract(epoch from b.created_at) * 1000 as created_at,
         extract(epoch from b.updated_at) * 1000 as updated_at,
         b.deleted_at is not null as deleted,
         b.series_id, s.every as series_every, s.days as series_days, to_char(s.until, 'YYYY-MM-DD') as series_until,
         b.ended_at is not null as ended,
         b.room_id, rm.name as room_name,
         a.id as author_id, a.name as author_name, a.email as author_email, a.tg_user_id as author_tg,
         coalesce((
           select json_agg(json_build_object('id', t.id, 'name', t.name) order by bt.pos)
           from booking_teams bt join teams t on t.id = bt.team_id where bt.booking_id = b.id
         ), '[]') as teams,
         u.id as cb_id, ${userName('u')} as cb_name,
         coalesce((
           select json_agg(json_build_object('id', p.id, 'name', p.name, 'email', p.email,
                                             'tg', p.tg_user_id, 'status', bp.status) order by bp.pos)
           from booking_participants bp join people p on p.id = bp.person_id
           where bp.booking_id = b.id and bp.removed_at is null
         ), '[]') as participants,
         coalesce((
           select json_agg(json_build_object('id', r.id, 'by', r.requested_by, 'byName', ${userName('ru')},
                                             'reason', r.reason, 'at', round(extract(epoch from r.created_at) * 1000),
                                             'kind', r.kind, 'date', to_char(r.new_day, 'YYYY-MM-DD'),
                                             'start', r.new_start, 'end', r.new_end) order by r.id)
           from cancel_requests r join users ru on ru.id = r.requested_by
           where r.booking_id = b.id and r.status = 'pending'
         ), '[]') as requests
  from bookings b
  left join people a on a.id = b.author_id
  left join users u on u.id = b.created_by
  left join booking_series s on s.id = b.series_id
  left join rooms rm on rm.id = b.room_id`;

const toEvent = r => ({
  id: r.id, title: r.title, date: r.date, start: r.start_min, end: r.end_min,
  description: r.description, descriptionHtml: r.description_html, links: r.links, color: r.color, meet: r.meet, meetOpen: r.meet_open, meetNudge: r.meet_nudge,
  room: r.room_id ? { id: r.room_id, name: r.room_name } : null,
  participants: r.participants,
  author: r.author_id
    ? { id: r.author_id, name: r.author_name, email: r.author_email, userId: r.author_tg ? Number(r.author_tg) : null }
    : null,
  teams: r.teams, team: r.teams.map(t => t.name).join(', '), teamId: r.teams[0]?.id ?? null,
  createdBy: r.cb_id ? { id: Number(r.cb_id), name: r.cb_name } : null,
  requests: r.requests,
  createdAt: Math.round(r.created_at), updatedAt: Math.round(r.updated_at),
  ...(r.series_id ? { series: { id: r.series_id, every: r.series_every, days: r.series_days.map(Number), until: r.series_until } } : {}),
  ...(r.ended ? { ended: true } : {}),
  ...(r.deleted ? { deleted: true } : {}),
});

async function listBookings() {
  const r = await pool.query(BOOKING_SELECT + ' where b.deleted_at is null order by b.day, b.start_min');
  return r.rows.map(toEvent);
}
// Бронь по id, в том числе отменённая (у неё deleted: true)
async function getBooking(id, c = pool) {
  const r = await c.query(BOOKING_SELECT + ' where b.id = $1', [id]);
  return r.rows[0] ? toEvent(r.rows[0]) : null;
}

// Кому из участников и автора брони писать в Telegram: тем, кто входил через бота, не выключил уведомления
// и не заблокирован. Тот, кто сам сделал изменение, не уведомляется.
async function audience(c, bookingId, exceptUserId) {
  const r = await c.query(`
    select distinct u.id from bookings b
    join people p on p.id = b.author_id
      or p.id in (select person_id from booking_participants where booking_id = b.id and removed_at is null)
    join users u on u.id = p.tg_user_id
    where b.id = $1 and u.status <> 'blocked' and u.id is distinct from $2`, [bookingId, exceptUserId]);
  return r.rows.map(x => Number(x.id));
}

// Зал брони: room — id зала (или { id }), null или 'online' — онлайн-созвон; не указан — прежний (prevId),
// у новой брони — первый открытый зал. Выбрать можно открытый зал или прежний, даже скрытый.
// Возвращает { id } (null — онлайн) или { bad } — такого зала нет.
async function pickRoom(c, room, prevId) {
  if (room === undefined && prevId !== undefined) return { id: prevId };
  const id = room === undefined
    ? (await c.query('select id from rooms where hidden_at is null order by id limit 1')).rows[0]?.id
    : room === null || room === 'online' ? null : Number(room.id ?? room);
  if (id === undefined) return { bad: true };
  if (id === null || id === prevId) return { id };
  return (await c.query('select 1 from rooms where id = $1 and hidden_at is null', [id])).rows[0] ? { id } : { bad: true };
}

// Сохраняет бронь. Возвращает { conflict } — если время в этом зале уже занято, { badRoom } — зала нет,
// иначе { event, created, moved, notify }. moved — другое время или другое место.
// Ответы участников сохраняются; при переносе на другое время все, кроме сохранившего и автора, отвечают заново.
function saveBooking(b, userId) {
  return tx(c => saveBookingTx(c, b, userId));
}
// counters = false — не считать участников и команду для подсказок (вторая и дальше встречи серии)
async function saveBookingTx(c, b, userId, { counters = true } = {}) {
  // брони одного дня сохраняются строго по очереди — два человека не займут одно время
  await c.query('select pg_advisory_xact_lock(hashtext($1))', ['confbook:' + b.date]);
  const prev = (await c.query(
    `select author_id, team_id, room_id, to_char(day, 'YYYY-MM-DD') as date, start_min, end_min from bookings where id = $1 for update`,
    [b.id])).rows[0];
  const room = await pickRoom(c, b.room, prev ? prev.room_id : undefined);
  if (room.bad) return { badRoom: true };
  // онлайн-созвон (зал null) ни с чем не пересекается: room_id = null не совпадает ни с одной бронью
  const clash = await c.query(
    `select id from bookings where id <> $1 and day = $2 and start_min < $4 and $3 < end_min and deleted_at is null and room_id = $5
     order by start_min limit 1`,
    [b.id, b.date, b.start, b.end, room.id]);
  if (clash.rows[0]) return { conflict: await getBooking(clash.rows[0].id, c) };

  const moved = !!prev && (prev.date !== b.date || prev.start_min !== b.start || prev.end_min !== b.end || prev.room_id !== room.id);
  const prevStatus = new Map(prev
    ? (await c.query('select person_id, status from booking_participants where booking_id = $1 and removed_at is null', [b.id]))
      .rows.map(r => [r.person_id, r.status])
    : []);
  const authorId = b.author ? await resolvePerson(c, b.author) : null;
  // команды: не указаны — прежние; удалённые (их успели удалить) пропускаем
  const prevTeams = prev
    ? (await c.query('select team_id from booking_teams where booking_id = $1 order by pos', [b.id])).rows.map(r => r.team_id)
    : [];
  let teamIds = prevTeams;
  if (b.teamIds !== undefined) {
    const alive = new Set((await c.query('select id from teams where id = any($1::int[])', [b.teamIds])).rows.map(r => r.id));
    teamIds = b.teamIds.filter(id => alive.has(id));
  }
  const teamId = teamIds[0] ?? null;
  const ids = [];
  for (const p of b.participants) {
    const id = await resolvePerson(c, p);
    if (id && !ids.includes(id)) ids.push(id);
  }
  const saverPerson = userId
    ? (await c.query('select id from people where tg_user_id = $1', [userId])).rows[0]?.id
    : null;

  await c.query(`
    insert into bookings (id, title, day, start_min, end_min, description, links, color, author_id, team_id, created_by, room_id, description_html, meet,
      meet_open, meet_nudge)
    values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, coalesce($14::boolean, false),
      coalesce($15::boolean, false), coalesce($16::boolean, true))
    on conflict (id) do update set
      title = excluded.title, day = excluded.day, start_min = excluded.start_min, end_min = excluded.end_min,
      description = excluded.description, description_html = excluded.description_html, links = excluded.links, color = excluded.color,
      author_id = excluded.author_id, team_id = excluded.team_id, room_id = excluded.room_id,
      meet = coalesce($14::boolean, bookings.meet), meet_open = coalesce($15::boolean, bookings.meet_open),
      meet_nudge = coalesce($16::boolean, bookings.meet_nudge), updated_at = now()`,
    [b.id, b.title, b.date, b.start, b.end, b.description, JSON.stringify(b.links), b.color, authorId, teamId, userId, room.id, b.descriptionHtml || '',
      typeof b.meet === 'boolean' ? b.meet : null,
      typeof b.meetOpen === 'boolean' ? b.meetOpen : null, typeof b.meetNudge === 'boolean' ? b.meetNudge : null]);

  // сохранивший точно придёт; автор — тоже, пока сам не ответит иначе
  const status = ids.map(id => {
    if (id === saverPerson) return 'accepted';
    if (prevStatus.has(id) && !moved) return prevStatus.get(id);
    return id === authorId ? 'accepted' : 'pending';
  });
  if (ids.length) {
    await c.query(`
      insert into booking_participants (booking_id, person_id, pos, status)
      select $1, x.id, x.pos, x.status from unnest($2::int[], $3::text[]) with ordinality as x(id, status, pos)
      on conflict (booking_id, person_id) do update set
        pos = excluded.pos, removed_at = null, status = excluded.status,
        responded_at = case when booking_participants.removed_at is null and booking_participants.status = excluded.status
                            then booking_participants.responded_at end`,
      [b.id, ids, status]);
  }
  await c.query('delete from booking_teams where booking_id = $1 and not (team_id = any($2::int[]))', [b.id, teamIds]);
  if (teamIds.length) {
    await c.query(`
      insert into booking_teams (booking_id, team_id, pos)
      select $1, x.id, x.pos from unnest($2::int[]) with ordinality as x(id, pos)
      on conflict (booking_id, team_id) do update set pos = excluded.pos`, [b.id, teamIds]);
  }
  // убираем не попавших в список; если форма прислала, кого показывала (seen), — только из них: того, кого добавили
  // после её открытия (вступил в команду) или кого не было в открытой встрече серии, сохранение не уберёт
  await c.query(
    `update booking_participants set removed_at = now() where booking_id = $1 and removed_at is null and not (person_id = any($2::int[]))
       and ($3::int[] is null or person_id = any($3::int[]))`,
    [b.id, ids, Array.isArray(b.seen) ? b.seen : null]);
  await c.query(`update booking_participants bp set by_team = ${IN_BOOKING_TEAMS('bp.booking_id', 'bp.person_id')}
    where bp.booking_id = $1 and bp.removed_at is null`, [b.id]);

  // счётчики для сортировки подсказок: считаем только новых участников, автора и команду этой брони
  const fresh = ids.filter(id => !prevStatus.has(id));
  if (authorId && (!prev || prev.author_id !== authorId) && !fresh.includes(authorId)) fresh.push(authorId);
  if (counters && fresh.length) await c.query('update people set use_count = use_count + 1, last_used_at = now() where id = any($1)', [fresh]);
  const freshTeams = teamIds.filter(id => !prevTeams.includes(id));
  if (counters && freshTeams.length) {
    await c.query('update teams set use_count = use_count + 1, last_used_at = now() where id = any($1::int[])', [freshTeams]);
  }
  // команда автора запоминается: в следующий раз подставится сама
  if (teamId && authorId) {
    await c.query('update users set team_id = $2 where id = (select tg_user_id from people where id = $1)', [authorId, teamId]);
  }

  // бронь перенесли — просьбы перенести её выполнены; was — прежние время и зал, их просившему могут предложить занять
  const moveDone = moved
    ? (await c.query(
      `update cancel_requests r set status = 'approved', decided_by = $2, decided_at = now()
       from users u where u.id = r.requested_by and r.booking_id = $1 and r.kind = 'move' and r.status = 'pending'
       returning r.id, r.booking_id, r.requested_by, r.reason, ${userName('u')} as by_name`, [b.id, userId])).rows
      .map(r => ({ ...toRequest(r), kind: 'move', was: { date: prev.date, start: prev.start_min, end: prev.end_min, room: prev.room_id } }))
    : [];

  // Кому писать в Telegram: новым участникам и новому автору — приглашение,
  // остальным, кого попросили ответить заново, — что встречу перенесли.
  const kinds = new Map();
  ids.forEach((id, i) => {
    if (!prevStatus.has(id)) kinds.set(id, { kind: 'invite', rsvp: status[i] === 'pending' });
    else if (moved && status[i] === 'pending') kinds.set(id, { kind: 'moved', rsvp: true });
  });
  if (authorId && (!prev || prev.author_id !== authorId) && !kinds.has(authorId)) {
    kinds.set(authorId, { kind: 'invite', rsvp: false });
  }
  const notify = kinds.size
    ? (await c.query(
      `select p.id, p.tg_user_id from people p join users u on u.id = p.tg_user_id
       where p.id = any($1) and u.status <> 'blocked' and p.tg_user_id is distinct from $2`,
      [[...kinds.keys()], userId])).rows
      .map(r => ({ tgId: Number(r.tg_user_id), author: r.id === authorId, ...kinds.get(r.id) }))
    : [];
  // кто ни разу не входил — бот не может написать ему сам, его упомянут в группе
  const mention = kinds.size
    ? (await c.query(
      `select id, name, email, tg_id from people
       where id = any($1) and tg_user_id is null and (email like '@%' or tg_id is not null) order by id`,
      [[...kinds.keys()]])).rows.map(r => ({ name: r.name, email: r.email, tgId: r.tg_id ? Number(r.tg_id) : null }))
    : [];
  return { event: await getBooking(b.id, c), created: !prev, moved, notify, mention, moveDone };
}

// Отмена брони — запись остаётся с отметкой, кто, когда и почему отменил.
// Висящие просьбы об отмене закрываются. Возвращает { event, notify } или null, если бронь уже отменена.
async function cancelBookingTx(c, id, userId, reason) {
  const r = await c.query(
    `update bookings set deleted_at = now(), deleted_by = $2, delete_reason = $3
     where id = $1 and deleted_at is null returning id`, [id, userId, reason || '']);
  if (!r.rows[0]) return null;
  await c.query(
    `update cancel_requests set status = 'void', decided_by = $2, decided_at = now() where booking_id = $1 and status = 'pending'`,
    [id, userId]);
  return { event: await getBooking(id, c), notify: await audience(c, id, userId) };
}

function cancelBooking(id, userId, reason) {
  return tx(c => cancelBookingTx(c, id, userId, reason));
}

// ============ Повторяющиеся брони ============
// Новая серия: встреча на каждую дату (первая — с id серии, дальше id-1, id-2…), занятые даты пропускаются.
// Возвращает { conflict }, если заняты все даты, иначе { events, skipped, notify, mention } — кому писать, по первой встрече.
// Правило и даты — из parseRepeat в server.js.
async function saveSeries(b, { every, days, until, dates }, userId) {
  return tx(async c => {
    if ((await pickRoom(c, b.room)).bad) return { badRoom: true };
    await c.query(`insert into booking_series (id, rule, every, days, until, created_by) values ($1, 'weekly', $2, $3, $4, $5)`,
      [b.id, every, days, until, userId]);
    const ids = [], skipped = [];
    let first = null, conflict = null;
    for (const [i, date] of dates.entries()) {
      const id = i ? `${b.id}-${i}` : b.id;
      const r = await saveBookingTx(c, { ...b, id, date }, userId, { counters: !first });
      if (r.conflict) { skipped.push(date); conflict ||= r.conflict; continue; }
      await c.query('update bookings set series_id = $2 where id = $1', [id, b.id]);
      first ||= r;
      ids.push(id);
    }
    if (!first) {
      await c.query('delete from booking_series where id = $1', [b.id]);
      return { conflict };
    }
    const events = [];
    for (const id of ids) events.push(await getBooking(id, c));
    return { events, skipped, notify: first.notify, mention: first.mention };
  });
}

// Встречи серии с этой даты (и до until, если указана), которые ещё не отменены
async function seriesFrom(c, id, until = null) {
  const cur = (await c.query(
    `select series_id, room_id, to_char(day, 'YYYY-MM-DD') as date from bookings where id = $1 and deleted_at is null`, [id])).rows[0];
  if (!cur) return null;
  if (!cur.series_id) return [{ id, date: cur.date, room_id: cur.room_id }];
  return (await c.query(
    `select id, room_id, to_char(day, 'YYYY-MM-DD') as date from bookings
     where series_id = $1 and deleted_at is null and day >= $2::date and ($3::date is null or day <= $3::date)
     order by day, start_min`, [cur.series_id, cur.date, until])).rows;
}

// «Эта и следующие»: тема, время, участники и остальное — у этой встречи серии и всех следующих (до until, если указана);
// дни не меняются.
// Если новое время где-то занято, ничего не сохраняется: { conflicts: [даты], conflict }. Иначе { events, moved, notify, mention }
// по этой встрече; null — бронь отменена, { badRoom } — такого зала нет.
async function saveSeriesFrom(b, userId, until = null) {
  return tx(async c => {
    const occ = await seriesFrom(c, b.id, until);
    if (!occ) return null;
    const conflicts = [];
    let conflict = null;
    for (const o of occ) {
      const room = await pickRoom(c, b.room, o.room_id);
      if (room.bad) return { badRoom: true };
      await c.query('select pg_advisory_xact_lock(hashtext($1))', ['confbook:' + o.date]);
      const clash = await c.query(
        `select id from bookings where id <> $1 and day = $2 and start_min < $4 and $3 < end_min and deleted_at is null and room_id = $5
         order by start_min limit 1`, [o.id, o.date, b.start, b.end, room.id]);
      if (clash.rows[0]) { conflicts.push(o.date); conflict ||= await getBooking(clash.rows[0].id, c); }
    }
    if (conflicts.length) return { conflicts, conflict };
    let first = null;
    const moveDone = [];
    for (const o of occ) {
      const r = await saveBookingTx(c, { ...b, id: o.id, date: o.date }, userId, { counters: !first });
      first ||= r;
      moveDone.push(...r.moveDone);
    }
    const events = [];
    for (const o of occ) events.push(await getBooking(o.id, c));
    return { events, moved: first.moved, notify: first.notify, mention: first.mention, moveDone };
  });
}

// Отмена «эта и следующие» (до until, если указана). Возвращает { events, notify } — notify без повторов — или null, если бронь уже отменена.
async function cancelSeriesFrom(id, userId, reason, until = null) {
  return tx(async c => {
    const occ = await seriesFrom(c, id, until);
    if (!occ) return null;
    const events = [], notify = new Set();
    for (const o of occ) {
      const r = await cancelBookingTx(c, o.id, userId, reason);
      if (r) { events.push(r.event); r.notify.forEach(x => notify.add(x)); }
    }
    return events.length ? { events, notify: [...notify] } : null;
  });
}

// Ответ сразу на всю серию — кнопкой в приглашении на повторяющуюся встречу: для её встреч, которые ещё не закончились
// Тот же ответ ещё раз ничего не меняет: changed — сколько встреч ответ действительно поменял.
async function setSeriesRsvp(seriesId, userId, answer) {
  const where = `p.id = bp.person_id and p.tg_user_id = $2 and bp.booking_id = b.id and bp.removed_at is null
      and b.series_id = $1 and b.deleted_at is null and ${NOT_ENDED}`;
  const changed = (await pool.query(`
    update booking_participants bp set status = $3, responded_at = now()
    from people p, bookings b
    where ${where} and bp.status <> $3
    returning bp.booking_id`, [seriesId, userId, answer])).rowCount;
  const r = await pool.query(`select bp.booking_id from booking_participants bp, people p, bookings b where ${where}`, [seriesId, userId]);
  const events = [];
  for (const x of r.rows) events.push(await getBooking(x.booking_id));
  return { events: events.sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start), changed };
}

// ============ Идущая встреча: «Закончили» и «Продлить» ============
// Меняет только окончание: ответы участников остаются, о переносе никому не пишем.
// Возвращает { event }, { conflict } — дальше зал занят (у онлайн-созвона не бывает) — или null, если бронь отменена.
async function setBookingEnd(id, end, ended) {
  return tx(async c => {
    const day = (await c.query(`select to_char(day, 'YYYY-MM-DD') as date from bookings where id = $1`, [id])).rows[0];
    if (!day) return null;
    await c.query('select pg_advisory_xact_lock(hashtext($1))', ['confbook:' + day.date]);
    const b = (await c.query('select start_min from bookings where id = $1 and deleted_at is null for update', [id])).rows[0];
    if (!b) return null;
    const clash = await c.query(
      `select id from bookings where id <> $1 and day = $2 and start_min < $3 and $4 < end_min and deleted_at is null
         and room_id = (select room_id from bookings where id = $1)
       order by start_min limit 1`, [id, day.date, end, b.start_min]);
    if (clash.rows[0]) return { conflict: await getBooking(clash.rows[0].id, c) };
    await c.query(
      `update bookings set end_min = $2, updated_at = now(), ended_at = case when $3::boolean then now() end
       where id = $1`, [id, end, ended]);
    return { event: await getBooking(id, c) };
  });
}

// ============ Просьбы отменить и перенести ============
const REQUEST_COLS = `r.id, r.booking_id, r.requested_by, r.reason, r.status, r.kind,
  to_char(r.new_day, 'YYYY-MM-DD') as new_day, r.new_start, r.new_end`;
const toRequest = r => ({
  id: r.id, bookingId: r.booking_id, by: Number(r.requested_by), byName: r.by_name, reason: r.reason,
  ...(r.status && { status: r.status }), ...(r.kind && { kind: r.kind }),
  ...(r.new_day && { date: r.new_day, start: r.new_start, end: r.new_end }),
});

// Один человек — одна открытая просьба на бронь. kind: cancel | move; slot { date, start, end } — предложенное время
// для переноса (необязательно). Возвращает { request } или { exists } / { gone } / { past } / { busy: бронь в это время }.
async function createCancelRequest(bookingId, userId, reason, kind = 'cancel', slot = null) {
  return tx(async c => {
    const b = (await c.query(
      `select deleted_at, not ${NOT_ENDED} as past from bookings b where id = $1 for update`, [bookingId])).rows[0];
    if (!b || b.deleted_at) return { gone: true };
    if (b.past) return { past: true };
    const open = (await c.query(
      `select id from cancel_requests where booking_id = $1 and requested_by = $2 and status = 'pending'`,
      [bookingId, userId])).rows[0];
    if (open) return { exists: open.id };
    if (slot) {
      const clash = (await c.query(
        `select id from bookings where id <> $1 and day = $2 and start_min < $4 and $3 < end_min and deleted_at is null
           and room_id = (select room_id from bookings where id = $1)
         order by start_min limit 1`, [bookingId, slot.date, slot.start, slot.end])).rows[0];
      if (clash) return { busy: await getBooking(clash.id, c) };
    }
    const r = (await c.query(
      `insert into cancel_requests (booking_id, requested_by, reason, kind, new_day, new_start, new_end)
       values ($1, $2, $3, $4, $5, $6, $7) returning id`,
      [bookingId, userId, reason, kind, slot?.date ?? null, slot?.start ?? null, slot?.end ?? null])).rows[0];
    return { request: { id: r.id, bookingId, by: userId, reason, kind, ...slot } };
  });
}

async function getCancelRequest(id) {
  const r = (await pool.query(
    `select ${REQUEST_COLS}, ${userName('u')} as by_name
     from cancel_requests r join users u on u.id = r.requested_by where r.id = $1`, [id])).rows[0];
  return r && toRequest(r);
}

// Решение по просьбе. approve: просьба отменить — бронь отменяется с причиной из просьбы, просьба перенести —
// бронь переносится на предложенное время. Возвращает { request, event, notify } (отмена), { request, event, saved }
// (перенос, saved — как у saveBooking), { request, conflict } — предложенное время занято,
// или { stale: status }, если по просьбе уже решили.
async function decideCancelRequest(id, deciderId, approve) {
  return tx(async c => {
    const r = (await c.query(
      `select ${REQUEST_COLS}, ${userName('u')} as by_name
       from cancel_requests r join users u on u.id = r.requested_by where r.id = $1 for update of r`, [id])).rows[0];
    if (!r) return null;
    if (r.status !== 'pending') return { stale: r.status };
    const request = toRequest(r);
    delete request.status;
    if (approve && r.kind === 'move') {
      const ev = await getBooking(r.booking_id, c);
      if (!ev || ev.deleted) return { stale: 'void' };
      // просьба закрывается вместе с остальными просьбами перенести — в saveBookingTx
      const saved = await saveBookingTx(c, { ...ev, date: request.date, start: request.start, end: request.end }, deciderId);
      if (saved.conflict) return { request, conflict: saved.conflict };
      return { request, event: saved.event, saved };
    }
    await c.query(
      'update cancel_requests set status = $2, decided_by = $3, decided_at = now() where id = $1',
      [id, approve ? 'approved' : 'rejected', deciderId]);
    if (!approve) return { request, event: await getBooking(r.booking_id, c) };
    const res = await cancelBookingTx(c, r.booking_id, deciderId, `по просьбе ${r.by_name}: ${r.reason}`);
    if (!res) return { stale: 'void' };
    return { request, ...res, notify: res.notify.filter(x => x !== request.by) };
  });
}

// Бронь вернули на прежнее время, пока о переносе не написали: прежние ответы участников — обратно,
// если они ещё не ответили заново. statuses: [[person_id, status]]. Возвращает, у скольких вернули.
async function restoreRsvp(bookingId, statuses) {
  const keep = statuses.filter(([, s]) => s !== 'pending');
  if (!keep.length) return 0;
  const r = await pool.query(`
    update booking_participants bp set status = x.status
    from unnest($2::int[], $3::text[]) as x(id, status)
    where bp.booking_id = $1 and bp.person_id = x.id and bp.removed_at is null and bp.status = 'pending'`,
  [bookingId, keep.map(x => x[0]), keep.map(x => x[1])]);
  return r.rowCount;
}

// ============ Ответ на приглашение ============
// answer: accepted | declined. Возвращает бронь или null, если человек в ней не участвует.
// { event, changed } или null — не участник или бронь отменена. Тот же ответ ещё раз ничего не меняет (changed: false).
async function setRsvp(bookingId, userId, answer) {
  const where = `p.id = bp.person_id and p.tg_user_id = $2 and bp.booking_id = $1 and bp.removed_at is null
      and b.id = bp.booking_id and b.deleted_at is null`;
  const changed = (await pool.query(`
    update booking_participants bp set status = $3, responded_at = now()
    from people p, bookings b
    where ${where} and bp.status <> $3`, [bookingId, userId, answer])).rowCount > 0;
  if (!changed && !(await pool.query(`select 1 from booking_participants bp, people p, bookings b where ${where}`, [bookingId, userId])).rowCount) return null;
  return { event: await getBooking(bookingId), changed };
}

// ============ Пользователи и сессии ============
// Пользователь Telegram заводится в users и в справочнике people (если его уже вписывали по @username — связываем).
// Возвращает { id, created, status }: created — вошёл впервые (его нужно показать администратору).
async function upsertTgUser(u) {
  return tx(async c => {
    const row = (await c.query(`
      insert into users (id, first_name, last_name, username) values ($1, $2, $3, $4)
      on conflict (id) do update set first_name = excluded.first_name, last_name = excluded.last_name,
        username = excluded.username, last_seen_at = now()
      returning display_name, status, blocked_by_group, blocked_from, (xmax = 0) as created`,
      [u.id, u.first_name || '', u.last_name || '', u.username || ''])).rows[0];
    const name = row.display_name || [u.first_name, u.last_name].filter(Boolean).join(' ') || (u.username ? '@' + u.username : '');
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
    return { id: u.id, name, created: row.created, status: row.status, byGroup: row.blocked_by_group, blockedFrom: row.blocked_from };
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

async function revokeSession(token) {
  await pool.query('update sessions set revoked_at = now() where token_hash = $1 and revoked_at is null', [hashToken(token)]);
}

const USER_SELECT = `
  select u.id, u.first_name, u.last_name, u.username, u.display_name, u.name_confirmed, u.full_name, u.notify, u.status,
         u.remind_min, u.show_desc, u.default_room_id, u.google_email, u.is_admin, u.as_user, u.blocked_by_group, u.blocked_from, p.id as person_id, p.name as person_name, p.email as person_email,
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
    fullName: r.full_name, // ввёл полное ФИО
    notify: r.notify,
    remindMin: r.remind_min,
    showDesc: r.show_desc,
    defaultRoom: r.default_room_id,
    googleEmail: r.google_email,
    username: r.username,
    status: r.status,
    byGroup: r.blocked_by_group,
    blockedFrom: r.blocked_from,
    appointed: r.is_admin,
    asUser: r.as_user,
    person: r.person_id ? { id: r.person_id, name: r.person_name, email: r.person_email } : null,
    team: r.team,
  };
};

async function getUser(id) {
  return toUser((await pool.query(USER_SELECT + ' where u.id = $1', [id])).rows[0]);
}

// ФИО, под которым человека видят в бронях, подсказках и сводке ужина (проверено сервером)
async function setDisplayName(userId, name) {
  return tx(async c => {
    const u = (await c.query('select first_name, last_name, username from users where id = $1 for update', [userId])).rows[0];
    if (!u) return null;
    const tgName = [u.first_name, u.last_name].filter(Boolean).join(' ');
    const shown = name; // как есть: смена имени в Telegram его не перепишет
    await c.query('update users set display_name = $2, name_confirmed = true, full_name = true where id = $1', [userId, shown]);
    await c.query('update people set name = $2 where tg_user_id = $1', [userId, shown || tgName || (u.username ? '@' + u.username : '')]);
    return true;
  });
}

async function setNotify(userId, on) {
  await pool.query('update users set notify = $2 where id = $1', [userId, on]);
}

async function setRemind(userId, min) {
  await pool.query('update users set remind_min = $2 where id = $1', [userId, min]);
}

async function setShowDesc(userId, on) {
  await pool.query('update users set show_desc = $2 where id = $1', [userId, on]);
}
// кому из них показывать описание встречи в личных приглашениях
async function showDescUsers(ids) {
  if (!ids.length) return new Set();
  const r = await pool.query('select id from users where id = any($1::bigint[]) and show_desc', [ids]);
  return new Set(r.rows.map(x => Number(x.id)));
}

// зал по умолчанию: только открытый; null — без него. false — такого зала нет или он скрыт
async function setDefaultRoom(userId, roomId) {
  const r = await pool.query(`update users set default_room_id = $2 where id = $1
    and ($2::int is null or exists (select 1 from rooms where id = $2 and hidden_at is null))`, [userId, roomId]);
  return r.rowCount > 0;
}

// ============ Напоминания ============
// Кому пора напомнить: автору, тому, кто бронировал, участникам, кто не отказался, и тем, кто нажал «Напомнить», —
// если уведомления включены
// и до начала осталось не больше выбранных минут. Бронь, созданная уже внутри этого окна, не напоминает:
// о ней только что пришло приглашение. Отмечает напоминания отправленными и возвращает их.
async function takeDueReminders() {
  const local = `(now() at time zone '${ROOM_TZ}')`;
  const start = '(b.day + make_interval(mins => b.start_min))';
  const r = await pool.query(`
    with due as (
      select b.id as booking_id, u.id as user_id, ${start} as starts_at
      from bookings b
      join lateral (
        select b.created_by as uid
        union select p.tg_user_id from people p where p.id = b.author_id
        union select p.tg_user_id from booking_participants bp join people p on p.id = bp.person_id
          where bp.booking_id = b.id and bp.removed_at is null and bp.status <> 'declined'
        union select f.user_id from booking_follows f where f.booking_id = b.id
      ) r on r.uid is not null
      join users u on u.id = r.uid
      where b.deleted_at is null and b.day between ${local}::date and ${local}::date + 1
        and u.notify and u.status <> 'blocked' and u.remind_min > 0
        and ${start} > ${local}
        and ${start} - make_interval(mins => u.remind_min) <= ${local}
        and (b.created_at at time zone '${ROOM_TZ}') <= ${start} - make_interval(mins => u.remind_min)
    )
    insert into reminders (booking_id, user_id, starts_at)
    select booking_id, user_id, starts_at from due
    on conflict do nothing
    returning booking_id, user_id, ceil(extract(epoch from starts_at - ${local}) / 60)::int as left_min`);
  return r.rows.map(x => ({ bookingId: x.booking_id, userId: Number(x.user_id), leftMin: x.left_min }));
}

// Напоминания в группы команд, которым пора: у каждой команды своё «за сколько минут»; в одну группу (и тему)
// о встрече — один раз, даже если в ней несколько команд брони. Бронь, сделанная уже позже срока, — без напоминания
async function takeDueTeamReminders() {
  const local = `(now() at time zone '${ROOM_TZ}')`;
  const start = '(b.day + make_interval(mins => b.start_min))';
  const r = await pool.query(`
    with due as (
      select distinct on (b.id, t.chat_id, t.topic_id) b.id as booking_id, t.chat_id, t.topic_id, ${start} as starts_at
      from bookings b join booking_teams bt on bt.booking_id = b.id join teams t on t.id = bt.team_id
      where b.deleted_at is null and b.day between ${local}::date and ${local}::date + 1
        and t.chat_id <> '' and t.remind_min > 0
        and ${start} > ${local}
        and ${start} - make_interval(mins => t.remind_min) <= ${local}
        and (b.created_at at time zone '${ROOM_TZ}') <= ${start} - make_interval(mins => t.remind_min)
      order by b.id, t.chat_id, t.topic_id, t.remind_min desc
    ), ins as (
      insert into team_reminders (booking_id, chat_key, starts_at)
      select booking_id, chat_id || '|' || topic_id, starts_at from due
      on conflict do nothing
      returning booking_id, chat_key
    )
    select d.booking_id, d.chat_id, d.topic_id, ceil(extract(epoch from d.starts_at - ${local}) / 60)::int as left_min
    from due d join ins on ins.booking_id = d.booking_id and ins.chat_key = d.chat_id || '|' || d.topic_id`);
  return r.rows.map(x => ({ bookingId: x.booking_id, chatId: x.chat_id, topicId: x.topic_id, leftMin: x.left_min }));
}

// Пользователь по токену сессии; срок сессии продлевается при использовании
async function sessionUser(token) {
  const h = hashToken(token);
  const r = await pool.query(
    `update sessions set expires_at = now() + make_interval(days => $2::int)
     where token_hash = $1 and expires_at > now() and revoked_at is null returning user_id`, [h, SESSION_DAYS]);
  if (!r.rows[0]) return null;
  pool.query('update users set last_seen_at = now() where id = $1', [r.rows[0].user_id]).catch(() => {});
  return getUser(r.rows[0].user_id);
}

// ============ Администрирование ============
// Все пользователи: сначала ждущие проверки, затем по последнему входу
async function listUsers() {
  const r = await pool.query(`
    select u.id, u.first_name, u.last_name, u.username, u.display_name, u.status, u.notify, u.is_admin, u.blocked_by_group,
           extract(epoch from u.created_at) * 1000 as created_at,
           extract(epoch from u.last_seen_at) * 1000 as last_seen_at,
           extract(epoch from u.status_at) * 1000 as status_at,
           coalesce(t.name, '') as team,
           (select count(*) from bookings b
            where b.deleted_at is null and ${NOT_ENDED}
              and (b.created_by = u.id or b.author_id = p.id)) as upcoming
    from users u
    left join people p on p.tg_user_id = u.id
    left join teams t on t.id = u.team_id
    order by u.status = 'pending' desc, u.last_seen_at desc`);
  return r.rows.map(x => ({
    id: Number(x.id),
    name: x.display_name || [x.first_name, x.last_name].filter(Boolean).join(' ') || (x.username ? '@' + x.username : ''),
    username: x.username, status: x.status, notify: x.notify, team: x.team, appointed: x.is_admin, byGroup: x.blocked_by_group,
    upcoming: Number(x.upcoming),
    createdAt: Math.round(x.created_at), lastSeenAt: Math.round(x.last_seen_at),
    statusAt: x.status_at ? Math.round(x.status_at) : null,
  }));
}

async function countPendingUsers() {
  return Number((await pool.query(`select count(*) as n from users where status = 'pending'`)).rows[0].n);
}

// Назначенные администраторы (главные заданы в ADMIN_TG_IDS и в базе не хранятся)
async function listAppointed() {
  return (await pool.query('select id from users where is_admin')).rows.map(x => Number(x.id));
}
// администраторы в режиме обычного пользователя
async function listAsUser() {
  return (await pool.query('select id from users where as_user')).rows.map(x => Number(x.id));
}
async function setAsUser(id, on) {
  await pool.query('update users set as_user = $2 where id = $1', [id, on]);
}
async function setAppointed(id, on) {
  return (await pool.query('update users set is_admin = $2 where id = $1 returning id', [id, on])).rowCount > 0;
}

async function setUserStatus(id, status, by) {
  const r = await pool.query(
    `update users set status = $2, status_at = now(), status_by = $3, blocked_by_group = false, blocked_from = null where id = $1 returning id`,
    [id, status, by]);
  return r.rowCount > 0;
}

// Кого проверять по группе: подтверждённых, ждущих проверки и заблокированных проверкой (вдруг вернулись)
async function listGroupCheck() {
  const r = await pool.query(`
    select u.id, u.status, u.blocked_by_group, ${userName('u')} as name, p.id as person_id, p.in_group
    from users u left join people p on p.tg_user_id = u.id
    where u.status in ('approved', 'pending') or (u.status = 'blocked' and u.blocked_by_group) order by u.id`);
  return r.rows.map(x => ({ id: Number(x.id), name: x.name, status: x.status, byGroup: x.blocked_by_group,
    personId: x.person_id, inGroup: !!x.in_group }));
}

// Блокировка: сессии отзываются, будущие брони, которые человек создал или в которых он автор, отменяются,
// его открытые просьбы об отмене закрываются. Возвращает [{ event, notify }] по отменённым броням.
// by = null и byGroup — заблокировала проверка группы.
async function blockUser(id, by, { byGroup = false, reason = 'пользователь заблокирован' } = {}) {
  return tx(async c => {
    const r = await c.query(
      `update users set status = 'blocked', status_at = now(), status_by = $2, blocked_by_group = $3,
         blocked_from = case when $3 then status end where id = $1 returning id`,
      [id, by, byGroup]);
    if (!r.rows[0]) return null;
    await c.query('update sessions set revoked_at = now() where user_id = $1 and revoked_at is null', [id]);
    return cancelOwnTx(c, id, by, reason);
  });
}

async function cancelOwnTx(c, id, by, reason) {
  await c.query(
    `update cancel_requests set status = 'void', decided_by = $2, decided_at = now() where requested_by = $1 and status = 'pending'`,
    [id, by]);
  const own = await c.query(`
    select b.id from bookings b left join people p on p.id = b.author_id
    where b.deleted_at is null and ${NOT_ENDED} and (b.created_by = $1 or p.tg_user_id = $1)
    order by b.day, b.start_min`, [id]);
  const cancelled = [];
  for (const { id: bid } of own.rows) {
    const res = await cancelBookingTx(c, bid, by, reason);
    if (res) cancelled.push({ ...res, notify: res.notify.filter(x => x !== id) });
  }
  return cancelled;
}

// Удаление насовсем: будущие брони отменяются, как при блокировке, а потом стирается сам пользователь —
// сессии, лента, напоминания, его просьбы об отмене. Запись в справочнике (имя, @username) остаётся без привязки:
// на неё ссылаются прошедшие брони; Telegram id переходит в tg_id, чтобы сверка и упоминания его знали.
// Зайдёт снова — появится новым пользователем. Возвращает [{ event, notify }] или null, если такого нет.
async function deleteUser(id, by, reason = 'пользователь удалён') {
  return tx(async c => {
    if (!(await c.query('select 1 from users where id = $1 for update', [id])).rows[0]) return null;
    const cancelled = await cancelOwnTx(c, id, by, reason);
    await c.query('update people set tg_id = coalesce(tg_id, $1) where tg_user_id = $1', [id]);
    for (const t of ['notifications', 'reminders']) await c.query(`delete from ${t} where user_id = $1`, [id]);
    await c.query('delete from cancel_requests where requested_by = $1', [id]);
    await c.query('delete from users where id = $1', [id]);
    return cancelled;
  });
}

// Снимает блокировку проверки группы: подтверждённый снова подтверждён, ждавший проверки — снова ждёт,
// если keepPending (доступ не по группе), иначе тоже подтверждён. Возвращает новый статус или null, если снимать нечего.
async function reopenGroupBlock(id, keepPending) {
  const r = await pool.query(`
    update users set status = case when blocked_from = 'pending' and $2 then 'pending' else 'approved' end,
      status_at = now(), status_by = null, blocked_by_group = false, blocked_from = null
    where id = $1 and status = 'blocked' and blocked_by_group returning status`, [id, keepPending]);
  return r.rows[0]?.status || null;
}

// ============ Участники группы ============
// Вступил в группу, вышел из неё (обновление chat_member) или написал в ней: помечаем человека в справочнике,
// а нового — заводим, чтобы его можно было позвать на встречу до первого входа. Возвращает true, если отметка поменялась.
async function markGroupMember(u, inGroup) {
  const name = [u.first_name, u.last_name].filter(Boolean).join(' ') || (u.username ? '@' + u.username : '');
  const email = u.username ? '@' + u.username : '';
  return tx(async c => {
    let p = (await c.query('select id, in_group from people where tg_user_id = $1 or tg_id = $1 order by tg_user_id nulls last limit 1', [u.id])).rows[0];
    if (!p && email) {
      p = (await c.query('select id, in_group from people where lower(email) = lower($1) and tg_user_id is null order by id limit 1', [email])).rows[0];
    }
    if (p) {
      await c.query(`update people set in_group = $2, tg_id = coalesce(tg_id, $3),
        name = case when name = '' then $4 else name end where id = $1`, [p.id, inGroup, u.id, name]);
      return p.in_group !== inGroup;
    }
    if (inGroup) {
      await c.query(
        `insert into people (name, email, key, tg_id, in_group) values ($1, $2, $3, $4, true)
         on conflict (key) do update set in_group = true, tg_id = excluded.tg_id`, [name, email, 'tg:' + u.id, u.id]);
    }
    return inGroup;
  });
}

// Импорт списка @username администратором. Возвращает { added, marked } — новых и уже известных.
async function importGroupPeople(usernames) {
  return tx(async c => {
    let added = 0, marked = 0;
    for (const u of usernames) {
      const email = '@' + u;
      const r = await c.query(`update people set in_group = true where lower(email) = lower($1) returning id`, [email]);
      if (r.rowCount) { marked++; continue; }
      await c.query(`insert into people (name, email, key, in_group) values ('', $1, $2, true)
        on conflict (key) do update set in_group = true`, [email, 'e:' + email.toLowerCase()]);
      added++;
    }
    return { added, marked };
  });
}

// Кого из справочника проверять сверкой: не пользователи, но Telegram id известен (вступали в группу, удалённые)
async function listPeopleCheck() {
  const r = await pool.query(`
    select id, tg_id, coalesce(nullif(name, ''), email) as name, in_group from people
    where tg_user_id is null and tg_id is not null order by id`);
  return r.rows.map(x => ({ id: x.id, tgId: Number(x.tg_id), name: x.name, inGroup: x.in_group }));
}

async function setInGroup(personId, on) {
  await pool.query('update people set in_group = $2 where id = $1', [personId, on]);
}

// Участники группы для админки. checkable — сверка может проверить (известен Telegram id), иначе только @username
async function listGroupPeople() {
  const r = await pool.query(`
    select p.id, p.name, p.email, p.tg_user_id, p.tg_id, u.status
    from people p left join users u on u.id = p.tg_user_id
    where p.in_group order by lower(coalesce(nullif(p.name, ''), p.email))`);
  return r.rows.map(x => ({ id: x.id, name: x.name, email: x.email, user: !!x.tg_user_id, status: x.status || '',
    checkable: !!(x.tg_user_id || x.tg_id) }));
}

// Убрать из участников: человек остаётся в справочнике (на него могут ссылаться брони), но не подсказывается как участник
async function removeGroupPerson(id) {
  return (await pool.query('update people set in_group = false where id = $1 and in_group returning id', [id])).rowCount > 0;
}

async function countGroupPeople() {
  return Number((await pool.query('select count(*) as n from people where in_group')).rows[0].n);
}

// ============ Лента уведомлений ============
// Пишет запись каждому из ids (кроме заблокированных). Возвращает тех, кто не выключил сообщения бота.
async function addNotifications(ids, n) {
  const r = await pool.query(`select id, notify from users where id = any($1) and status <> 'blocked'`, [ids]);
  if (!r.rows.length) return [];
  await pool.query(`
    insert into notifications (user_id, kind, title, event, note)
    select unnest($1::bigint[]), $2, $3, $4, $5`,
  [r.rows.map(x => x.id), n.kind, n.title, n.event ? JSON.stringify(n.event) : null, n.note || '']);
  return r.rows.filter(x => x.notify).map(x => Number(x.id));
}

// Лента пользователя, новые сверху, страницами по 30; unread — сколько непрочитанных всего
async function listNotifications(userId, before = 0, limit = 30) {
  const r = await pool.query(`
    select id, kind, title, event, note, read_at is not null as read, extract(epoch from created_at) * 1000 as at
    from notifications where user_id = $1 and ($2 = 0 or id < $2) order by id desc limit $3`, [userId, before, limit + 1]);
  const unread = await pool.query('select count(*) as n from notifications where user_id = $1 and read_at is null', [userId]);
  return {
    items: r.rows.slice(0, limit).map(x => ({
      id: Number(x.id), kind: x.kind, title: x.title, event: x.event, note: x.note, read: x.read, at: Math.round(x.at),
    })),
    more: r.rows.length > limit,
    unread: Number(unread.rows[0].n),
  };
}

// Отмечает прочитанными все записи до upTo включительно
async function readNotifications(userId, upTo) {
  await pool.query('update notifications set read_at = now() where user_id = $1 and id <= $2 and read_at is null', [userId, upTo]);
}

// ============ Журнал сверок с группой ============
async function addGroupCheck(r) {
  await pool.query(`
    insert into group_checks (kind, by_user, checked, failed, cancelled, blocked, unblocked, skipped, results, error, ms, people, team, team_id)
    values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
  [r.kind, r.by || null, r.checked || 0, r.failed || 0, r.cancelled || 0, JSON.stringify(r.blocked || []),
    JSON.stringify(r.unblocked || []), JSON.stringify(r.skipped || []), JSON.stringify(r.results || []), r.error || '', r.ms || 0, JSON.stringify(r.people || {}), r.team || '', r.teamId || null]);
}

// Записи журнала, новые сверху, страницами. changes — только те, где кого-то заблокировали, разблокировали или была ошибка.
// teamId — только записи этой команды (журнал для её владельца)
async function listGroupChecks({ before = 0, changes = false, limit = 30, teamId = null } = {}) {
  const r = await pool.query(`
    select g.*, extract(epoch from g.at) * 1000 as at_ms,
           coalesce(nullif(u.display_name, ''), nullif(trim(u.first_name || ' ' || u.last_name), ''), '@' || u.username) as by_name
    from group_checks g left join users u on u.id = g.by_user
    where ($1 = 0 or g.id < $1) and ($4::int is null or g.team_id = $4)
      and (not $2 or g.error <> '' or g.blocked <> '[]' or g.unblocked <> '[]' or g.failed > 0
        or coalesce(g.people->'added', '[]') <> '[]' or coalesce(g.people->'removed', '[]') <> '[]')
    order by g.id desc limit $3`, [before, changes, limit + 1, teamId]);
  return {
    checks: r.rows.slice(0, limit).map(x => ({
      id: Number(x.id), at: Math.round(x.at_ms), kind: x.kind, byName: x.by_name || '',
      checked: x.checked, failed: x.failed, cancelled: x.cancelled,
      blocked: x.blocked, unblocked: x.unblocked, skipped: x.skipped, results: x.results, error: x.error, ms: x.ms, people: x.people, team: x.team,
    })),
    more: r.rows.length > limit,
  };
}

// ============ Настройки ============
async function getSettings() {
  const r = await pool.query('select key, value from settings');
  return Object.fromEntries(r.rows.map(x => [x.key, x.value]));
}

async function setSettings(values, by) {
  await tx(async c => {
    for (const [key, value] of Object.entries(values)) {
      await c.query(
        `insert into settings (key, value, updated_by) values ($1, $2, $3)
         on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = excluded.updated_by`,
        [key, String(value), by]);
    }
  });
}

// ============ Ожидание освобождения ============
const LOCAL_NOW = `(now() at time zone '${ROOM_TZ}')`;
const WATCH_LIMIT = 20;
const watchRow = r => ({ id: r.id, userId: Number(r.user_id), date: r.date, start: r.start_min, end: r.end_min,
  room: { id: r.room_id, name: r.room_name } });
const WATCH_COLS = `w.id, w.user_id, to_char(w.day, 'YYYY-MM-DD') as date, w.start_min, w.end_min, w.room_id, rm.name as room_name`;

async function listWatches(userId) {
  const r = await pool.query(`select ${WATCH_COLS} from slot_watches w join rooms rm on rm.id = w.room_id
    where w.user_id = $1 and w.day + make_interval(mins => w.start_min) > ${LOCAL_NOW} order by w.day, w.start_min`, [userId]);
  return r.rows.map(watchRow);
}
// Ждать можно время в зале room (не указан — первый открытый зал).
// { ok } | { past } — время уже наступило | { free } — и так свободно | { limit } — слишком много ожиданий
async function addWatch(userId, { date, start, end, room }) {
  const r = await pool.query(`select
      ($1::date + make_interval(mins => $2)) <= ${LOCAL_NOW} as past,
      x.id as room_id,
      exists (select 1 from bookings where day = $1 and start_min < $3 and $2 < end_min and deleted_at is null and room_id = x.id) as busy,
      (select count(*)::int from slot_watches where user_id = $4 and day + make_interval(mins => start_min) > ${LOCAL_NOW}) as n
    from (select coalesce($5::int, (select id from rooms where hidden_at is null order by id limit 1)) as id) x`,
  [date, start, end, userId, room ?? null]);
  const x = r.rows[0];
  if (x.past) return { past: true };
  if (!x.busy) return { free: true };
  if (x.n >= WATCH_LIMIT) return { limit: true };
  await pool.query(`insert into slot_watches (user_id, day, start_min, end_min, room_id) values ($1, $2, $3, $4, $5) on conflict do nothing`,
    [userId, date, start, end, x.room_id]);
  return { ok: true };
}
async function removeWatch(userId, id) {
  return (await pool.query('delete from slot_watches where id = $1 and user_id = $2', [id, userId])).rowCount > 0;
}
// Забирает ожидания, чьё время теперь целиком свободно (их удаляем — сообщаем один раз); прошедшие просто удаляет
async function takeFreedWatches() {
  await pool.query(`delete from slot_watches where day + make_interval(mins => start_min) <= ${LOCAL_NOW}`);
  const r = await pool.query(`with w as (
      delete from slot_watches w where not exists (
        select 1 from bookings b where b.day = w.day and b.start_min < w.end_min and w.start_min < b.end_min and b.deleted_at is null
          and b.room_id = w.room_id)
      returning *)
    select ${WATCH_COLS} from w join rooms rm on rm.id = w.room_id`);
  return r.rows.map(watchRow);
}
// Человек сам забронировал это время в этом зале — ждать его освобождения больше незачем
async function dropOwnWatches(userId, { date, start, end, room }) {
  if (!room) return false;
  return (await pool.query('delete from slot_watches where user_id = $1 and day = $2 and start_min < $4 and $3 < end_min and room_id = $5',
    [userId, date, start, end, room.id])).rowCount > 0;
}

// ============ Залы ============
// upcoming — сколько ещё не закончившихся броней в зале
async function listRooms() {
  const r = await pool.query(`
    select r.id, r.name, r.hidden_at is not null as hidden,
           (select count(*)::int from bookings b where b.room_id = r.id and b.deleted_at is null and ${NOT_ENDED}) as upcoming
    from rooms r order by r.id`);
  return r.rows;
}
// { room } | { exists } — зал с таким названием уже есть (может быть скрытым)
async function addRoom(name) {
  try {
    return { room: (await pool.query('insert into rooms (name) values ($1) returning id', [name])).rows[0] };
  } catch (e) { if (e.code === '23505') return { exists: true }; throw e; }
}
// name — новое название, hidden — скрыть или вернуть. { ok } | { gone } | { exists } | { last } — последний открытый зал не скрыть
async function updateRoom(id, { name, hidden }) {
  return tx(async c => {
    const r = (await c.query('select hidden_at is not null as hidden from rooms where id = $1 for update', [id])).rows[0];
    if (!r) return { gone: true };
    if (hidden === true && !r.hidden) {
      const open = (await c.query('select count(*)::int as n from rooms where hidden_at is null')).rows[0].n;
      if (open <= 1) return { last: true };
    }
    if (name !== undefined) {
      const dup = (await c.query('select 1 from rooms where lower(name) = lower($1) and id <> $2', [name, id])).rows[0];
      if (dup) return { exists: true };
      await c.query('update rooms set name = $2 where id = $1', [id, name]);
    }
    if (hidden !== undefined) await c.query('update rooms set hidden_at = case when $2 then coalesce(hidden_at, now()) end where id = $1', [id, hidden]);
    return { ok: true };
  });
}

// ============ Команды ============
// Все команды с владельцем и составом; кому какие видны, решает сервер. Сверху — «Все», затем недавно выбранные в бронях.
// У «Все» состав — участники группы без исключённых, excluded — исключённые (тоже только те, кто в группе).
const PERSON_JSON = `'id', p.id, 'name', p.name, 'email', p.email, 'tg', p.tg_user_id`;
const PERSON_ORDER = 'lower(coalesce(nullif(p.name, \'\'), p.email)), p.id';
async function listTeams(id = null) {
  const r = await pool.query(`
    select t.id, t.name, t.kind, t.owner_id, ${userName('o')} as owner_name, t.chat_id, t.topic_id, t.show_desc, t.chat_sync, t.remind_min,
           case when t.kind = 'all' then
             coalesce((select json_agg(json_build_object(${PERSON_JSON}, 'manager', false) order by ${PERSON_ORDER})
                       from people p where p.in_group
                         and not exists (select 1 from team_excluded x where x.team_id = t.id and x.person_id = p.id)), '[]')
           else
             coalesce((select json_agg(json_build_object(${PERSON_JSON}, 'manager', m.is_manager) order by m.added_at, p.id)
                       from team_members m join people p on p.id = m.person_id where m.team_id = t.id), '[]')
           end as members,
           case when t.kind = 'all' then
             coalesce((select json_agg(json_build_object(${PERSON_JSON}) order by ${PERSON_ORDER})
                       from team_excluded x join people p on p.id = x.person_id where x.team_id = t.id and p.in_group), '[]')
           end as excluded
    from teams t left join users o on o.id = t.owner_id
    where $1::int is null or t.id = $1
    order by t.kind = 'all' desc, t.last_used_at desc nulls last, t.use_count desc, lower(t.name)`, [id]);
  const person = m => ({ ...m, tg: m.tg ? Number(m.tg) : null });
  return r.rows.map(t => ({
    id: t.id, name: t.name, kind: t.kind, owner: t.owner_id ? { id: Number(t.owner_id), name: t.owner_name } : null,
    members: t.members.map(person),
    ...(t.excluded ? { excluded: t.excluded.map(person) } : {}),
    chat: t.chat_id ? { id: t.chat_id, topic: t.topic_id, desc: t.show_desc, sync: t.chat_sync, remind: t.remind_min } : null,
  }));
}
async function setTeamChat(id, chatId, topicId, desc, sync, remind = 10) {
  await pool.query('update teams set chat_id = $2, topic_id = $3, show_desc = $4, chat_sync = $5, remind_min = $6 where id = $1',
    [id, chatId, topicId, !!chatId && desc, !!chatId && sync, remind]);
}
// Команды, чей состав ведёт их группа: [{ id, name, chatId, ownerId, members: [{ id, name, tg }] }]; chatId — только эта группа.
// tg — Telegram id участника (вошедшего или известного по группе); без него сверка человека не проверит
async function syncTeams(chatId = null) {
  const r = await pool.query(`
    select t.id, t.name, t.chat_id, t.owner_id,
           coalesce((select json_agg(json_build_object('id', p.id, 'name', coalesce(nullif(p.name, ''), p.email), 'tg', coalesce(p.tg_user_id, p.tg_id))
                     order by p.id) from team_members m join people p on p.id = m.person_id where m.team_id = t.id), '[]') as members
    from teams t where t.chat_sync and t.chat_id <> '' and t.kind <> 'all' and ($1::text is null or t.chat_id = $1)
    order by t.id`, [chatId]);
  return r.rows.map(t => ({ id: t.id, name: t.name, chatId: t.chat_id, ownerId: t.owner_id ? Number(t.owner_id) : null,
    members: t.members.map(m => ({ ...m, tg: m.tg ? Number(m.tg) : null })) }));
}
// Человек вступил в группу команды или написал в ней — в состав; в справочнике заводим, если его там нет.
// Возвращает имя добавленного или null, если он уже в команде
async function addTeamMemberTg(teamId, u) {
  const name = [u.first_name, u.last_name].filter(Boolean).join(' ') || (u.username ? '@' + u.username : '');
  const email = u.username ? '@' + u.username : '';
  return tx(async c => {
    let p = (await c.query('select id, name, email from people where tg_user_id = $1 or tg_id = $1 order by tg_user_id nulls last limit 1', [u.id])).rows[0];
    if (!p && email) p = (await c.query('select id, name, email from people where lower(email) = lower($1) and tg_user_id is null order by id limit 1', [email])).rows[0];
    if (p) await c.query(`update people set tg_id = coalesce(tg_id, $2), name = case when name = '' then $3 else name end where id = $1`, [p.id, u.id, name]);
    else {
      p = (await c.query(`insert into people (name, email, key, tg_id) values ($1, $2, $3, $4)
        on conflict (key) do update set tg_id = excluded.tg_id returning id, name, email`, [name, email, 'tg:' + u.id, u.id])).rows[0];
    }
    const r = await c.query('insert into team_members (team_id, person_id) values ($1, $2) on conflict do nothing', [teamId, p.id]);
    return r.rowCount ? (p.name || p.email || name) : null;
  });
}
// Вышел из группы команды — из состава (владельца не трогаем). Возвращает имя убранного или null
async function removeTeamMemberTg(teamId, tgId) {
  const r = await pool.query(`
    delete from team_members m using people p, teams t
    where m.team_id = $1 and t.id = m.team_id and p.id = m.person_id and coalesce(p.tg_user_id, p.tg_id) = $2
      and (t.owner_id is null or coalesce(p.tg_user_id, 0) <> t.owner_id)
    returning coalesce(nullif(p.name, ''), p.email) as name`, [teamId, tgId]);
  return r.rows[0]?.name || null;
}
// группы команд: [{ name, chatId, topicId, desc }] — только у тех, где группа указана; desc — показывать описание встречи
async function teamChats(ids) {
  if (!ids.length) return [];
  const r = await pool.query(`select name, chat_id, topic_id, show_desc from teams where id = any($1::int[]) and chat_id <> ''`, [ids]);
  return r.rows.map(t => ({ name: t.name, chatId: t.chat_id, topicId: t.topic_id, desc: t.show_desc }));
}
const getTeam = async id => (await listTeams(id))[0] || null;
// занято ли название: видимые всем — среди всех видимых, скрытые — среди скрытых того же владельца
async function teamNameTaken(c, name, kind, ownerId, exceptId) {
  const r = await c.query(`
    select 1 from teams where lower(name) = lower($1) and id <> $4
      and (case when $2 = 'hidden' then kind = 'hidden' and owner_id = $3 else kind <> 'hidden' end)`,
  [name, kind, ownerId, exceptId || 0]);
  return !!r.rows[0];
}
// Новая команда; владелец сразу в составе. { team } | { exists }
async function addTeam(name, kind, ownerId) {
  const id = await tx(async c => {
    if (await teamNameTaken(c, name, kind, ownerId)) return null;
    const t = (await c.query('insert into teams (name, kind, owner_id) values ($1, $2, $3) returning id', [name, kind, ownerId])).rows[0].id;
    await c.query(`insert into team_members (team_id, person_id, added_by) select $1, id, $2 from people where tg_user_id = $2`, [t, ownerId]);
    return t;
  });
  return id ? { team: await getTeam(id) } : { exists: true };
}
// Переименовать, сменить тип или владельца (ownerId — пользователь из состава). { ok } | { gone } | { exists } | { notMember }
async function updateTeam(id, { name, kind, ownerId }) {
  return tx(async c => {
    const t = (await c.query('select name, kind, owner_id from teams where id = $1 for update', [id])).rows[0];
    if (!t) return { gone: true };
    if (ownerId !== undefined) {
      const m = (await c.query(
        'select 1 from team_members m join people p on p.id = m.person_id where m.team_id = $1 and p.tg_user_id = $2', [id, ownerId])).rows[0];
      if (!m) return { notMember: true };
    }
    const next = { name: name ?? t.name, kind: kind ?? t.kind, owner: ownerId ?? t.owner_id };
    if ((name !== undefined || kind !== undefined || ownerId !== undefined)
      && await teamNameTaken(c, next.name, next.kind, next.owner, id)) return { exists: true };
    await c.query('update teams set name = $2, kind = $3, owner_id = $4 where id = $1', [id, next.name, next.kind, next.owner]);
    // новый владелец больше не менеджер — у него и так все права
    if (ownerId !== undefined) {
      await c.query(`update team_members m set is_manager = false from people p
        where m.team_id = $1 and p.id = m.person_id and p.tg_user_id = $2`, [id, ownerId]);
    }
    return { ok: true };
  });
}
// Удалить команду: у её броней команды больше нет. Возвращает id этих броней (чтобы разослать их заново) или null
async function deleteTeam(id) {
  return tx(async c => {
    const ids = (await c.query('select booking_id from booking_teams where team_id = $1', [id])).rows.map(r => r.booking_id);
    const r = await c.query('delete from teams where id = $1', [id]);
    return r.rowCount ? ids : null;
  });
}
// Добавить людей в состав: как участников брони — по id из справочника, @username, email или имени
async function addTeamMembers(id, people, byUserId) {
  return tx(async c => {
    for (const p of people) {
      const pid = await resolvePerson(c, p);
      if (pid) await c.query('insert into team_members (team_id, person_id, added_by) values ($1, $2, $3) on conflict do nothing', [id, pid, byUserId]);
    }
  });
}
// Вступить самому (в публичную команду)
async function joinTeam(id, userId) {
  await pool.query(`insert into team_members (team_id, person_id, added_by) select $1, id, $2 from people where tg_user_id = $2
    on conflict do nothing`, [id, userId]);
}
// personIds — один id или массив
async function removeTeamMember(id, personIds) {
  return (await pool.query('delete from team_members where team_id = $1 and person_id = any($2::int[])', [id, [].concat(personIds)])).rowCount > 0;
}
async function setTeamManager(id, personIds, on) {
  return (await pool.query('update team_members set is_manager = $3 where team_id = $1 and person_id = any($2::int[])',
    [id, [].concat(personIds), !!on])).rowCount > 0;
}
// Избранные команды пользователя: id
async function listFavoriteTeams(userId) {
  return (await pool.query('select team_id from team_favorites where user_id = $1', [userId])).rows.map(r => r.team_id);
}
async function setTeamFavorite(userId, teamId, on) {
  if (on) await pool.query('insert into team_favorites (user_id, team_id) values ($1, $2) on conflict do nothing', [userId, teamId]);
  else await pool.query('delete from team_favorites where user_id = $1 and team_id = $2', [userId, teamId]);
}
// Состав всех команд: id команды -> id людей (у «Все» — участники группы без исключённых)
async function teamMembership() {
  const r = await pool.query(`
    select t.id, case when t.kind = 'all'
      then array(select p.id from people p where p.in_group
                 and not exists (select 1 from team_excluded x where x.team_id = t.id and x.person_id = p.id))
      else array(select m.person_id from team_members m where m.team_id = t.id) end as ids
    from teams t`);
  return new Map(r.rows.map(x => [x.id, x.ids]));
}
// Состав команды изменился (состав в базе уже новый): в её ещё не начавшиеся брони — вступивших, из них — ушедших,
// если они там через команду, не автор и не в другой команде этой брони. Возвращает изменённые брони:
// [{ id, added: [id людей], removed: [...] }]
async function applyTeamChange(teamId, added, removed) {
  return tx(async c => {
    const list = (await c.query(`
      select b.id, b.author_id from bookings b join booking_teams bt on bt.booking_id = b.id
      where bt.team_id = $1 and b.deleted_at is null and (b.day + make_interval(mins => b.start_min)) > ${LOCAL_NOW}
      order by b.day, b.start_min for update of b`, [teamId])).rows;
    const out = [];
    for (const b of list) {
      // вступивший — в конец списка; кого раньше убрали из брони, возвращаем; кто уже в ней, остаётся как был
      const add = added.length ? (await c.query(`
        insert into booking_participants (booking_id, person_id, pos, status, by_team)
        select $1, x.id, (select coalesce(max(pos), 0) from booking_participants where booking_id = $1) + x.n,
               case when x.id = $3 then 'accepted' else 'pending' end, true
        from unnest($2::int[]) with ordinality as x(id, n)
        on conflict (booking_id, person_id) do update set removed_at = null, status = excluded.status, responded_at = null,
          by_team = true, pos = excluded.pos
          where booking_participants.removed_at is not null
        returning person_id`, [b.id, added, b.author_id])).rows.map(x => x.person_id) : [];
      const rm = removed.length ? (await c.query(`
        update booking_participants bp set removed_at = now()
        where bp.booking_id = $1 and bp.person_id = any($2::int[]) and bp.removed_at is null and bp.by_team
          and bp.person_id is distinct from $3 and not ${IN_BOOKING_TEAMS('bp.booking_id', 'bp.person_id')}
        returning person_id`, [b.id, removed, b.author_id])).rows.map(x => x.person_id) : [];
      if (!add.length && !rm.length) continue;
      await c.query('update bookings set updated_at = now() where id = $1', [b.id]);
      out.push({ id: b.id, added: add, removed: rm });
    }
    return out;
  });
}
// Telegram id вошедших и не заблокированных: id человека -> id пользователя
async function tgOfPeople(ids) {
  const r = await pool.query(`select p.id, p.tg_user_id from people p join users u on u.id = p.tg_user_id
    where p.id = any($1::int[]) and u.status <> 'blocked'`, [ids]);
  return new Map(r.rows.map(x => [x.id, Number(x.tg_user_id)]));
}
// «Все»: исключить людей (on) или вернуть
async function setTeamExcluded(id, personIds, on, byUserId) {
  if (on) {
    await pool.query(`insert into team_excluded (team_id, person_id, added_by) select $1, unnest($2::int[]), $3
      on conflict do nothing`, [id, personIds, byUserId]);
  } else {
    await pool.query('delete from team_excluded where team_id = $1 and person_id = any($2::int[])', [id, personIds]);
  }
}

// ============ «Напомнить о встрече» ============
// Брони, о которых человек просил напомнить, — ещё не закончившиеся
async function listFollows(userId) {
  const r = await pool.query(`
    select f.booking_id from booking_follows f join bookings b on b.id = f.booking_id
    where f.user_id = $1 and b.deleted_at is null and b.day + make_interval(mins => b.end_min) > ${LOCAL_NOW}`, [userId]);
  return r.rows.map(x => x.booking_id);
}
async function setFollow(userId, bookingId, on) {
  if (on) await pool.query('insert into booking_follows (booking_id, user_id) values ($1, $2) on conflict do nothing', [bookingId, userId]);
  else await pool.query('delete from booking_follows where booking_id = $1 and user_id = $2', [bookingId, userId]);
}

// ============ Google Meet ============
async function setGoogleEmail(userId, email) {
  await pool.query('update users set google_email = $2 where id = $1', [userId, email]);
}
// Google-адреса людей по их Telegram: из профиля, иначе адрес в справочнике участников
async function googleEmails(tgIds) {
  const ids = tgIds.filter(Boolean).map(Number);
  if (!ids.length) return new Map();
  const r = await pool.query(`select u.id, coalesce(nullif(u.google_email, ''), nullif(p.email, ''), '') as email
    from users u left join people p on p.tg_user_id = u.id where u.id = any($1::bigint[])`, [ids]);
  return new Map(r.rows.map(x => [Number(x.id), x.email]));
}
// Встреча Google брони: { space, uri, ended } или null — ещё не создана
async function getMeet(bookingId) {
  const r = (await pool.query(`select meet_space, meet_uri, meet_ended_at is not null as ended, meet_space_open
    from bookings where id = $1`, [bookingId])).rows[0];
  return r?.meet_space ? { space: r.meet_space, uri: r.meet_uri, ended: r.ended, open: r.meet_space_open } : null;
}
// Встреча серии в этот день (первая по времени) или null
async function seriesOnDay(seriesId, ymd) {
  const r = await pool.query(`select id from bookings where series_id = $1 and day = $2 and deleted_at is null
    order by start_min limit 1`, [seriesId, ymd]);
  return r.rows[0] ? getBooking(r.rows[0].id) : null;
}
// встреча Google теперь с таким доступом
async function setMeetOpen(bookingId, open) {
  await pool.query('update bookings set meet_space_open = $2 where id = $1', [bookingId, open]);
}
// Запомнить созданную встречу, если её ещё нет; вернуть ту, что в брони (вдруг успели создать раньше)
async function setMeet(bookingId, space, uri, open) {
  await pool.query(`update bookings set meet_space = $2, meet_uri = $3, meet_space_open = $4
    where id = $1 and meet_space is null`, [bookingId, space, uri, open]);
  return getMeet(bookingId);
}
// бронь продлили после завершения созвона — завершится снова в новый конец
async function reopenMeet(bookingId) {
  await pool.query('update bookings set meet_ended_at = null where id = $1', [bookingId]);
}
// адреса, уже добавленные в участники встречи: Map(email → cohost)
async function meetMembers(bookingId) {
  const r = await pool.query('select email, cohost from meet_members where booking_id = $1', [bookingId]);
  return new Map(r.rows.map(x => [x.email, x.cohost]));
}
async function addMeetMember(bookingId, email, cohost) {
  await pool.query(`insert into meet_members (booking_id, email, cohost) values ($1, $2, $3)
    on conflict (booking_id, email) do update set cohost = meet_members.cohost or excluded.cohost`, [bookingId, email, cohost]);
}
async function logMeetJoin(bookingId, userId, email) {
  await pool.query('insert into meet_joins (booking_id, user_id, email) values ($1, $2, $3)', [bookingId, userId, email]);
}
// Кто подключался: [{ userId, name, email, at }] — каждый по последнему разу, по времени
async function listMeetJoins(bookingId) {
  const r = await pool.query(`select distinct on (j.user_id) j.user_id, ${userName('u')} as name, j.email,
      round(extract(epoch from j.at) * 1000) as at
    from meet_joins j join users u on u.id = j.user_id where j.booking_id = $1 order by j.user_id, j.at desc`, [bookingId]);
  return r.rows.map(x => ({ userId: Number(x.user_id), name: x.name, email: x.email, at: Number(x.at) })).sort((a, b) => a.at - b.at);
}
// Созвоны, которые пора завершить: бронь закончилась или отменена. Отмечает их завершёнными и возвращает [{ id, space }]
async function takeDueMeetEnds() {
  const r = await pool.query(`update bookings b set meet_ended_at = now()
    where b.meet_space is not null and b.meet_ended_at is null and (b.deleted_at is not null or not ${NOT_ENDED})
    returning b.id, b.meet_space`);
  return r.rows.map(x => ({ id: x.id, space: x.meet_space }));
}
// Кому напомнить подключиться к созвону: прошло NUDGE_AFTER минут от начала, бронь с Meet и включённым напоминанием,
// встреча ещё идёт. Автор и участники, кто не отказался и так и не нажал «Подключиться», — каждому один раз.
// Бронь, сделанная уже позже этого срока, — без напоминания. Отмечает их и возвращает [{ bookingId, userId }]
const NUDGE_AFTER = 3;
async function takeDueMeetNudges() {
  const local = `(now() at time zone '${ROOM_TZ}')`;
  const nudgeAt = `(b.day + make_interval(mins => b.start_min + ${NUDGE_AFTER}))`;
  const r = await pool.query(`
    with due as (
      select b.id as booking_id, u.id as user_id
      from bookings b
      join lateral (
        select p.tg_user_id as uid from booking_participants bp join people p on p.id = bp.person_id
          where bp.booking_id = b.id and bp.removed_at is null and bp.status <> 'declined'
        union select p.tg_user_id from people p where p.id = b.author_id and not exists (
          select 1 from booking_participants bp where bp.booking_id = b.id and bp.person_id = p.id
            and bp.removed_at is null and bp.status = 'declined')
      ) r on r.uid is not null
      join users u on u.id = r.uid
      where b.meet and b.meet_nudge and b.deleted_at is null and b.ended_at is null
        and b.day = ${local}::date and ${nudgeAt} <= ${local} and ${NOT_ENDED}
        and (b.created_at at time zone '${ROOM_TZ}') <= ${nudgeAt}
        and u.notify and u.status <> 'blocked'
        and not exists (select 1 from meet_joins j where j.booking_id = b.id and j.user_id = u.id)
    )
    insert into meet_nudges (booking_id, user_id) select booking_id, user_id from due
    on conflict do nothing
    returning booking_id, user_id`);
  return r.rows.map(x => ({ bookingId: x.booking_id, userId: Number(x.user_id) }));
}
// «Уже подключился» в напоминании. false — напоминания этому человеку не было
async function meetNudgeJoined(bookingId, userId) {
  const r = await pool.query(`insert into meet_nudges (booking_id, user_id, joined_at) values ($1, $2, now())
    on conflict (booking_id, user_id) do update set joined_at = coalesce(meet_nudges.joined_at, now())`, [bookingId, userId]);
  return r.rowCount > 0;
}

module.exports = {
  pool, migrate, directory,
  listBookings, getBooking, saveBooking, cancelBooking,
  saveSeries, saveSeriesFrom, cancelSeriesFrom, setSeriesRsvp, setBookingEnd,
  createCancelRequest, getCancelRequest, decideCancelRequest, setRsvp, restoreRsvp,
  upsertTgUser, getUser, setDisplayName, setNotify, setRemind, setShowDesc, showDescUsers, setDefaultRoom, createSession, revokeSession, sessionUser,
  takeDueReminders, listAppointed, setAppointed,
  listUsers, countPendingUsers, setUserStatus, listGroupCheck, blockUser, deleteUser, reopenGroupBlock, listPeopleCheck, setInGroup, listGroupPeople, removeGroupPerson, getSettings, setSettings,
  markGroupMember, importGroupPeople, countGroupPeople, addGroupCheck, listGroupChecks,
  addNotifications, listNotifications, readNotifications,
  listWatches, addWatch, removeWatch, takeFreedWatches, dropOwnWatches, listFollows, setFollow,
  listRooms, addRoom, updateRoom,
  listTeams, getTeam, addTeam, updateTeam, deleteTeam, setTeamChat, syncTeams, addTeamMemberTg, removeTeamMemberTg, teamChats, addTeamMembers, joinTeam, removeTeamMember, setTeamManager, setTeamExcluded, listFavoriteTeams, setTeamFavorite,
  takeDueTeamReminders, teamMembership, listAsUser, setAsUser, applyTeamChange, tgOfPeople,
  setGoogleEmail, googleEmails, getMeet, setMeet, reopenMeet, meetMembers, addMeetMember, logMeetJoin, listMeetJoins, takeDueMeetEnds,
  setMeetOpen, takeDueMeetNudges, meetNudgeJoined, seriesOnDay,
  SESSION_DAYS, ROOM_TZ,
};
