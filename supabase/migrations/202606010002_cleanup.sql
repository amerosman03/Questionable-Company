-- Hosted Supabase supports pg_cron. Installs without it also sweep on create
-- and on a sample of requests and always enforce expiration on read.
do $$
begin
 if exists (select 1 from pg_available_extensions where name='pg_cron') then
  create extension if not exists pg_cron;
  perform cron.schedule('qc-hourly-cleanup','17 * * * *','select public.qc_cleanup()');
 end if;
end $$;
