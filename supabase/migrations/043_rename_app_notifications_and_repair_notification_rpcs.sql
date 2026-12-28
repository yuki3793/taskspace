-- Rename the user-facing notification store to a concise domain name.
-- Table rename preserves rows, foreign keys, grants, and RLS state.
DO $$
BEGIN
  IF to_regclass('public.app_notifications') IS NOT NULL
     AND to_regclass('public.notifications') IS NULL THEN
    ALTER TABLE public.app_notifications RENAME TO notifications;
  END IF;
END
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.notifications'::regclass AND conname='app_notifications_pkey') THEN
    ALTER TABLE public.notifications RENAME CONSTRAINT app_notifications_pkey TO notifications_pkey;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.notifications'::regclass AND conname='app_notifications_task_id_fkey') THEN
    ALTER TABLE public.notifications RENAME CONSTRAINT app_notifications_task_id_fkey TO notifications_task_id_fkey;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.notifications'::regclass AND conname='app_notifications_user_id_fkey') THEN
    ALTER TABLE public.notifications RENAME CONSTRAINT app_notifications_user_id_fkey TO notifications_user_id_fkey;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.notifications'::regclass AND conname='app_notifications_user_id_event_key_key') THEN
    ALTER TABLE public.notifications RENAME CONSTRAINT app_notifications_user_id_event_key_key TO notifications_user_id_event_key_key;
  END IF;
END
$$;

ALTER INDEX IF EXISTS public.app_notifications_user_created_idx RENAME TO notifications_user_created_idx;
ALTER INDEX IF EXISTS public.app_notifications_task_id_idx RENAME TO notifications_task_id_idx;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='notifications' AND policyname='app_notifications_select_own') THEN
    ALTER POLICY app_notifications_select_own ON public.notifications RENAME TO notifications_select_own;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='notifications' AND policyname='app_notifications_update_own') THEN
    ALTER POLICY app_notifications_update_own ON public.notifications RENAME TO notifications_update_own;
  END IF;
END
$$;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
GRANT SELECT, UPDATE ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;

CREATE OR REPLACE FUNCTION public.dismiss_calendar_reminder_for_me(_reminder_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.calendar_reminders r
    WHERE r.id=_reminder_id AND r.deleted_at IS NULL
      AND (r.created_by=v_user OR EXISTS (
        SELECT 1 FROM public.calendar_reminder_recipients rr
        WHERE rr.reminder_id=r.id AND rr.user_id=v_user AND rr.removed_at IS NULL
      ))
  ) THEN RETURN false; END IF;

  INSERT INTO public.calendar_reminder_recipients(reminder_id,user_id,removed_at)
  SELECT _reminder_id,v_user,NULL
  WHERE EXISTS (SELECT 1 FROM public.calendar_reminders r WHERE r.id=_reminder_id AND r.created_by=v_user)
  ON CONFLICT(reminder_id,user_id) DO UPDATE SET removed_at=NULL;

  UPDATE public.calendar_reminder_recipients
  SET dismissed_at=coalesce(dismissed_at,now())
  WHERE reminder_id=_reminder_id AND user_id=v_user AND removed_at IS NULL;
  IF NOT FOUND THEN RETURN false; END IF;

  UPDATE public.notifications
  SET read_at=coalesce(read_at,now())
  WHERE user_id=v_user AND event_key LIKE 'calendar-reminder:'||_reminder_id::text||':%';

  DELETE FROM public.notification_push_deliveries d
  USING public.notifications n
  WHERE d.notification_id=n.id AND d.status='pending'
    AND n.user_id=v_user AND n.event_key LIKE 'calendar-reminder:'||_reminder_id::text||':%';
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.claim_due_task_notifications()
RETURNS SETOF public.notifications
LANGUAGE sql
SECURITY DEFINER
SET search_path TO ''
AS $function$
WITH task_recipients AS (
  SELECT tp.task_id,tp.user_id
  FROM public.task_participants tp
  WHERE tp.roles && ARRAY['manager','assignee','worker']::text[]
  UNION
  SELECT t.id,p.created_by FROM public.tasks t JOIN public.projects p ON p.id=t.project_id
  UNION
  SELECT t.id,pm.user_id FROM public.tasks t JOIN public.project_members pm ON pm.project_id=t.project_id WHERE pm.role='admin'
  UNION
  SELECT t.id,wm.user_id
  FROM public.tasks t JOIN public.projects p ON p.id=t.project_id
  JOIN public.workspace_members wm ON wm.workspace_id=p.workspace_id
  WHERE wm.role IN ('owner','admin')
), task_candidates AS (
  SELECT DISTINCT t.id task_id,t.title,t.due_date,r.user_id,
    coalesce(pref.reminder_days,t.reminder_days) reminder_days,
    coalesce(pref.reminder_time,time '09:00') reminder_time,
    coalesce(nullif(pref.timezone,''),'Asia/Bangkok') timezone
  FROM public.tasks t
  JOIN public.projects p ON p.id=t.project_id
  JOIN task_recipients r ON r.task_id=t.id
  LEFT JOIN public.task_notification_preferences pref ON pref.task_id=t.id AND pref.user_id=r.user_id
  WHERE t.deleted_at IS NULL AND p.deleted_at IS NULL AND t.due_date IS NOT NULL AND t.status<>'done'
    AND coalesce(pref.muted,false)=false
    AND coalesce(pref.reminder_days,t.reminder_days) IS NOT NULL
    AND coalesce(pref.reminder_days,t.reminder_days)<>-1
), task_due AS (
  SELECT *, (due_date-reminder_days)::date reminder_date,
    (((due_date-reminder_days)::date+reminder_time) AT TIME ZONE timezone) send_at
  FROM task_candidates
), task_inserted AS (
  INSERT INTO public.notifications(user_id,task_id,event_key,title,body,scheduled_for)
  SELECT user_id,task_id,'task-reminder:'||task_id::text||':'||reminder_date::text,
    'ใกล้ถึงกำหนดส่ง','งาน "'||title||'" ครบกำหนด '||to_char(due_date,'DD/MM/YY'),send_at
  FROM task_due
  WHERE send_at<=now() AND send_at>=now()-interval '7 days'
  ON CONFLICT(user_id,event_key) DO NOTHING
  RETURNING *
), reminder_candidates AS (
  SELECT r.id reminder_id,r.title,r.details,r.remind_at,rr.user_id
  FROM public.calendar_reminders r
  JOIN public.calendar_reminder_recipients rr ON rr.reminder_id=r.id
  LEFT JOIN public.projects p ON p.id=r.project_id
  WHERE r.deleted_at IS NULL AND r.notification_sent_at IS NULL
    AND r.remind_at<=now() AND r.remind_at>=now()-interval '30 days'
    AND (r.project_id IS NULL OR (p.id IS NOT NULL AND p.deleted_at IS NULL))
    AND rr.removed_at IS NULL AND rr.dismissed_at IS NULL
), reminder_inserted AS (
  INSERT INTO public.notifications(user_id,task_id,event_key,title,body,scheduled_for)
  SELECT user_id,NULL,
    'calendar-reminder:'||reminder_id::text||':'||floor(extract(epoch FROM remind_at))::bigint::text,
    'แจ้งเตือน: '||title,coalesce(nullif(details,''),'ถึงเวลาที่กำหนดแล้ว'),remind_at
  FROM reminder_candidates
  ON CONFLICT(user_id,event_key) DO NOTHING
  RETURNING *
), marked_reminders AS (
  UPDATE public.calendar_reminders r SET notification_sent_at=now(),updated_at=now()
  WHERE r.id IN (SELECT DISTINCT reminder_id FROM reminder_candidates)
  RETURNING r.id
)
SELECT * FROM task_inserted
UNION ALL
SELECT * FROM reminder_inserted WHERE (SELECT count(*) FROM marked_reminders)>=0;
$function$;
