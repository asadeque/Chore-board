create table households(id uuid primary key default gen_random_uuid(),
  code text unique not null default substr(replace(gen_random_uuid()::text,'-',''),1,12));
create table household_members(user_id uuid primary key references auth.users on delete cascade,
  household uuid not null references households on delete cascade, name text not null);
create table docs(household uuid not null references households on delete cascade,
  coll text not null, id text not null, data jsonb not null default '{}',
  primary key(household,coll,id));

create function my_household() returns uuid language sql stable security definer set search_path=public
as $$ select household from household_members where user_id=auth.uid() $$;

alter table households enable row level security;
alter table household_members enable row level security;
alter table docs enable row level security;
create policy h on households for select using (id=my_household());
create policy m on household_members for select using (household=my_household());
create policy d on docs for all using (household=my_household()) with check (household=my_household());

create function join_household(invite text, display_name text) returns void
language plpgsql security definer set search_path=public as $$
declare h uuid;
begin
  if auth.uid() is null then raise exception 'Log in first'; end if;
  if coalesce(invite,'')='' then insert into households default values returning id into h;
  else select id into h from households where code=lower(trim(invite)); end if;
  if h is null then raise exception 'Invite code not found'; end if;
  insert into household_members values(auth.uid(),h,display_name);
end $$;

create function merge_doc(c text, doc_id text, patch jsonb) returns void language plpgsql as $$
begin
  update docs set data=data||patch where household=my_household() and coll=c and id=doc_id;
  if not found then raise exception 'missing'; end if;
end $$;

alter publication supabase_realtime add table docs;
