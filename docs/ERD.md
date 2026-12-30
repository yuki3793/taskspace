# Taskspace — Current data model

~~~mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : has
  AUTH_USERS ||--o{ PROJECTS : creates
  PROJECTS ||--o{ PROJECT_MEMBERS : contains
  AUTH_USERS ||--o{ PROJECT_MEMBERS : joins
  PROJECTS ||--o{ PROJECT_FAVORITES : favorited
  AUTH_USERS ||--o{ PROJECT_FAVORITES : owns
  PROJECTS ||--o{ TASKS : contains
  AUTH_USERS ||--o{ TASKS : creates
  TASKS ||--o{ TASK_PARTICIPANTS : grants_edit_access
  AUTH_USERS ||--o{ TASK_PARTICIPANTS : may_edit
  TASKS ||--o{ TASK_NOTIFICATION_PREFERENCES : has
  AUTH_USERS ||--o{ TASK_NOTIFICATION_PREFERENCES : configures
  CALENDAR_REMINDERS ||--o{ CALENDAR_REMINDER_RECIPIENTS : delivered_to
  AUTH_USERS ||--o{ CALENDAR_REMINDER_RECIPIENTS : receives

  PROFILES {
    uuid id PK
    text display_name
    text avatar_url
  }
  PROJECTS {
    uuid id PK
    text name
    text description
    date due_date
    uuid created_by FK
    timestamptz deleted_at
  }
  PROJECT_MEMBERS {
    uuid project_id PK,FK
    uuid user_id PK,FK
    text email
    text role
  }
  TASKS {
    uuid id PK
    uuid project_id FK
    text title
    text description
    text status
    smallint progress
    date start_date
    date due_date
    text color
    smallint reminder_days
    uuid assignee_id FK
    uuid created_by FK
    timestamptz deleted_at
  }
  TASK_PARTICIPANTS {
    uuid task_id PK,FK
    uuid user_id PK,FK
    boolean can_edit
  }
  TASK_NOTIFICATION_PREFERENCES {
    uuid task_id PK,FK
    uuid user_id PK,FK
    smallint reminder_days
    time reminder_time
    boolean muted
  }
  CALENDAR_REMINDERS {
    uuid id PK
    uuid project_id FK
    uuid created_by FK
    text title
    timestamptz remind_at
    text details
  }
  CALENDAR_REMINDER_RECIPIENTS {
    uuid reminder_id PK,FK
    uuid user_id PK,FK
    timestamptz dismissed_at
    timestamptz removed_at
  }
~~~

## Permission rules

- Project members can view all tasks in their project.
- Project creators and project members with the owner or admin role can manage the whole project.
- A row in task_participants with can_edit = true grants permission to edit that task only.
- Project managers control the task editor list. Task editors can update task details and shared progress, but cannot grant themselves or others edit access.
- Task progress is stored once in tasks.progress (0–100). It is not attributed to an individual.
- task_progress and task_participants.progress/roles remain temporarily as compatibility fields for older clients. New application code does not use them as the source of truth.
- Task due-date notifications are generated from tasks.due_date and per-user notification preferences. User-created reminders are stored separately in calendar_reminders and calendar_reminder_recipients.
- calendar_reminder_dismissals has been removed; dismissal state is stored in calendar_reminder_recipients.dismissed_at.
- Workspace tables and projects.workspace_id are legacy compatibility structures during rollout. New projects and authorization no longer depend on them; final physical removal is a follow-up migration after the deployed invitation function is updated.
