-- ==============================================================================
-- Fog Mode - Supabase PostgreSQL Permissions, RLS & Indexes
-- Run this once in Supabase Dashboard -> SQL Editor for project barweqwpycwdhleqiiub
-- ==============================================================================

-- 1. Least-privilege read access for the Fog Mode Express backend (service_role)
GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT ON public."Train_deets", public."Trains" TO service_role;

-- 2. Enable Row Level Security (RLS) on exposed public tables
--    (service_role bypasses RLS; unauthenticated anon role has no SELECT grant)
ALTER TABLE public."Train_deets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Trains" ENABLE ROW LEVEL SECURITY;

-- 3. Indexes for fast train number, station code, and corridor lookups
CREATE INDEX IF NOT EXISTS idx_train_deets_train_no
  ON public."Train_deets" ("Train No");

CREATE INDEX IF NOT EXISTS idx_train_deets_station_code
  ON public."Train_deets" ("Station Code");

CREATE INDEX IF NOT EXISTS idx_trains_train_no
  ON public."Trains" ("Train No");

CREATE INDEX IF NOT EXISTS idx_trains_station_code
  ON public."Trains" ("Station Code");
