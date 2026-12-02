-- 013_training_session_lesson.sql
--
-- Record which lesson a training session was for.
--
-- training_sessions only stored skill_id, so the app could not tell which
-- lesson of a skill had been practiced. Every screen that names a session's
-- lesson showed the FIRST lesson of the skill instead: logging "Sit: Adding
-- the Cue" appeared as "Sit: Lure and Capture" in Recent Sessions and Session
-- History, and a lesson that had never been practiced showed another lesson's
-- history and "Practiced N times" count.
--
-- The column is nullable: sessions logged before this migration keep a null
-- lesson_id unless the backfill below can identify their lesson, and the app
-- labels those by skill. ON DELETE SET NULL keeps a user's session history if
-- a lesson is ever removed from the curriculum.

alter table public.training_sessions
  add column if not exists lesson_id uuid
    references public.lessons(id) on delete set null;

create index if not exists idx_sessions_dog_lesson
  on public.training_sessions(dog_id, lesson_id);

-- Backfill what can be known for certain. A first-time log writes the session
-- and its lesson_completions row in the same server action, so a completion
-- for the same dog and skill stamped within 30 seconds after the session
-- identifies the lesson. Retakes created no completion and stay null.
update public.training_sessions s
   set lesson_id = c.lesson_id
  from public.lesson_completions c
  join public.lessons l on l.id = c.lesson_id
 where s.lesson_id is null
   and c.dog_id = s.dog_id
   and l.skill_id = s.skill_id
   and c.completed_at >= s.logged_at
   and c.completed_at < s.logged_at + interval '30 seconds';

-- ---------------------------------------------------------------------------
-- ROLLBACK:
--   drop index if exists public.idx_sessions_dog_lesson;
--   alter table public.training_sessions drop column if exists lesson_id;
-- ---------------------------------------------------------------------------
