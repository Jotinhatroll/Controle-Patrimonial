-- Commit before using the new PostgreSQL enum values in other statements.
alter type public.app_role add value if not exists 'obra_praca';
alter type public.app_role add value if not exists 'obra_marista';
