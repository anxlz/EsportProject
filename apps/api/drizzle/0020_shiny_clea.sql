CREATE TABLE "app"."contract_party_details" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"contract_id" uuid NOT NULL,
	"personal_data" text,
	"sensitive_data" text,
	"updated_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contract_party_details_org_id_unique" UNIQUE("organization_id","id"),
	CONSTRAINT "contract_party_details_contract_unique" UNIQUE("organization_id","contract_id"),
	CONSTRAINT "contract_party_details_personal_ciphertext" CHECK ("app"."contract_party_details"."personal_data" is null or "app"."contract_party_details"."personal_data" like 'v1.%'),
	CONSTRAINT "contract_party_details_sensitive_ciphertext" CHECK ("app"."contract_party_details"."sensitive_data" is null or "app"."contract_party_details"."sensitive_data" like 'v1.%')
);
--> statement-breakpoint
CREATE TABLE "app"."projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"status" text DEFAULT 'planned' NOT NULL,
	"start_date" date,
	"due_date" date,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "projects_org_id_unique" UNIQUE("organization_id","id"),
	CONSTRAINT "projects_status" CHECK ("app"."projects"."status" in ('planned', 'active', 'completed', 'archived')),
	CONSTRAINT "projects_date_order" CHECK ("app"."projects"."start_date" is null or "app"."projects"."due_date" is null or "app"."projects"."start_date" <= "app"."projects"."due_date")
);
--> statement-breakpoint
CREATE TABLE "app"."tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid,
	"title" text NOT NULL,
	"description" text,
	"status" text DEFAULT 'todo' NOT NULL,
	"priority" text DEFAULT 'normal' NOT NULL,
	"assignee_user_id" uuid,
	"created_by_user_id" uuid NOT NULL,
	"due_date" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tasks_org_id_unique" UNIQUE("organization_id","id"),
	CONSTRAINT "tasks_status" CHECK ("app"."tasks"."status" in ('todo', 'in_progress', 'done', 'cancelled')),
	CONSTRAINT "tasks_priority" CHECK ("app"."tasks"."priority" in ('low', 'normal', 'high', 'urgent'))
);
--> statement-breakpoint
CREATE TABLE "app"."trips" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"title" text NOT NULL,
	"destination" text NOT NULL,
	"purpose" text,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"status" text DEFAULT 'planned' NOT NULL,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trips_org_id_unique" UNIQUE("organization_id","id"),
	CONSTRAINT "trips_status" CHECK ("app"."trips"."status" in ('planned', 'booked', 'completed', 'cancelled')),
	CONSTRAINT "trips_date_order" CHECK ("app"."trips"."start_date" <= "app"."trips"."end_date")
);
--> statement-breakpoint
ALTER TABLE "app"."approval_requests" ADD COLUMN "document_settings_snapshot" jsonb;--> statement-breakpoint
UPDATE "app"."approval_requests" AS ar
SET "document_settings_snapshot" = jsonb_build_object(
	'organizationName', o."name",
	'legalNameEn', ds."legal_name_en",
	'legalNameAr', ds."legal_name_ar",
	'commercialRegistration', ds."commercial_registration",
	'taxNumber', ds."tax_number",
	'addressEn', ds."address_en",
	'addressAr', ds."address_ar",
	'email', ds."email",
	'phone', ds."phone",
	'website', ds."website",
	'headerTextEn', ds."header_text_en",
	'headerTextAr', ds."header_text_ar",
	'footerTextEn', ds."footer_text_en",
	'footerTextAr', ds."footer_text_ar",
	'logoFileId', ds."logo_file_id",
	'logoPosition', COALESCE(ds."logo_position", 'start'),
	'backgroundKind', COALESCE(ds."background_kind", 'none'),
	'backgroundFileId', ds."background_file_id",
	'backgroundFit', COALESCE(ds."background_fit", 'cover'),
	'contentSafeAreaTopMm', ds."content_safe_area_top_mm",
	'contentSafeAreaBottomMm', ds."content_safe_area_bottom_mm",
	'contentSafeAreaStartMm', ds."content_safe_area_start_mm",
	'contentSafeAreaEndMm', ds."content_safe_area_end_mm",
	'contentBackdrop', COALESCE(ds."content_backdrop", 0),
	'marginTopMm', COALESCE(ds."margin_top_mm", 20),
	'marginBottomMm', COALESCE(ds."margin_bottom_mm", 20),
	'marginStartMm', COALESCE(ds."margin_start_mm", 18),
	'marginEndMm', COALESCE(ds."margin_end_mm", 18),
	'pageBorder', COALESCE(ds."page_border", false),
	'fontSizePt', COALESCE(ds."font_size_pt", 10.5),
	'lineHeight', COALESCE(ds."line_height", 1.55),
	'defaultLanguage', COALESCE(ds."default_language", 'bilingual'),
	'stampFileId', ds."stamp_file_id",
	'stampPosition', COALESCE(ds."stamp_position", 'end'),
	'stampWidthMm', COALESCE(ds."stamp_width_mm", 35)
)
FROM "app"."organizations" AS o
LEFT JOIN "app"."document_settings" AS ds ON ds."organization_id" = o."id"
WHERE ar."organization_id" = o."id"
	AND ar."status" = 'approved'
	AND ar."document_settings_snapshot" IS NULL;--> statement-breakpoint
ALTER TABLE "app"."contract_party_details" ADD CONSTRAINT "contract_party_details_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "app"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."contract_party_details" ADD CONSTRAINT "contract_party_details_contract_fk" FOREIGN KEY ("organization_id","contract_id") REFERENCES "app"."contracts"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."projects" ADD CONSTRAINT "projects_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."projects" ADD CONSTRAINT "projects_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "app"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."tasks" ADD CONSTRAINT "tasks_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."tasks" ADD CONSTRAINT "tasks_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "app"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."tasks" ADD CONSTRAINT "tasks_project_fk" FOREIGN KEY ("organization_id","project_id") REFERENCES "app"."projects"("organization_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."tasks" ADD CONSTRAINT "tasks_assignee_fk" FOREIGN KEY ("organization_id","assignee_user_id") REFERENCES "app"."organization_members"("organization_id","user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."trips" ADD CONSTRAINT "trips_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."trips" ADD CONSTRAINT "trips_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "app"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "projects_org_status_idx" ON "app"."projects" USING btree ("organization_id","status");--> statement-breakpoint
CREATE INDEX "tasks_org_status_idx" ON "app"."tasks" USING btree ("organization_id","status");--> statement-breakpoint
CREATE INDEX "tasks_assignee_idx" ON "app"."tasks" USING btree ("organization_id","assignee_user_id","due_date");--> statement-breakpoint
CREATE INDEX "trips_org_dates_idx" ON "app"."trips" USING btree ("organization_id","start_date","end_date");--> statement-breakpoint
ALTER TABLE app.projects ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE app.tasks ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE app.trips ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE app.contract_party_details ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON TABLE app.projects, app.tasks, app.trips, app.contract_party_details FROM %I', r);
    END IF;
  END LOOP;
END $$;