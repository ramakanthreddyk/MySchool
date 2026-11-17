-- Catalogue declarations are not role assignments or business approvals.
INSERT INTO app.permissions(key,module,action,sensitivity,delegable) VALUES
 ('students.view.personal','F03','field_read','personal',false),
 ('student_aliases.view.personal','F03','field_read','personal',false);
-- A trusted web runtime can author a prospect but cannot insert another state.
ALTER TABLE app.students ALTER COLUMN status SET DEFAULT 'prospect';
