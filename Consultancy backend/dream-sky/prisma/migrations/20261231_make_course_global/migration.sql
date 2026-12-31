-- Make Course global (not required to belong to a single University)
ALTER TABLE "Course" ALTER COLUMN "universityId" DROP NOT NULL;

-- Switch FK to ON DELETE SET NULL so deleting a university does not delete global/shared courses
DO $$
DECLARE
  fk_name text;
BEGIN
  SELECT tc.constraint_name INTO fk_name
  FROM information_schema.table_constraints tc
  JOIN information_schema.key_column_usage kcu
    ON tc.constraint_name = kcu.constraint_name
   AND tc.table_schema = kcu.table_schema
  WHERE tc.table_name = 'Course'
    AND tc.constraint_type = 'FOREIGN KEY'
    AND kcu.column_name = 'universityId'
  LIMIT 1;

  IF fk_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE "Course" DROP CONSTRAINT %I', fk_name);
  END IF;
END $$;

ALTER TABLE "Course"
  ADD CONSTRAINT "Course_universityId_fkey"
  FOREIGN KEY ("universityId") REFERENCES "University"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
