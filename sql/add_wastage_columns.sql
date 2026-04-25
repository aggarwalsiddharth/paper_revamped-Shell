-- Run in Supabase SQL Editor
ALTER TABLE paper_production_log
  ADD COLUMN IF NOT EXISTS paper_gsm numeric,
  ADD COLUMN IF NOT EXISTS wastage numeric;
