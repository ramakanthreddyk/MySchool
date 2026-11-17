-- Eligibility vocabulary only. This does not grant a role, capability,
-- policy approval, runtime table privilege or HTTP route.
INSERT INTO app.permissions(key,module,action,sensitivity,delegable) VALUES
 ('admissions_consent_evidence.create','F12','create','restricted',false),
 ('admissions_consent_evidence.verify','F12','verify','restricted',false),
 ('admissions_consent_evidence.withdraw','F12','withdraw','restricted',false),
 ('admissions_consent_evidence.view','F12','view','restricted',false);
INSERT INTO app.capability_definitions(key,module,action,protected_continuity,dependency_manifest) VALUES
 ('students.admissions_consent_evidence.create','F12','create',false,'{"schema_version":1,"kind":"manifest","entries":[{"key":"capability_key","value_type":"text","text":"students.students.view"},{"key":"dependency_kind","value_type":"required"}]}'::jsonb),
 ('students.admissions_consent_evidence.verify','F12','verify',false,'{"schema_version":1,"kind":"manifest","entries":[{"key":"capability_key","value_type":"text","text":"students.students.view"},{"key":"dependency_kind","value_type":"required"}]}'::jsonb),
 ('students.admissions_consent_evidence.withdraw','F12','withdraw',false,'{"schema_version":1,"kind":"manifest","entries":[{"key":"capability_key","value_type":"text","text":"students.students.view"},{"key":"dependency_kind","value_type":"required"}]}'::jsonb);
