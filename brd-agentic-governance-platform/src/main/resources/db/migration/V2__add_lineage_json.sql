DO $$
BEGIN
  IF to_regclass('public.brd_workflow') IS NOT NULL THEN
    ALTER TABLE public.brd_workflow ADD COLUMN IF NOT EXISTS lineage_json jsonb;
  ELSIF to_regclass('governance.brd_workflow') IS NOT NULL THEN
    ALTER TABLE governance.brd_workflow ADD COLUMN IF NOT EXISTS lineage_json jsonb;
  END IF;
END $$;
