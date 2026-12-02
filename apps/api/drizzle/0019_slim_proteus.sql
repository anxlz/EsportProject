ALTER TABLE "app"."document_settings" ADD COLUMN "background_fit" text DEFAULT 'cover' NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."document_settings" ADD COLUMN "content_safe_area_top_mm" integer;--> statement-breakpoint
ALTER TABLE "app"."document_settings" ADD COLUMN "content_safe_area_bottom_mm" integer;--> statement-breakpoint
ALTER TABLE "app"."document_settings" ADD COLUMN "content_safe_area_start_mm" integer;--> statement-breakpoint
ALTER TABLE "app"."document_settings" ADD COLUMN "content_safe_area_end_mm" integer;--> statement-breakpoint
ALTER TABLE "app"."document_settings" ADD COLUMN "content_backdrop" integer DEFAULT 0 NOT NULL;