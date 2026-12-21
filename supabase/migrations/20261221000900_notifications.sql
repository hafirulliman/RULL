-- LUMA Phase 6: reminders (in-app notifications) and their preferences.
--
-- Reminders are worked out in the app from data the user can already read
-- (recurring items due, budgets past their alert level, tax return deadlines),
-- so no new table is needed. Preferences live in user_preferences.notifications
-- (created in Phase 1): which reminder types are on, how many days ahead to warn
-- about recurring items, and the reminders the user dismissed.

-- Keep the preferences object small (the dismissed list is capped by the app).
alter table public.user_preferences
  add constraint user_preferences_notifications_size
  check (pg_column_size(notifications) <= 16384);

-- YA 2025 rule set, version 2: version 1 plus the official return-form deadlines.
-- Source: LHDN leaflet "Navigasi HASiL 2026", table "Submission of Income Tax
-- Return Form for the Year of Assessment 2025" (page 29): Form BE (resident, no
-- business) 30 April 2026; Form B (resident, carrying on business) 30 June 2026.
-- Version 1 stays as it was: a filed year pinned to it keeps its exact rules.
insert into public.tax_rule_sets (year_of_assessment, version, status, definition, sources, verified_on, notes)
select
  2025,
  2,
  'verified',
  definition || jsonb_build_object(
    'filing', jsonb_build_object(
      'withoutBusiness', '2026-04-30',
      'withBusiness', '2026-06-30',
      'note', 'LHDN also announces extra time for e-Filing each year (for business income, until 15 July in its 2026 leaflet). LUMA reminds you of the official deadline.'
    )
  ),
  sources || jsonb_build_array(jsonb_build_object(
    'title', 'LHDN — Navigasi HASiL 2026 leaflet (return form deadlines for YA 2025, page 29)',
    'url', 'https://www.hasil.gov.my/wp-content/uploads/navigasi-hasil-2026.pdf',
    'accessed', '2026-12-21'
  )),
  date '2026-12-21',
  'Version 1 plus the official YA 2025 return-form deadlines.'
from public.tax_rule_sets
where year_of_assessment = 2025 and version = 1;
