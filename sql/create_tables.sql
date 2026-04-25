-- Run this in Supabase Dashboard > SQL Editor

-- Paper purchases / receiving line items (linked to purchase_entry)
CREATE TABLE IF NOT EXISTS paper_purchases (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  purchase_entry_id int REFERENCES purchase_entry(id),  -- links to master purchase entry
  paper_code text NOT NULL,
  weight_kg numeric NOT NULL,
  received_gsm numeric,
  confirmed_match boolean DEFAULT true,
  discrepancy_type text,          -- 'wrong_design', 'damaged_reel', 'weight_mismatch', 'gsm_mismatch', null = no issue
  discrepancy_notes text,
  created_at timestamptz DEFAULT now()
);

-- Enable RLS but allow anon access (same pattern as other tables)
ALTER TABLE paper_purchases ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all for anon" ON paper_purchases FOR ALL USING (true) WITH CHECK (true);

-- Paper production log (impregnation runs)
CREATE TABLE IF NOT EXISTS paper_production_log (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  paper_code text NOT NULL,
  pi_number text,
  finish text,
  machine_id text NOT NULL,       -- '4ft' or '6ft'
  opening_weight numeric NOT NULL,
  closing_weight numeric,
  consumption numeric,            -- auto: opening - closing
  opening_weight_img text,        -- URL to photo in storage
  closing_weight_img text,        -- URL to photo in storage
  sheets_cut int,
  start_time timestamptz DEFAULT now(),
  end_time timestamptz,
  shift text,                     -- 'Day' or 'Night'
  production_date date NOT NULL DEFAULT CURRENT_DATE,
  remarks text,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE paper_production_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all for anon" ON paper_production_log FOR ALL USING (true) WITH CHECK (true);

-- Create storage bucket for production images (if not exists)
-- This needs to be done via Supabase Dashboard > Storage > New Bucket
-- Bucket name: "production-images"
-- Public: Yes (for image URLs to work in the app)
