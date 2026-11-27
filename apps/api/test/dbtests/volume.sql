-- Volume data set of the database tests (D63): N projects x 3 logs (SD, MS, AB) x about R rows each, generated in
-- SQL (deterministic: the same arguments give the same data). Used by perf-explain.int.test.ts (EXPLAIN on the hot
-- queries) and scripts/ops/backup-drill (backup -> restore -> verify). Runs as a superuser or as the migrator with
-- app.user_role = SYSTEM; defines a temporary function only (pg_temp), nothing is left in the schema.
--
--   SELECT pg_temp.dbt_volume(p_projects => 40, p_rows_per_log => 800, p_author => '<user uuid>');
--
-- Shape per log: ceil(R / 1.4) Submittal Ref. Nos; per 10 Refs 7 have one revision, 2 two and 1 three (1.4 rows per Ref.).
-- The highest revision is L, earlier ones S (consultant code C or D); 2 % of the latest rows are terminated (TR -> X).
-- Latest codes: A 30 %, B 20 %, C 10 %, D 5 %, E 3 %, submitted without code (UR) 17 %, planned only (NS) 15 %.
-- 9 disciplines, 6 groups, 12 categories, 25 subcontractors shared across projects, SD / AB with 3 location lines.
-- Per project also: 5 open corrections, 10 comments, 2 issues, one closed month (2026-09) per log with its frozen rows.
CREATE OR REPLACE FUNCTION pg_temp.dbt_volume(p_projects int, p_rows_per_log int, p_author uuid) RETURNS int
LANGUAGE plpgsql AS $fn$
DECLARE
  v_template uuid;
  v_refs int := ceil(p_rows_per_log / 1.4);
  v_rows int;
BEGIN
  SELECT id INTO v_template FROM template_versions WHERE code = 'unified-v1';
  IF v_template IS NULL THEN
    INSERT INTO template_versions (code, name) VALUES ('unified-v1', 'Unified v1') RETURNING id INTO v_template;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM reference_sets WHERE template_version_id = v_template AND scope_key = 'TEMPLATE') THEN
    INSERT INTO reference_sets (template_version_id, scope_key) VALUES (v_template, 'TEMPLATE');
  END IF;
  INSERT INTO status_codes (reference_set_id, code, description, category, seq)
  SELECT s.id, c.code, c.code, c.category::"StatusGroup", c.seq
  FROM reference_sets s,
       (VALUES ('A', 'APPROVED', 0), ('B', 'APPROVED', 1), ('C', 'REJECTED', 2), ('D', 'REJECTED', 3), ('E', 'OTHER', 4),
               ('TR', 'OTHER', 5), ('UR', 'UNDER_REVIEW', 6), ('NS', 'NOT_SUBMITTED', 7)) AS c(code, category, seq)
  WHERE s.template_version_id = v_template AND s.scope_key = 'TEMPLATE'
  ON CONFLICT DO NOTHING;

  INSERT INTO projects (code, name, client, consultant, main_contractor, status, template_version_id, last_synced_at, approved_at)
  SELECT format('v%s', lpad(p::text, 3, '0')), format('Volume Tower %s', p), 'Client', 'Consultant', 'Innovo', 'ACTIVE',
         v_template, now(), now()
  FROM generate_series(1, p_projects) p;

  INSERT INTO source_files (project_id, log_type, origin, path, file_name, last_modified_at, status, size_bytes, e_tag)
  SELECT pr.id, l.t::"LogType", 'SHAREPOINT', format('/Logs/%s/%s.xlsx', pr.code, l.t), format('%s-%s.xlsx', pr.code, l.t),
         now() - interval '2 hours', 'ACTIVE', 400000, md5(pr.code || l.t)
  FROM projects pr CROSS JOIN (VALUES ('SD'), ('MS'), ('AB')) l(t) WHERE pr.code LIKE 'v%';

  INSERT INTO sync_runs (file_id, project_id, log_type, trigger, status, finished_at, counts)
  SELECT f.id, f.project_id, f.log_type, 'SCHEDULE', 'SUCCEEDED', now(), jsonb_build_object('rows', p_rows_per_log)
  FROM source_files f JOIN projects pr ON pr.id = f.project_id WHERE pr.code LIKE 'v%';

  PERFORM pg_temp.dbt_volume_rows(v_refs);
  PERFORM pg_temp.dbt_volume_app_data(p_author);
  SELECT count(*) INTO v_rows FROM submittal_rows;
  RETURN v_rows;
END $fn$;

-- The log rows of every volume project (set-based: one INSERT).
CREATE OR REPLACE FUNCTION pg_temp.dbt_volume_rows(p_refs int) RETURNS void LANGUAGE plpgsql AS $fn$
BEGIN
  INSERT INTO submittal_rows (project_id, log_type, source_file_id, sheet, row_number, row_key, submittal_ref, rev,
    subcontractor, planned_submission_date, date_submitted, date_returned, consultant_code, remarks, overdue_days,
    category, location_1, location_2, location_3, title, drawing_no, material_item, material_description, manufacturer,
    revision_state, status, discipline, group_name, last_sync_run_id)
  SELECT g.project_id, g.log_type, g.file_id, g.log_type || ' Log', g.row_number,
         format('%s|UNIFIED|%s|%s', g.log_type, g.ref, g.rev), g.ref, g.rev,
         format('Subcontractor %s', lpad((((g.i * 7) + g.p) % 25 + 1)::text, 2, '0')),
         g.planned, CASE WHEN g.code <> 'NS' THEN g.planned + (g.i % 20 - 5) END,
         CASE WHEN g.code NOT IN ('NS', 'UR') THEN g.planned + (g.i % 20 - 5) + 10 + g.i % 11 END,
         CASE WHEN g.code NOT IN ('NS', 'UR') THEN g.code END,
         CASE WHEN g.i % 13 = 0 THEN 'Awaiting consultant comments on the transmittal' END,
         CASE WHEN g.code = 'UR' AND g.i % 3 = 0 THEN 1 + g.i % 30 END,
         (ARRAY['1.04 Concrete Works', '1.05 Steel Works', '2.01 Joinery', '2.02 Doors', '2.03 Finishes', '3.01 Facade',
                '3.02 Glazing', '4.01 Landscape', '5.01 Roads', '6.01 Fire Fighting', '6.02 Lighting', '6.03 HVAC'])[g.i % 12 + 1],
         CASE WHEN g.log_type <> 'MS' THEN format('P%s', lpad((g.i % 8 + 1)::text, 2, '0')) END,
         CASE WHEN g.log_type <> 'MS' THEN format('Level %s', g.i % 30) END,
         CASE WHEN g.log_type <> 'MS' THEN format('Zone %s', chr(65 + g.i % 6)) END,
         format('%s %s package %s', (ARRAY['Door', 'Window', 'Slab', 'Column', 'Ceiling', 'Pump', 'Facade', 'Stair'])[g.i % 8 + 1],
                g.log_type, g.i),
         CASE WHEN g.log_type <> 'MS' THEN format('%s-DWG-%s', g.code_p, lpad(g.i::text, 5, '0')) END,
         CASE WHEN g.log_type = 'MS' THEN (ARRAY['Ready mix concrete', 'Rebar', 'Gypsum board', 'Paint', 'Tiles'])[g.i % 5 + 1] END,
         CASE WHEN g.log_type = 'MS' THEN format('Material submittal %s for %s', g.i, g.code_p) END,
         CASE WHEN g.log_type = 'MS' THEN (ARRAY['Acme', 'Globex', 'Initech', 'Umbrella'])[g.i % 4 + 1] END,
         g.state::"RevisionState", g.code,
         (ARRAY['ARC', 'STU', 'MEP', 'CIV', 'LAN', 'FAC', 'INT', 'FLS', 'OT'])[g.i % 9 + 1],
         (ARRAY['1. Structure', '2. Architecture', '3. Facade', '4. Landscape', '5. Infrastructure', '6. Services'])[g.i % 6 + 1],
         g.run_id
  FROM (
    SELECT f.project_id, f.log_type, f.id AS file_id, r.id AS run_id, pr.code AS code_p,
           substring(pr.code FROM 2)::int AS p, i, rev,
           format('%s-%s-%s', pr.code, f.log_type, lpad(i::text, 4, '0')) AS ref,
           (date '2026-01-05' + ((i * 3) % 300)) AS planned,
           (row_number() OVER (PARTITION BY f.id ORDER BY i, rev))::int + 7 AS row_number,
           CASE WHEN rev < revs - 1 THEN 'S' WHEN i % 50 = 7 THEN 'X' ELSE 'L' END AS state,
           CASE WHEN rev < revs - 1 THEN (CASE WHEN i % 2 = 0 THEN 'C' ELSE 'D' END)
                WHEN i % 50 = 7 THEN 'TR'
                ELSE (ARRAY['A','A','A','A','A','A','B','B','B','B','C','C','D','E','UR','UR','UR','NS','NS','NS'])[i % 20 + 1]
           END AS code
    FROM source_files f
    JOIN projects pr ON pr.id = f.project_id AND pr.code LIKE 'v%'
    JOIN sync_runs r ON r.file_id = f.id
    CROSS JOIN generate_series(1, p_refs) i
    CROSS JOIN LATERAL (SELECT 1 + (i % 10 >= 7)::int + (i % 10 = 9)::int AS revs) n
    CROSS JOIN LATERAL generate_series(0, n.revs - 1) rev
  ) g;
END $fn$;

-- App-only data that lives next to the rows: corrections (with the overrides copy), comments, issues, a closed month.
CREATE OR REPLACE FUNCTION pg_temp.dbt_volume_app_data(p_author uuid) RETURNS void LANGUAGE plpgsql AS $fn$
BEGIN
  INSERT INTO corrections (project_id, submittal_id, field, excel_value, corrected_value, reason, created_by)
  SELECT r.project_id, r.id, 'subcontractor', to_jsonb(r.subcontractor), '"Corrected Subcontractor"',
         'Name typed wrong in the Excel', p_author
  FROM (SELECT s.*, row_number() OVER (PARTITION BY s.project_id ORDER BY s.submittal_ref) AS n
        FROM submittal_rows s WHERE s.revision_state = 'L' AND s.log_type = 'SD') r
  WHERE r.n <= 5;
  UPDATE submittal_rows s SET overrides = jsonb_build_object('subcontractor', c.corrected_value)
  FROM corrections c WHERE c.submittal_id = s.id AND c.status = 'ACTIVE';

  INSERT INTO comments (project_id, submittal_id, author_id, body)
  SELECT r.project_id, r.id, p_author, format('Comment %s on %s', r.n, r.submittal_ref)
  FROM (SELECT s.*, row_number() OVER (PARTITION BY s.project_id ORDER BY s.submittal_ref DESC) AS n
        FROM submittal_rows s WHERE s.revision_state = 'L') r
  WHERE r.n <= 10;

  INSERT INTO issues (project_id, type, title)
  SELECT pr.id, t.type::"IssueType", format('%s %s', t.type, pr.code)
  FROM projects pr CROSS JOIN (VALUES ('CONCERN'), ('IMPACT')) t(type) WHERE pr.code LIKE 'v%';

  INSERT INTO month_snapshots (project_id, log_type, month, version, trigger, closed_by, report_date, rejection_target,
    review_days_rev0, review_days_resubmission, kpis, monthly_progress)
  SELECT f.project_id, f.log_type, '2026-09', 1, 'CLOSE', p_author, '2026-09-30', 0.1, 14, 14,
         jsonb_build_object('tiles', jsonb_build_object('total', (SELECT count(*) FROM submittal_rows s
           WHERE s.source_file_id = f.id AND s.revision_state = 'L'))), '[]'
  FROM source_files f JOIN projects pr ON pr.id = f.project_id AND pr.code LIKE 'v%';
  INSERT INTO month_snapshot_rows (snapshot_id, submittal_id, seq, submittal_ref, rev, status, data)
  SELECT m.id, s.id, row_number() OVER (PARTITION BY m.id ORDER BY s.submittal_ref)::int, s.submittal_ref, s.rev, s.status,
         jsonb_build_object('title', s.title, 'subcontractor', s.subcontractor)
  FROM month_snapshots m JOIN submittal_rows s ON s.project_id = m.project_id AND s.log_type = m.log_type AND s.revision_state = 'L';

  INSERT INTO audit_log (project_id, actor_id, action, entity_type)
  SELECT pr.id, p_author, 'volume.seeded', 'project' FROM projects pr WHERE pr.code LIKE 'v%';
END $fn$;
