create table public.study_progress (
 user_id uuid not null references auth.users(id) on delete cascade,
 level text not null check (level in ('N1','N2','N3','N4','N5')),
 state jsonb not null default '{}'::jsonb check (jsonb_typeof(state) = 'object' and octet_length(state::text) <= 4194304),
 version integer not null default 0 check(version >= 0),
 primary key (user_id,level)
);
create table public.kanji_progress (
 user_id uuid not null references auth.users(id) on delete cascade,
 glyph text not null check (char_length(glyph) = 1),
 mark text not null check(mark in ('seen','review','new')),
 primary key (user_id,glyph)
);
create table public.kanji_position (
 user_id uuid primary key references auth.users(id) on delete cascade,
 stage integer check (stage between 0 and 6),
 cursor jsonb check (cursor is null or (jsonb_typeof(cursor) = 'object' and octet_length(cursor::text) <= 512))
);
do $$
declare t text;
begin
 foreach t in array array['study_progress','kanji_progress','kanji_position']
 loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on table public.%I from anon, authenticated',t);
 execute format('grant select, insert, update on public.%I to authenticated',t);
 execute format('create policy select_own on public.%I for select to authenticated using ((select auth.uid()) = user_id)',t);
 execute format('create policy insert_own on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)',t);
 execute format('create policy update_own on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)',t);
 end loop;
end $$;
