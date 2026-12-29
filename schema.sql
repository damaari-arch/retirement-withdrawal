create table public.retirement_user_state (
 user_id uuid primary key references auth.users(id) on delete cascade,
 state jsonb not null check (jsonb_typeof(state) = 'object'),
 revision integer not null default 1 check (revision >= 1),
 updated_at timestamptz not null default now()
);
alter table public.retirement_user_state enable row level security;
revoke all on public.retirement_user_state from anon, authenticated, public;
grant select, insert, update on public.retirement_user_state to authenticated;
create policy retirement_state_select on public.retirement_user_state for select to authenticated using ((select auth.uid()) = user_id);
create policy retirement_state_insert on public.retirement_user_state for insert to authenticated with check ((select auth.uid()) = user_id);
create policy retirement_state_update on public.retirement_user_state for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);