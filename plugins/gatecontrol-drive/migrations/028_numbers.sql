-- Numbers of entries and team folders are given once (1.37.2, server/numbers.js). node_seq / team_seq: the highest that was ever removed.
-- The highest team folder something still knows of counts as removed.
INSERT OR IGNORE INTO meta (key, value)
  SELECT 'team_seq', COALESCE(MAX(n), 0) FROM (
    SELECT CAST(substr(area_id, 6) AS INTEGER) AS n FROM links WHERE area_id LIKE 'team:%'
    UNION ALL SELECT CAST(substr(area_id, 6) AS INTEGER) FROM guard_log WHERE area_id LIKE 'team:%');
