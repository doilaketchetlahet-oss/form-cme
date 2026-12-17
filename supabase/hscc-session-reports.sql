-- HSCC Event Portal: Session PDF Report columns on public.event_sessions
-- Supports hybrid PDF reports (Google Drive share link OR direct PDF upload <= 10MB).
-- Idempotent and safe to re-run on existing installations. Does not modify existing rows.

alter table public.event_sessions
  add column if not exists report_pdf_url text not null default '';

alter table public.event_sessions
  add column if not exists report_pdf_label text not null default '';

notify pgrst, 'reload schema';
