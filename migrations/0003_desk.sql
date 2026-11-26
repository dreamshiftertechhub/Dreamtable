create table if not exists house_reservations (
  id text primary key,
  payload text not null,
  status text not null,
  service_date text not null,
  created_at timestamptz not null default now()
);

create table if not exists house_notes (
  id text primary key,
  kind text not null,
  payload text not null,
  created_at timestamptz not null default now()
);

create table if not exists house_availability (
  menu_item_id text primary key,
  available boolean not null,
  price integer,
  updated_at timestamptz not null default now()
);
