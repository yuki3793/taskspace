-- Test-project URL only; update this URL when deploying the schema to another Supabase project.
select cron.unschedule(1);
select cron.schedule('taskspace-process-reminders','* * * * *',$cron$
 select net.http_post(url:='https://trydszsczfelnjskmvms.supabase.co/functions/v1/taskspace-notifications',
  headers:=jsonb_build_object('Content-Type','application/json','x-taskspace-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name='taskspace_cron_secret')),
  body:='{"action":"process_due"}'::jsonb,timeout_milliseconds:=10000);
$cron$);
