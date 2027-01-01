-- Mail 1.20.1: what a draft notes about the mail it answers or forwards, and about an attachment it takes along from one (server/
-- originals.js): at the send both have to be the same still. NULL: a draft from before.
ALTER TABLE drafts ADD COLUMN reply_ref TEXT;
ALTER TABLE draft_atts ADD COLUMN src_ref TEXT;
