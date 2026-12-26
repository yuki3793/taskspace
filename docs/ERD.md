# Taskspace — ER Diagram (MVP)

```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : has
  AUTH_USERS ||--o{ PROJECTS : owns
  PROJECTS ||--o{ PROJECT_MEMBERS : contains
  AUTH_USERS ||--o{ PROJECT_MEMBERS : joins
  PROJECTS ||--o{ PROJECT_INVITATIONS : invites
  AUTH_USERS ||--o{ PROJECT_INVITATIONS : sends
  AUTH_USERS ||--o{ PROJECT_FAVORITES : saves
  PROJECTS ||--o{ PROJECT_FAVORITES : favorited
  PROJECTS ||--o{ TASKS : contains
  AUTH_USERS ||--o{ TASKS : creates
  AUTH_USERS o|--o{ TASKS : assigned

  AUTH_USERS {
    uuid id PK
    text email
  }
  PROFILES {
    uuid id PK
    text full_name
    text avatar_url
    timestamptz created_at
    timestamptz updated_at
  }
  PROJECTS {
    uuid id PK
    text name
    text description
    date deadline
    uuid owner_id FK
    timestamptz created_at
    timestamptz updated_at
  }
  PROJECT_MEMBERS {
    uuid project_id PK,FK
    uuid user_id PK,FK
    text role
    timestamptz joined_at
  }
  PROJECT_INVITATIONS {
    uuid id PK
    uuid project_id FK
    text email
    text role
    uuid invited_by FK
    text token_hash
    text status
    timestamptz expires_at
    uuid accepted_by FK
    timestamptz accepted_at
  }
  PROJECT_FAVORITES {
    uuid user_id PK,FK
    uuid project_id PK,FK
    timestamptz created_at
  }
  TASKS {
    uuid id PK
    uuid project_id FK
    text title
    text description
    date start_date
    date deadline
    text status
    text color
    smallint reminder_days
    uuid created_by FK
    uuid assigned_to FK
  }
```

## Relationship rules
- A user can own many projects; each project has exactly one owner.
- A project has many members and a user can join many projects; `project_members` resolves this many-to-many relationship.
- A project has many tasks. A task belongs to exactly one project.
- A task's `assigned_to` must be a member of that same project.
- Favorites are per-user, not shared project settings.
- Invitations are separate from memberships. A pending invitation does not grant project access.
- `auth.users` is managed by Supabase Auth; `profiles` stores application-facing profile fields.
