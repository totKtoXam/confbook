// Foodbook в базе Переговорки: меню по дням, заказы, черновики загрузки и кто пользуется ботом.
// Пользователи — общие с Переговоркой (таблица users), настройки — в её таблице settings с ключами food_*.
'use strict';

const { pool } = require('../db');

const SCHEMA = `
create table if not exists food_menus (
  day        date primary key,
  items      jsonb not null,                 -- [{ category, options: [основное блюдо, …замены] }]
  loaded_by  bigint references users(id) on delete set null,
  loaded_at  timestamptz not null default now()
);
create table if not exists food_orders (
  day        date not null,
  user_id    bigint not null references users(id) on delete cascade,
  choices    jsonb not null default '{}'::jsonb, -- { категория: блюдо }
  skip       boolean not null default false,     -- «Не буду ужинать»
  updated_at timestamptz not null default now(),
  primary key (day, user_id)
);
-- проект (обязателен для заказа) и задача (по желанию), на которые записан ужин
alter table food_orders add column if not exists project text not null default '';
alter table food_orders add column if not exists task text not null default '';
-- номер заказа в своём дне: 1, 2, 3… — выдаётся при первом заказе и не меняется при правке; у «не буду» номера нет
alter table food_orders add column if not exists num int;
-- последний выданный номер по дням: номер отменённого заказа второй раз не выдаётся
create table if not exists food_order_nums (
  day  date primary key,
  last int not null
);
-- заказы, сделанные до появления номеров, нумеруются по времени заказа
with m as (select day, coalesce(max(num), 0) as mx from food_orders group by day),
x as (select o.day, o.user_id, m.mx + row_number() over (partition by o.day order by o.updated_at, o.user_id) as n
  from food_orders o join m on m.day = o.day where not o.skip and o.num is null)
update food_orders o set num = x.n from x where o.day = x.day and o.user_id = x.user_id;
insert into food_order_nums (day, last) select day, max(num) from food_orders where num is not null group by day
  on conflict (day) do update set last = greatest(food_order_nums.last, excluded.last);
-- меню, присланное файлом в бот: ждёт проверки в приложении
create table if not exists food_drafts (
  user_id    bigint primary key references users(id) on delete cascade,
  days       jsonb not null,
  source     text not null default '',
  created_at timestamptz not null default now()
);
-- кто пользуется Foodbook: им напоминаем и их считаем в сводке «не заказали»
create table if not exists food_users (
  user_id    bigint primary key references users(id) on delete cascade,
  notify     boolean not null default true,
  created_at timestamptz not null default now(),
  seen_at    timestamptz not null default now()
);
`;

const NAME = `coalesce(nullif(u.display_name, ''), nullif(trim(u.first_name || ' ' || u.last_name), ''), '@' || u.username)`;
const ymd = d => (typeof d === 'string' ? d : d.toISOString().slice(0, 10));

const migrate = () => pool.query(SCHEMA);

async function getMenu(day) {
  const r = await pool.query('select items from food_menus where day = $1', [day]);
  return r.rows[0] ? r.rows[0].items : null;
}

async function listMenus(from, to) {
  const r = await pool.query(`select to_char(day, 'YYYY-MM-DD') as day, items from food_menus
    where day between $1 and $2 order by day`, [from, to]);
  return r.rows.map(x => ({ date: x.day, items: x.items }));
}

// Меню на несколько дней сразу: дни из списка заменяются, items: null — меню на день убирается
async function saveMenus(days, by) {
  const c = await pool.connect();
  try {
    await c.query('begin');
    for (const d of days) {
      if (!d.items) await c.query('delete from food_menus where day = $1', [d.date]);
      else {
        await c.query(`insert into food_menus (day, items, loaded_by) values ($1, $2, $3)
          on conflict (day) do update set items = excluded.items, loaded_by = excluded.loaded_by, loaded_at = now()`,
        [d.date, JSON.stringify(d.items), by]);
      }
    }
    await c.query('commit');
  } catch (e) {
    await c.query('rollback').catch(() => {});
    throw e;
  } finally { c.release(); }
}

async function getOrder(day, userId) {
  const r = await pool.query(`select choices, skip, project, task, num, extract(epoch from updated_at) * 1000 as at
    from food_orders where day = $1 and user_id = $2`, [day, userId]);
  const x = r.rows[0];
  return x ? { choices: x.choices, skip: x.skip, project: x.project, task: x.task, num: x.num, updatedAt: Math.round(x.at) } : null;
}

// Номер заказа: у заказа он остаётся прежним, новый — следующий по счётчику дня; «не буду» — без номера
async function saveOrder(day, userId, choices, skip, project = '', task = '') {
  const c = await pool.connect();
  try {
    await c.query('begin');
    const cur = await c.query('select num from food_orders where day = $1 and user_id = $2 for update', [day, userId]);
    let num = cur.rows[0] ? cur.rows[0].num : null;
    if (skip) num = null;
    else if (num == null) {
      num = (await c.query(`insert into food_order_nums (day, last) values ($1, 1)
        on conflict (day) do update set last = food_order_nums.last + 1 returning last`, [day])).rows[0].last;
    }
    await c.query(`insert into food_orders (day, user_id, choices, skip, project, task, num) values ($1, $2, $3, $4, $5, $6, $7)
      on conflict (day, user_id) do update set choices = excluded.choices, skip = excluded.skip,
        project = excluded.project, task = excluded.task, num = excluded.num, updated_at = now()`,
    [day, userId, JSON.stringify(choices), skip, skip ? '' : project, skip ? '' : task, num]);
    await c.query('commit');
    return num;
  } catch (e) {
    await c.query('rollback').catch(() => {});
    throw e;
  } finally { c.release(); }
}

// Что человек уже указывал в заказах: пары «проект — задача», сначала недавние (подсказки при заказе)
async function orderHistory(userId, limit = 300) {
  const r = await pool.query(`select project, task from food_orders
    where user_id = $1 and not skip and project <> ''
    group by project, task order by max(updated_at) desc limit $2`, [userId, limit]);
  return r.rows.map(x => ({ project: x.project, task: x.task }));
}

const dropOrder = (day, userId) => pool.query('delete from food_orders where day = $1 and user_id = $2', [day, userId]);

// Заказы дня с именами — по алфавиту
async function listOrders(day) {
  const r = await pool.query(`select o.user_id, ${NAME} as name, o.choices, o.skip, o.project, o.task, o.num, extract(epoch from o.updated_at) * 1000 as at
    from food_orders o join users u on u.id = o.user_id
    where o.day = $1 and u.status <> 'blocked' order by lower(${NAME})`, [day]);
  return r.rows.map(x => ({ userId: Number(x.user_id), name: x.name, choices: x.choices, skip: x.skip, project: x.project, task: x.task, num: x.num, updatedAt: Math.round(x.at) }));
}

// Сколько заказов (без «не буду») по дням: { 'YYYY-MM-DD': n } — только дни, где они есть
async function countOrders(from, to) {
  const r = await pool.query(`select to_char(o.day, 'YYYY-MM-DD') as day, count(*)::int as n from food_orders o
    join users u on u.id = o.user_id where o.day between $1 and $2 and not o.skip and u.status <> 'blocked' group by o.day`, [from, to]);
  return Object.fromEntries(r.rows.map(x => [x.day, x.n]));
}

// Пользователи Foodbook (не заблокированные в Переговорке), которые ещё ничего не ответили на этот день
async function silentUsers(day, { notifyOnly = false } = {}) {
  const r = await pool.query(`select u.id, ${NAME} as name from food_users f join users u on u.id = f.user_id
    where u.status <> 'blocked' ${notifyOnly ? 'and f.notify' : ''}
      and not exists (select 1 from food_orders o where o.day = $1 and o.user_id = u.id)
    order by lower(${NAME})`, [day]);
  return r.rows.map(x => ({ id: Number(x.id), name: x.name }));
}

// Кому слать рассылки Foodbook: пользуются им, не отключили уведомления и не заблокированы
async function notifyUsers() {
  const r = await pool.query(`select u.id from food_users f join users u on u.id = f.user_id
    where f.notify and u.status <> 'blocked' order by u.id`);
  return r.rows.map(x => ({ id: Number(x.id) }));
}

async function touchFoodUser(userId) {
  await pool.query(`insert into food_users (user_id) values ($1)
    on conflict (user_id) do update set seen_at = now()`, [userId]);
}

async function getFoodUser(userId) {
  const r = await pool.query('select notify from food_users where user_id = $1', [userId]);
  return r.rows[0] || null;
}

const setFoodNotify = (userId, on) => pool.query('update food_users set notify = $2 where user_id = $1', [userId, !!on]);

// Кого можно назначить ответственным: подтверждённые пользователи Переговорки
async function listPeople() {
  const r = await pool.query(`select u.id, ${NAME} as name, u.username from users u where u.status = 'approved' order by lower(${NAME})`);
  return r.rows.map(x => ({ id: Number(x.id), name: x.name, username: x.username || '' }));
}

async function setDraft(userId, days, source) {
  await pool.query(`insert into food_drafts (user_id, days, source) values ($1, $2, $3)
    on conflict (user_id) do update set days = excluded.days, source = excluded.source, created_at = now()`,
  [userId, JSON.stringify(days), source]);
}

async function getDraft(userId) {
  const r = await pool.query(`select days, source, extract(epoch from created_at) * 1000 as at from food_drafts
    where user_id = $1 and created_at > now() - interval '7 days'`, [userId]);
  const x = r.rows[0];
  return x ? { days: x.days, source: x.source, createdAt: Math.round(x.at) } : null;
}

const dropDraft = userId => pool.query('delete from food_drafts where user_id = $1', [userId]);

module.exports = {
  migrate, getMenu, listMenus, saveMenus, getOrder, saveOrder, orderHistory, dropOrder, listOrders, countOrders, silentUsers, notifyUsers,
  touchFoodUser, getFoodUser, setFoodNotify, listPeople, setDraft, getDraft, dropDraft, ymd,
};
