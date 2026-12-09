-- Fill in the built plan features that the original seed did not leave on the live plans.
-- Professional adds the qualification checklist, the audit package and priority support.
-- Neither plan includes AI.
INSERT INTO "plan_entitlements" ("id", "plan_id", "key", "enabled")
SELECT gen_random_uuid(), p."id", k."key", true
FROM "subscription_plans" p
CROSS JOIN (
  VALUES
    ('feature.documents'),
    ('feature.academy'),
    ('feature.templates'),
    ('feature.public_record'),
    ('support.email')
) AS k("key")
WHERE p."key" IN ('starter', 'professional')
ON CONFLICT ("plan_id", "key") DO NOTHING;

INSERT INTO "plan_entitlements" ("id", "plan_id", "key", "enabled")
SELECT gen_random_uuid(), p."id", k."key", true
FROM "subscription_plans" p
CROSS JOIN (
  VALUES
    ('feature.dq_files'),
    ('feature.audit_center'),
    ('support.priority')
) AS k("key")
WHERE p."key" = 'professional'
ON CONFLICT ("plan_id", "key") DO NOTHING;

-- AI is not part of either plan. Document type and expiration are entered by the customer.
DELETE FROM "plan_entitlements" WHERE "key" IN ('feature.ai_documents', 'feature.ai_support');

UPDATE "lessons"
SET "body" = replace("body",
  '- If your company turned on AI suggestions, TruckPilot Pro suggests the type and expiration date. Nothing changes until you confirm it.',
  '- Enter the document type and expiration date yourself. Reminders use the date you enter.')
WHERE "body" LIKE '%AI suggestions%';

UPDATE "lessons"
SET "body" = replace("body",
  'Search the help center or ask the assistant in **Help & Support**. The assistant answers only from our published help articles and tells you when it doesn''t know. You can always open a ticket.',
  'Search the help center, or open a ticket in **Help & Support**.')
WHERE "body" LIKE '%ask the assistant%';

UPDATE "quizzes"
SET "questions" = replace(replace(replace(replace("questions"::text,
  'What happens when AI suggests an expiration date for a document?',
  'Who enters a document''s expiration date?'),
  'It is saved automatically',
  'It is filled in automatically'),
  'Nothing changes until you confirm it',
  'You enter it when you upload or edit the document'),
  'AI suggestions are only applied after a person confirms them.',
  'Reminders use the expiration date you enter.')::json
WHERE "questions"::text LIKE '%AI suggests an expiration%';
