-- 014_timezone_set.sql
--
-- Record whether an account's timezone was ever set on purpose.
--
-- user_profiles.timezone defaults to 'UTC', and until now nothing set it, so
-- streak days and the daily XP cap rolled over at UTC midnight for everyone.
-- The app is about to adopt the browser's timezone when a user creates a dog,
-- but it must never overwrite a zone the user picked themselves. The stored
-- value cannot tell those apart: 'UTC' is both the untouched default and a
-- legitimate deliberate choice.
--
-- timezone_set is false until the timezone is set by the profile picker or
-- adopted from the browser, and the app only adopts while it is false.
--
-- Safe to apply before the app change that uses it: the column has a default,
-- and the current app neither reads nor writes it.

alter table public.user_profiles
  add column if not exists timezone_set boolean not null default false;

-- A non-UTC value can only have come from the profile picker, so those users
-- have already chosen. A deliberate 'UTC' cannot be told from the default and
-- stays false; such a user's browser zone is adopted the next time they add a
-- dog, and they can pick UTC again in their profile.
update public.user_profiles
   set timezone_set = true
 where timezone <> 'UTC'
   and timezone_set = false;

-- ---------------------------------------------------------------------------
-- ROLLBACK:
--   alter table public.user_profiles drop column if exists timezone_set;
-- ---------------------------------------------------------------------------
