-- A Party display has authenticated membership and receives revision notifications.
-- Its UUID never enters game.players, the turn order, ballots or the six-seat cap.
create or replace function public.qc_save(actor uuid,room_code text,expected bigint,op text,cmd text,nonce int,document jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare
 prev qc_private.rooms%rowtype;
 g jsonb:=document->'game';
 old_game jsonb;
 player jsonb;
 party boolean:=coalesce((g->>'party')::boolean,false);
 display_actor boolean;
 count_players int:=jsonb_array_length(g->'players');
 expiry timestamptz:=now()+case when g->>'phase'='won' then interval '2 hours' else interval '24 hours' end;
begin
 if g->>'code' is distinct from room_code or count_players is null or count_players>6
    or document->>'demo' is distinct from 'false' or (party and exists(
      select 1 from jsonb_array_elements(g->'players') p where p->>'id'=g->>'host'
    )) then raise exception 'invalid room'; end if;
 if op='create' then
  if expected<>0 or g->>'phase'<>'lobby' or g->>'host' is distinct from actor::text
   or (party and count_players<>0)
   or (not party and (count_players<>1 or g#>>'{players,0,id}' is distinct from actor::text))
   then raise exception 'invalid create'; end if;
  insert into qc_private.rooms values(room_code,1,document,expiry) on conflict do nothing;
  if not found then return false; end if;
 else
  select * into prev from qc_private.rooms where code=room_code for update;
  if not found or prev.revision<>expected or prev.expires_at<=now() then return false; end if;
  old_game:=prev.state->'game';
  if party is distinct from coalesce((old_game->>'party')::boolean,false)
    then raise exception 'room mode cannot change'; end if;
  display_actor:=party and old_game->>'host'=actor::text;
  if display_actor and op='leave' then
   delete from qc_private.rooms where code=room_code;
   return true;
  end if;
  if party and (g->>'host' is distinct from old_game->>'host' or
    (display_actor and op not in ('sync','act'))) then raise exception 'invalid display'; end if;
  select value into player from jsonb_array_elements(old_game->'players') where value->>'id'=actor::text;
  if not display_actor and player is null and not (
    op='join' and old_game->>'phase'='lobby' and count_players=jsonb_array_length(old_game->'players')+1
    and exists(select 1 from jsonb_array_elements(g->'players') p where p->>'id'=actor::text)
  ) then raise exception 'not a member'; end if;
  if op='act' then
   if nonce is distinct from (old_game->>'step')::int then return false;end if;
   if party and (display_actor is distinct from (cmd in ('start','settings','remove','again','lobby')))
    then raise exception 'invalid party role'; end if;
   if cmd in ('start','settings','ready','profile','remove') and old_game->>'phase'<>'lobby'
    or cmd in ('spin','prize','again','lobby') and old_game->>'phase'<>'won'
    or cmd='roll' and (old_game->>'phase'<>'roll' or old_game->>'active'<>actor::text)
    or cmd='reroll' and (old_game->>'phase'<>'reroll' or (player#>>'{items,reroll}')::int<1)
    or cmd='sabotage' and (old_game->>'phase'<>'sabotage' or (player#>>'{items,sabotage}')::int<1)
    or cmd='shield' and (old_game->>'phase' not in ('defend','shield') or (player#>>'{items,shield}')::int<1 or (old_game->>'finish')::int-(player->>'pos')::int<=6)
    or cmd='choose' and old_game->>'phase'='predict' and (player#>>'{items,eye}')::int<1
    then raise exception 'phase or inventory mismatch'; end if;
  end if;
  if count_players=0 and not party then delete from qc_private.rooms where code=room_code;return true; end if;
  update qc_private.rooms set state=document,revision=expected+1,expires_at=expiry where code=room_code;
 end if;
 if old_game->'players' is distinct from g->'players' then
  delete from qc_private.members where code=room_code and not (party and uid::text=g->>'host') and uid::text not in
    (select value->>'id' from jsonb_array_elements(g->'players'));
  insert into qc_private.members select room_code,(value->>'id')::uuid from jsonb_array_elements(g->'players') on conflict do nothing;
  if party then insert into qc_private.members values(room_code,(g->>'host')::uuid) on conflict do nothing; end if;
 end if;
 if old_game is distinct from g then
  insert into public.qc_changes values(room_code,expected+1) on conflict(code) do update set revision=excluded.revision;
 end if;
 return true;
end $$;
revoke all on function public.qc_save from public,anon,authenticated;
grant execute on function public.qc_save to service_role;
