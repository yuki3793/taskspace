# Taskspace — Entity Relationship Diagram (database after migrations 001–006)

```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : has
  AUTH_USERS ||--o{ WORKSPACES : creates
  WORKSPACES ||--o{ WORKSPACE_MEMBERS : contains
  AUTH_USERS ||--o{ WORKSPACE_MEMBERS : joins
  WORKSPACES ||--o{ PROJECTS : contains
  AUTH_USERS ||--o{ PROJECTS : creates
  PROJECTS ||--o{ PROJECT_MEMBERS : contains
  AUTH_USERS ||--o{ PROJECT_MEMBERS : joins
  PROJECTS ||--o{ PROJECT_FAVORITES : favorited
  AUTH_USERS ||--o{ PROJECT_FAVORITES : owns
  PROJECTS ||--o{ TASKS : contains
  AUTH_USERS ||--o{ TASKS : creates
  TASKS ||--o{ TASK_PARTICIPANTS : includes
  AUTH_USERS ||--o{ TASK_PARTICIPANTS : participates
  TASK_PARTICIPANTS ||--o| TASK_PROGRESS : reports

  WORKSPACES {
    uuid id PK
    text name
    text kind
    uuid created_by FK
    timestamptz deleted_at
  }
  WORKSPACE_MEMBERS {
    uuid workspace_id PK,FK
    uuid user_id PK,FK
    text role
  }
  PROJECTS {
    uuid id PK
    uuid workspace_id FK
    text name
    text description
    date due_date
    uuid created_by FK
    timestamptz deleted_at
  }
  PROJECT_MEMBERS {
    uuid project_id PK,FK
    uuid user_id PK,FK
    text role
  }
  PROJECT_FAVORITES {
    uuid project_id PK,FK
    uuid user_id PK,FK
  }
  TASKS {
    uuid id PK
    uuid project_id FK
    text title
    text description
    text status
    text priority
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
    text_array roles
  }
  TASK_PROGRESS {
    uuid task_id PK,FK
    uuid user_id PK,FK
    smallint progress
    timestamptz updated_at
  }
```

## Access and lifecycle rules
- Personal and Team workspaces share one model; project belongs to exactly one workspace.
- Project favorites are per-user, not a shared project property.
- Task participants are normalized by authenticated user ID. A participant may have multiple roles: manager, assignee, worker.
- Task creator is automatically registered as the initial task manager.
- Task manager, task creator, and project managers can maintain participant assignments. Assignment targets must belong to the project, its workspace, or be the project creator.
- Each participant can write their own progress (0–100); project members can read progress.
- Project and task records have soft-delete timestamp fields. UI/data-layer enforcement for task soft deletion is still pending.
- Email strings from localStorage are not treated as durable identities; future sync must resolve them to auth user UUIDs.
