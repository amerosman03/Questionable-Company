-- All room documents (including ballots and the unopened map) stay off the Data API.
create schema if not exists qc_private;
revoke all on schema qc_private from public, anon, authenticated;
create table qc_private.rooms(
 code text primary key check (code ~ '^[0-9]{6}$'),
 revision bigint not null,
 state jsonb not null,
 expires_at timestamptz not null
);
create index on qc_private.rooms(expires_at);
create table qc_private.members(
 code text references qc_private.rooms on delete cascade,
 uid uuid not null,
 primary key(code,uid)
);
create table qc_private.buckets(
 uid uuid not null, kind text not null, window_start timestamptz not null,
 hits int not null, primary key(uid,kind)
);
alter table qc_private.rooms enable row level security;
alter table qc_private.members enable row level security;
alter table qc_private.buckets enable row level security;

-- Only revision notifications go through Realtime. Re-fetch via the authenticated function.
create table public.qc_changes(
 code text primary key references qc_private.rooms on delete cascade,
 revision bigint not null
);
alter table public.qc_changes enable row level security;
revoke all on public.qc_changes from public, anon, authenticated;
grant select on public.qc_changes to authenticated;
create function public.qc_member(room_code text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from qc_private.members where code=room_code and uid=auth.uid())
$$;
revoke all on function public.qc_member from public,anon;
grant execute on function public.qc_member to authenticated;
create policy room_members on public.qc_changes for select to authenticated
 using (public.qc_member(code));
do $$ begin
 if exists (select 1 from pg_publication where pubname='supabase_realtime') then
  alter publication supabase_realtime add table public.qc_changes;
 end if;
end $$;

create function public.qc_cleanup() returns void language plpgsql security definer set search_path='' as $$
begin
 delete from qc_private.rooms where expires_at<=now();
 delete from qc_private.buckets where window_start<now()-interval '1 hour';
end $$;

create function public.qc_limit(actor uuid,op text) returns boolean
language plpgsql security definer set search_path='' as $$
declare n int; bucket text:=case when op in ('create','join') then op else 'play' end;
begin
 insert into qc_private.buckets as b values(actor,bucket,now(),1)
 on conflict(uid,kind) do update set
 hits=case when b.window_start<now()-interval '1 minute' then 1 else b.hits+1 end,
 window_start=case when b.window_start<now()-interval '1 minute' then now() else b.window_start end
 returning hits into n;
 if op='create' or random()<0.01 then perform public.qc_cleanup(); end if;
 return n<=case bucket when 'join' then 10 when 'create' then 5 else 120 end;
end $$;

create function public.qc_read(actor uuid,room_code text,joining boolean)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('revision',r.revision,'state',r.state) from qc_private.rooms r
 where r.code=room_code and r.expires_at>now() and
 (exists(select 1 from qc_private.members m where m.code=r.code and m.uid=actor)
  or (joining and r.state#>>'{game,phase}'='lobby' and jsonb_array_length(r.state#>'{game,players}')<6))
$$;

-- The server-only rules engine validates the complete transition. Lock and compare
-- its input revision here so two devices can never commit from the same snapshot.
create function public.qc_save(actor uuid,room_code text,expected bigint,op text,cmd text,nonce int,document jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare
 prev qc_private.rooms%rowtype;
 g jsonb:=document->'game';
 old_game jsonb;
 player jsonb;
 count_players int:=jsonb_array_length(g->'players');
 expiry timestamptz:=now()+case when g->>'phase'='won' then interval '2 hours' else interval '24 hours' end;
begin
 if g->>'code' is distinct from room_code or count_players>6 or document->>'demo' is distinct from 'false' then
  raise exception 'invalid room';
 end if;
 if op='create' then
  if expected<>0 or g->>'phase'<>'lobby' or count_players<>1 or g->>'host'<>actor::text
   or g#>>'{players,0,id}'<>actor::text then raise exception 'invalid create'; end if;
  insert into qc_private.rooms values(room_code,1,document,expiry) on conflict do nothing;
  if not found then return false; end if;
 else
  select * into prev from qc_private.rooms where code=room_code for update;
  if not found or prev.revision<>expected or prev.expires_at<=now() then return false; end if;
  old_game:=prev.state->'game';
  select value into player from jsonb_array_elements(old_game->'players') where value->>'id'=actor::text;
  if player is null and not (op='join' and old_game->>'phase'='lobby' and count_players=jsonb_array_length(old_game->'players')+1)
    then raise exception 'not a member';end if;
  if op='act' then
   if nonce is distinct from (old_game->>'step')::int then return false;end if;
   if cmd in ('start','settings','ready','profile','remove') and old_game->>'phase'<>'lobby'
    or cmd in ('spin','prize','again','lobby') and old_game->>'phase'<>'won'
    or cmd='roll' and (old_game->>'phase'<>'roll' or old_game->>'active'<>actor::text)
    or cmd='reroll' and (old_game->>'phase'<>'reroll' or (player#>>'{items,reroll}')::int<1)
    or cmd='sabotage' and (old_game->>'phase'<>'sabotage' or (player#>>'{items,sabotage}')::int<1)
    or cmd='shield' and (old_game->>'phase' not in ('defend','shield') or (player#>>'{items,shield}')::int<1 or (old_game->>'finish')::int-(player->>'pos')::int<=6)
    or cmd='choose' and old_game->>'phase'='predict' and (player#>>'{items,eye}')::int<1
    then raise exception 'phase or inventory mismatch'; end if;
  end if;
  if count_players=0 then delete from qc_private.rooms where code=room_code;return true; end if;
  update qc_private.rooms set state=document,revision=expected+1,expires_at=expiry where code=room_code;
 end if;
 if old_game->'players' is distinct from g->'players' then
  delete from qc_private.members where code=room_code and uid::text not in
    (select value->>'id' from jsonb_array_elements(g->'players'));
  insert into qc_private.members select room_code,(value->>'id')::uuid from jsonb_array_elements(g->'players') on conflict do nothing;
 end if;
 if old_game is distinct from g then
  insert into public.qc_changes values(room_code,expected+1) on conflict(code) do update set revision=excluded.revision;
 end if;
 return true;
end $$;

revoke all on function public.qc_read,public.qc_save,public.qc_limit,public.qc_cleanup from public,anon,authenticated;
grant execute on function public.qc_read,public.qc_save,public.qc_limit,public.qc_cleanup to service_role;
