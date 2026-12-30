# DATABASE_SCHEMA.md — Learn Imbe (SQLite)

All tables use `INTEGER PRIMARY KEY AUTOINCREMENT` or `TEXT PRIMARY KEY` (UUID), foreign keys with `ON DELETE CASCADE`, and ISO-8601 UTC timestamps (`created_at`, `updated_at`).

## Core Tables
- **users**: `id`, `name`, `email` (UNIQUE), `password_hash`, `major`, `avatar_url`, `role`, `email_verified`, `created_at`, `updated_at`
- **password_resets**: `id`, `user_id` (FK), `token_hash`, `expires_at`, `used`, `created_at`
- **user_profiles**: `user_id` (PK, FK), `university`, `graduation_year`, `bio`, `skills_json`, `career_goals`, `is_public`, `updated_at`
- **user_projects**: `id`, `user_id` (FK), `title`, `description`, `tech_stack`, `repo_url`, `live_url`, `created_at`
- **learning_roadmaps**: `id`, `user_id` (FK), `title`, `category`, `status`, `target_date`, `progress_pct`, `created_at`
- **courses**: `id`, `slug` (UNIQUE), `title`, `provider`, `source_type` (`hosted`|`external`), `external_url`, `category`, `level`, `duration_label`, `access_label`, `thumbnail_key`, `overview`, `outcomes_json`, `modules_json`, `created_at`
- **course_progress**: `id`, `user_id` (FK), `course_id` (FK), `progress_pct`, `completed_modules_json`, `is_saved`, `last_viewed_at`, UNIQUE(`user_id`, `course_id`)
- **study_tasks**: `id`, `user_id` (FK), `title`, `subject`, `due_label`, `due_at`, `priority` (`low`|`medium`|`high`), `completed`, `completed_at`, `created_at`
- **focus_sessions**: `id`, `user_id` (FK), `task_id` (FK nullable), `task_title`, `mode` (`focus`|`short`|`long`), `duration_minutes`, `completed`, `started_at`, `ended_at`
- **study_rooms**: `id`, `code` (UNIQUE), `name`, `subject`, `visibility` (`public`|`friends`|`invite`), `invite_token`, `owner_id` (FK), `max_participants`, `timer_state_json`, `shared_notes`, `is_closed`, `created_at`
- **room_participants**: `id`, `room_id` (FK), `user_id` (FK), `role` (`owner`|`member`), `mic_on`, `cam_on`, `joined_at`, UNIQUE(`room_id`, `user_id`)
- **room_messages**: `id`, `room_id` (FK), `user_id` (FK), `user_name`, `content`, `created_at`
- **ai_messages**: `id`, `user_id` (FK), `thread_id`, `role` (`user`|`assistant`), `title`, `content`, `course_context`, `is_saved`, `created_at`
- **resources**: `id`, `title`, `category` (`resource`|`scholarship`|`internship`|`competition`|`coding`), `provider`, `description`, `external_url`, `deadline_label`, `verified_note`, `created_at`
- **saved_resources**: `user_id` (FK), `resource_id` (FK), `created_at`, PRIMARY KEY(`user_id`, `resource_id`)
- **community_posts**: `id`, `user_id` (FK), `author_name`, `author_major`, `title`, `body`, `category`, `is_saved_count`, `created_at`
- **post_comments**: `id`, `post_id` (FK), `user_id` (FK), `author_name`, `body`, `created_at`
- **post_reactions**: `post_id` (FK), `user_id` (FK), `type`, PRIMARY KEY(`post_id`, `user_id`)
- **saved_posts**: `post_id` (FK), `user_id` (FK), PRIMARY KEY(`post_id`, `user_id`)
- **moderation_reports**: `id`, `reporter_id` (FK), `target_type`, `target_id`, `reason`, `status`, `created_at`
- **notifications**: `id`, `user_id` (FK), `title`, `body`, `type`, `is_read`, `created_at`
