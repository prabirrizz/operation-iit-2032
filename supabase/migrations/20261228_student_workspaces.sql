-- OPERATION IIT 2032: shared student workspace
-- Run this once in Supabase Dashboard -> SQL Editor.
create table if not exists public.student_workspaces (
  student_id uuid primary key references public.students(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.student_workspaces enable row level security;

-- Access is intentionally routed through the server API using the service-role key.
-- Do not add public/anon/authenticated policies for this table.

revoke all on table public.student_workspaces from anon, authenticated;
grant all on table public.student_workspaces to service_role;
