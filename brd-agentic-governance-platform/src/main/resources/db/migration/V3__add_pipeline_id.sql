DO $$
BEGIN
  IF to_regclass('public.brd_workflow') IS NOT NULL THEN
    ALTER TABLE public.brd_workflow ADD COLUMN IF NOT EXISTS pipeline_id VARCHAR(128);
    ALTER TABLE public.brd_workflow ADD COLUMN IF NOT EXISTS pipeline_update_id VARCHAR(128);
    ALTER TABLE public.brd_workflow ADD COLUMN IF NOT EXISTS pipeline_status VARCHAR(50);
    ALTER TABLE public.brd_workflow ADD COLUMN IF NOT EXISTS pipeline_target_table VARCHAR(500);
    ALTER TABLE public.brd_workflow ADD COLUMN IF NOT EXISTS pipeline_updated_at TIMESTAMPTZ;
  ELSIF to_regclass('governance.brd_workflow') IS NOT NULL THEN
    ALTER TABLE governance.brd_workflow ADD COLUMN IF NOT EXISTS pipeline_id VARCHAR(128);
    ALTER TABLE governance.brd_workflow ADD COLUMN IF NOT EXISTS pipeline_update_id VARCHAR(128);
    ALTER TABLE governance.brd_workflow ADD COLUMN IF NOT EXISTS pipeline_status VARCHAR(50);
    ALTER TABLE governance.brd_workflow ADD COLUMN IF NOT EXISTS pipeline_target_table VARCHAR(500);
    ALTER TABLE governance.brd_workflow ADD COLUMN IF NOT EXISTS pipeline_updated_at TIMESTAMPTZ;
  END IF;
END $$;
