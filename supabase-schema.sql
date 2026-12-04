-- Supabase SQL Editorで実行してください。
-- 先に下の ADMIN_EMAIL をあなたのログイン用メールアドレスに変更してください。
create extension if not exists pgcrypto;

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  parent_id uuid references public.categories(id) on delete restrict,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.videos (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category_id uuid not null references public.categories(id) on delete restrict,
  date date,
  memo text not null default '',
  quality text,
  created_at timestamptz not null default now()
);

alter table public.categories enable row level security;
alter table public.videos enable row level security;

-- 公開ページからは誰でも閲覧可能
drop policy if exists "Public can read categories" on public.categories;
create policy "Public can read categories" on public.categories for select using (true);
drop policy if exists "Public can read videos" on public.videos;
create policy "Public can read videos" on public.videos for select using (true);

-- 編集は指定した管理者メールアドレスのログインユーザーだけ
-- 下記のメールアドレスを必ず自分のものに変更してください。
drop policy if exists "Admin can insert categories" on public.categories;
create policy "Admin can insert categories" on public.categories for insert
with check ((auth.jwt() ->> 'email') = 'REPLACE_WITH_YOUR_EMAIL');
drop policy if exists "Admin can update categories" on public.categories;
create policy "Admin can update categories" on public.categories for update
using ((auth.jwt() ->> 'email') = 'REPLACE_WITH_YOUR_EMAIL')
with check ((auth.jwt() ->> 'email') = 'REPLACE_WITH_YOUR_EMAIL');
drop policy if exists "Admin can delete categories" on public.categories;
create policy "Admin can delete categories" on public.categories for delete
using ((auth.jwt() ->> 'email') = 'REPLACE_WITH_YOUR_EMAIL');

drop policy if exists "Admin can insert videos" on public.videos;
create policy "Admin can insert videos" on public.videos for insert
with check ((auth.jwt() ->> 'email') = 'REPLACE_WITH_YOUR_EMAIL');
drop policy if exists "Admin can update videos" on public.videos;
create policy "Admin can update videos" on public.videos for update
using ((auth.jwt() ->> 'email') = 'REPLACE_WITH_YOUR_EMAIL')
with check ((auth.jwt() ->> 'email') = 'REPLACE_WITH_YOUR_EMAIL');
drop policy if exists "Admin can delete videos" on public.videos;
create policy "Admin can delete videos" on public.videos for delete
using ((auth.jwt() ->> 'email') = 'REPLACE_WITH_YOUR_EMAIL');
