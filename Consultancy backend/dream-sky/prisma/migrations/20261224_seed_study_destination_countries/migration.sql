-- Additive, non-destructive seed of study destination countries (Malta, Cyprus, France, Spain, etc.)
-- Inserts only destinations whose name and ISO code do not already exist in "Country".

INSERT INTO "Country" ("id", "name", "code", "createdAt", "updatedAt")
SELECT v.id, v.name, v.code, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (
    VALUES
        ('country-seed-au', 'Australia', 'AU'),
        ('country-seed-uk', 'United Kingdom', 'UK'),
        ('country-seed-ca', 'Canada', 'CA'),
        ('country-seed-us', 'United States', 'US'),
        ('country-seed-nz', 'New Zealand', 'NZ'),
        ('country-seed-mt', 'Malta', 'MT'),
        ('country-seed-cy', 'Cyprus', 'CY'),
        ('country-seed-fr', 'France', 'FR'),
        ('country-seed-es', 'Spain', 'ES'),
        ('country-seed-de', 'Germany', 'DE'),
        ('country-seed-ie', 'Ireland', 'IE'),
        ('country-seed-it', 'Italy', 'IT'),
        ('country-seed-nl', 'Netherlands', 'NL'),
        ('country-seed-dk', 'Denmark', 'DK'),
        ('country-seed-fi', 'Finland', 'FI'),
        ('country-seed-se', 'Sweden', 'SE'),
        ('country-seed-jp', 'Japan', 'JP'),
        ('country-seed-kr', 'South Korea', 'KR'),
        ('country-seed-ae', 'United Arab Emirates', 'AE')
) AS v(id, name, code)
WHERE NOT EXISTS (
    SELECT 1 FROM "Country" c
    WHERE LOWER(c."name") = LOWER(v.name)
       OR UPPER(c."code") = UPPER(v.code)
       OR (UPPER(v.code) = 'UK' AND UPPER(c."code") = 'GB')
);
