BEGIN;
-- Forced owner RLS still applies. This isolated first slice has no saved transaction ledger yet.
GRANT UPDATE,DELETE ON accounts TO veloquid_finance;
COMMIT;
