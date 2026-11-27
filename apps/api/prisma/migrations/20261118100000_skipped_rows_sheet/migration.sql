-- Which worksheet a skipped row came from (D30).
ALTER TABLE skipped_rows ADD COLUMN sheet text NOT NULL DEFAULT '';
