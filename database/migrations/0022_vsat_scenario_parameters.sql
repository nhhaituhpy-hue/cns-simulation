-- Expand native training only. Do not publish scenarios or enable retired AI services.

alter table public.simulator_review_scenario_assignments
  drop constraint simulator_review_scenario_assignments_module_valid,
  add constraint simulator_review_scenario_assignments_module_valid check (
    module_id in ('dvor-1150', 'dvor-1150a', 'dme-1119a', 'dvor-220', 'dme-320', 'ads-b', 'vhf', 'vsat')
  );

alter table public.simulator_scenario_library_memberships
  drop constraint simulator_scenario_library_memberships_module_valid,
  add constraint simulator_scenario_library_memberships_module_valid check (
    module_id in ('dvor-1150', 'dvor-1150a', 'dme-1119a', 'dvor-220', 'dme-320', 'ads-b', 'vhf', 'vsat')
  );

alter table public.simulator_scenario_library_revisions
  drop constraint simulator_scenario_library_revisions_module_valid,
  add constraint simulator_scenario_library_revisions_module_valid check (
    module_id in ('dvor-1150', 'dvor-1150a', 'dme-1119a', 'dvor-220', 'dme-320', 'ads-b', 'vhf', 'vsat')
  );

alter table public.scenario_exam_code_subjects
  drop constraint scenario_exam_code_subjects_module_valid,
  add constraint scenario_exam_code_subjects_module_valid check (
    module_id in ('dvor-1150', 'dvor-1150a', 'dme-1119a', 'dvor-220', 'dme-320', 'ads-b', 'vhf', 'vsat')
  );

alter table public.scenario_exam_session_items
  drop constraint scenario_exam_session_items_module_valid,
  add constraint scenario_exam_session_items_module_valid check (
    module_id in ('dvor-1150', 'dvor-1150a', 'dme-1119a', 'dvor-220', 'dme-320', 'ads-b', 'vhf', 'vsat')
  );

insert into public.simulator_scenario_library_revisions (module_id, library_kind, revision)
values ('vsat', 'practice', 0), ('vsat', 'exam', 0)
on conflict (module_id, library_kind) do nothing;
