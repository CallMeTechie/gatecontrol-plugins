-- Emergency access: when the sealed key was last made (named, or renewed since). NULL: from before this version, not known.
ALTER TABLE emergency ADD COLUMN sealed_at INTEGER;
