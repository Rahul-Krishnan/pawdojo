-- 015_dog_archived_at.sql
--
-- Let a dog be archived and brought back.
--
-- Until now the only way to take a dog off the dashboard was to delete it,
-- which removes its sessions, lesson progress and streak for good. Archiving
-- hides the dog from the dog switcher and keeps everything it has.
--
-- archived_at is null for a dog in use and holds the time it was archived
-- otherwise. A timestamp, not a boolean, so the profile can say when.
--
-- Safe to apply before the app change that uses it: the column is nullable,
-- every existing dog stays unarchived, and the current app neither reads nor
-- writes it. Client roles cannot update dogs at all (migration 008), so only
-- the server actions can set it.

alter table public.dogs
  add column if not exists archived_at timestamptz;

-- ---------------------------------------------------------------------------
-- ROLLBACK:
--   alter table public.dogs drop column if exists archived_at;
-- ---------------------------------------------------------------------------
