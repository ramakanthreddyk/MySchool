ALTER TABLE app.assessment_results DROP CONSTRAINT assessment_results_mark;

ALTER TABLE app.assessment_results
 ADD CONSTRAINT assessment_results_mark
 CHECK (
  (absent AND mark IS NULL) OR
  (NOT absent AND (
   (mark IS NULL AND grade_label IS NOT NULL) OR
   (mark IS NOT NULL AND mark>=0)
  ))
 );
