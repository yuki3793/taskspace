# Taskspace — ER Diagram (current backend)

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
  PROJECTS ||--o{ TASKS : contains
  AUTH_USERS ||--o{ TASKS : creates
  AUTH_USERS o|--o{ TASKS : assigned

  AUTH_USERS {
    uuid id PK
    text email
  }
  PROFILES {
    uuid id PK,FK
    text display_name
    text avatar_url
    timestamptz created_at
    timestamptz updated_at
  }
  WORKSPACES {
    uuid id PK
    text name
    text kind
    uuid created_by FK
    timestamptz created_at
    timestamptz updated_at
    timestamptz deleted_at
  }
  WORKSPACE_MEMBERS {
    uuid workspace_id PK,FK
    uuid user_id PK,FK
    text role
    timestamptz joined_at
  }
  PROJECTS {
    uuid id PK
    uuid workspace_id FK
    text name
    text description
    uuid created_by FK
    timestamptz created_at
    timestamptz updated_at
    timestamptz deleted_at
  }
  PROJECT_MEMBERS {
    uuid project_id PK,FK
    uuid user_id PK,FK
    text role
    timestamptz joined_at
  }
  TASKS {
    uuid id PK
    uuid project_id FK
    text title
    text description
    text status
    text priority
    date due_date
    uuid assignee_id FK
    uuid created_by FK
    timestamptz created_at
    timestamptz updated_at
  }
```

## Relationship and access rules
- A user receives one active Personal Workspace after signup; Team Workspaces can have multiple members.
- A workspace has Owner/Admin/Member roles.
- Every project belongs to exactly one workspace.
- Project creator is its owner/manager; project membership supports Admin and Member.
- Workspace members can see projects in their workspace; project Admins can manage project-level work.
- A task belongs to one project. Its assignee must be eligible for that project.
- Workspace and project deletion use `deleted_at`; client hard-delete is not allowed.
- `auth.users` is managed by Supabase Auth; `profiles` stores application-facing profile fields.
