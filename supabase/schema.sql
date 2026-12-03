-- Shelfmark database schema (Supabase / Postgres).
-- One row per book per account. Row-level security keeps every account's shelf private.

create table if not exists public.books (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 64),
  data jsonb not null,
  deleted boolean not null default false,
  client_updated_at timestamptz not null,
  server_updated_at timestamptz not null default now(),
  primary key (user_id, id),
  constraint books_data_size check (pg_column_size(data) < 400000)
);
create index if not exists books_user_server_updated on public.books (user_id, server_updated_at);

alter table public.books enable row level security;

drop policy if exists "read own books" on public.books;
drop policy if exists "add own books" on public.books;
drop policy if exists "change own books" on public.books;
drop policy if exists "remove own books" on public.books;
create policy "read own books" on public.books for select to authenticated using ((select auth.uid()) = user_id);
create policy "add own books" on public.books for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "change own books" on public.books for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "remove own books" on public.books for delete to authenticated using ((select auth.uid()) = user_id);

-- Last writer wins by the time the change was made on the device, not by arrival order,
-- so an old offline phone can't overwrite a newer edit. server_updated_at drives incremental pulls.
create or replace function public.books_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.client_updated_at < old.client_updated_at then
    return old;
  end if;
  new.server_updated_at := now();
  return new;
end;
$$;

drop trigger if exists books_guard on public.books;
create trigger books_guard before insert or update on public.books
for each row execute function public.books_guard();

-- live updates between devices
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'books') then
    alter publication supabase_realtime add table public.books;
  end if;
end;
$$;
