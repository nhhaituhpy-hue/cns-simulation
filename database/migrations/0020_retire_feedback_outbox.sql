-- Feedback now reads the original frozen submission or exam item on demand.
-- Keep all historical reports, snapshot triggers and immutability guards.
drop trigger if exists practice_feedback_outbox on public.practice_submissions;
drop trigger if exists legacy_exam_feedback_outbox on public.exam_attempt_items;
drop trigger if exists code_exam_feedback_outbox on public.scenario_exam_session_items;
