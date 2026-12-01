CREATE EXTENSION IF NOT EXISTS pg_trgm;
--> statement-breakpoint
CREATE INDEX clients_search_trgm ON clients USING gin (search_text gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX engagements_search_trgm ON engagements USING gin (search_text gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX items_search_trgm ON items USING gin (search_text gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX documents_search_trgm ON documents USING gin (search_text gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX tasks_search_trgm ON tasks USING gin (search_text gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX items_ref_prefix ON items (ref text_pattern_ops);
--> statement-breakpoint
CREATE INDEX clients_code_prefix ON clients (lower(short_code) text_pattern_ops);
