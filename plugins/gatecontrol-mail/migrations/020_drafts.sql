-- Mail 1.26.0: the list of drafts. `rev` counts the changes (a change made on an older one is a conflict), `save_key` names the last
-- one (an app whose answer was lost knows its own), `client_key` the draft an app made (made once, also when it asks twice).
ALTER TABLE drafts ADD COLUMN rev INTEGER NOT NULL DEFAULT 1;
ALTER TABLE drafts ADD COLUMN save_key TEXT;
ALTER TABLE drafts ADD COLUMN client_key TEXT;
-- what stands in To, Cc and Bcc and is no address yet, as typed
ALTER TABLE drafts ADD COLUMN partial_json TEXT;
CREATE UNIQUE INDEX drafts_client ON drafts (user_id, client_key) WHERE client_key IS NOT NULL;
-- the key an app gave an attachment: asked for twice it is there once
ALTER TABLE draft_atts ADD COLUMN att_key TEXT;
CREATE INDEX drafts_list ON drafts (user_id, updated_at);
-- answers and forwards the server filled in count as changed once somebody wrote in them (saved again later than that)
UPDATE drafts SET rev = 2 WHERE updated_at > created_at + 2000;
