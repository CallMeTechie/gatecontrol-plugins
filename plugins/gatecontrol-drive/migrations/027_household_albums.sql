-- Drive 1.34.0: a family album shared for the household (server/albums.js household): a GateControl TV without signing
-- in shows it in its photo frame (frame.js household). household_by: the person who shared it — the share holds only
-- while that person still reads the album (else it is cleared); NULL: not shared. Adding the column writes no row:
-- no album is shared for the household before someone does it.
ALTER TABLE albums ADD COLUMN household_by INTEGER;
