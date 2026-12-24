-- Booth map layout: hall size in metres and decorative objects (stage, LED,
-- columns, doors, tables) for the 2D map and the 3D draw view.
-- Run once on existing projects, after supabase/booth-draw-public.sql.
-- Shape: { "hall": { "width": 40, "depth": 22.5 } | null, "items": [...] }
-- (see src/lib/booth-layout.ts). NULL = no layout yet; old sessions keep working.

alter table booth_draw_sessions add column if not exists layout jsonb;

notify pgrst, 'reload schema';
