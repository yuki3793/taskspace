-- Add indexes for foreign-key lookups used by notifications and invitations.
-- These indexes are additive and can be rolled back with DROP INDEX IF EXISTS.

create index if not exists app_notifications_task_id_idx
  on public.app_notifications(task_id);

create index if not exists notification_push_deliveries_subscription_id_idx
  on public.notification_push_deliveries(subscription_id);

create index if not exists project_invitations_accepted_by_idx
  on public.project_invitations(accepted_by);

create index if not exists project_invitations_invited_by_idx
  on public.project_invitations(invited_by);

create index if not exists project_invite_links_created_by_idx
  on public.project_invite_links(created_by);

create index if not exists task_notification_preferences_task_id_idx
  on public.task_notification_preferences(task_id);
