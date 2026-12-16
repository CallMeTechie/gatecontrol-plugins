-- gatecontrol-remote 1.10.0 — „GateControl-Schlüssel im Fernzugriff“ (gc.remote version 11): gateways with „Fernwartung
-- per SSH“ become devices of the kind `gateway` (source core) — GateControl keeps the key, the address and every rule; the
-- plugin only lists them, decides who sees them and asks the core for a ticket (gc.remote.gatewaySsh.open). Nothing secret.
ALTER TABLE devices ADD COLUMN core_peer_id INTEGER;      -- the gateway's peer in GateControl (kind gateway)
CREATE UNIQUE INDEX idx_devices_core_peer ON devices(core_peer_id) WHERE core_peer_id IS NOT NULL;
