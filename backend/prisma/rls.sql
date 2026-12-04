-- Checkpoint Row Level Security (RLS) Policies
-- Applied to Supabase PostgreSQL database

-- 1. Enable Row Level Security across all 7 public tables
ALTER TABLE "public"."users" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."event_staff" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."checkpoints" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."checkpoint_staff" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."tickets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."attendance_logs" ENABLE ROW LEVEL SECURITY;

-- 2. Create RLS Policies for Events
CREATE POLICY "Public events are viewable by everyone"
  ON "public"."events" FOR SELECT
  USING ("isActive" = true);

CREATE POLICY "Organizers can insert events"
  ON "public"."events" FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid()::text = "organizerId");

CREATE POLICY "Organizers can update own events"
  ON "public"."events" FOR UPDATE
  TO authenticated
  USING (auth.uid()::text = "organizerId")
  WITH CHECK (auth.uid()::text = "organizerId");

-- 3. Create RLS Policies for Users
CREATE POLICY "Users can view own profile"
  ON "public"."users" FOR SELECT
  TO authenticated
  USING (auth.uid()::text = id);

CREATE POLICY "Users can update own profile"
  ON "public"."users" FOR UPDATE
  TO authenticated
  USING (auth.uid()::text = id)
  WITH CHECK (auth.uid()::text = id);

-- 4. Create RLS Policies for Tickets
CREATE POLICY "Users can view own tickets"
  ON "public"."tickets" FOR SELECT
  TO authenticated
  USING (auth.uid()::text = "userId");

CREATE POLICY "Anyone or authenticated can create ticket registration"
  ON "public"."tickets" FOR INSERT
  WITH CHECK (true);

-- 5. Create RLS Policies for Checkpoints
CREATE POLICY "Active checkpoints are viewable by authenticated users"
  ON "public"."checkpoints" FOR SELECT
  TO authenticated
  USING ("isActive" = true);

-- 6. Create RLS Policies for Event Staff
CREATE POLICY "Staff can view their event assignments"
  ON "public"."event_staff" FOR SELECT
  TO authenticated
  USING (auth.uid()::text = "userId");

-- 6b. Create RLS Policies for Event Organizers
ALTER TABLE "public"."event_organizers" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Organizers can view their event assignments" ON "public"."event_organizers";
CREATE POLICY "Organizers can view their event assignments"
  ON "public"."event_organizers" FOR SELECT
  TO authenticated
  USING (
    (select auth.uid())::text = "userId"
    OR EXISTS (
      SELECT 1 FROM "public"."events" e
      WHERE e.id = "eventId" AND e."organizerId" = (select auth.uid())::text
    )
  );

DROP POLICY IF EXISTS "Primary organizers can add co-organizers" ON "public"."event_organizers";
CREATE POLICY "Primary organizers can add co-organizers"
  ON "public"."event_organizers" FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM "public"."events" e
      WHERE e.id = "eventId" AND e."organizerId" = (select auth.uid())::text
    )
  );

DROP POLICY IF EXISTS "Primary organizers can remove co-organizers" ON "public"."event_organizers";
CREATE POLICY "Primary organizers can remove co-organizers"
  ON "public"."event_organizers" FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM "public"."events" e
      WHERE e.id = "eventId" AND e."organizerId" = (select auth.uid())::text
    )
  );

-- 7. Create RLS Policies for Checkpoint Staff
CREATE POLICY "Staff can view their checkpoint assignments"
  ON "public"."checkpoint_staff" FOR SELECT
  TO authenticated
  USING (auth.uid()::text = "userId");

-- 8. Create RLS Policies for Attendance Logs
CREATE POLICY "Staff can view attendance logs"
  ON "public"."attendance_logs" FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Staff can insert attendance scan logs"
  ON "public"."attendance_logs" FOR INSERT
  TO authenticated
  WITH CHECK (true);

-- 9. Create RLS Policies for Saved Profiles
ALTER TABLE "public"."saved_profiles" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view own saved profiles" ON "public"."saved_profiles";
CREATE POLICY "Users can view own saved profiles"
  ON "public"."saved_profiles" FOR SELECT
  TO authenticated
  USING ((select auth.uid())::text = "userId");

DROP POLICY IF EXISTS "Users can create own saved profiles" ON "public"."saved_profiles";
CREATE POLICY "Users can create own saved profiles"
  ON "public"."saved_profiles" FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid())::text = "userId");

DROP POLICY IF EXISTS "Users can update own saved profiles" ON "public"."saved_profiles";
CREATE POLICY "Users can update own saved profiles"
  ON "public"."saved_profiles" FOR UPDATE
  TO authenticated
  USING ((select auth.uid())::text = "userId")
  WITH CHECK ((select auth.uid())::text = "userId");

DROP POLICY IF EXISTS "Users can delete own saved profiles" ON "public"."saved_profiles";
CREATE POLICY "Users can delete own saved profiles"
  ON "public"."saved_profiles" FOR DELETE
  TO authenticated
  USING ((select auth.uid())::text = "userId");

-- 10. Create RLS Policies for Certificate Templates
ALTER TABLE "public"."certificate_templates" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Event organizers can manage certificate templates" ON "public"."certificate_templates";
CREATE POLICY "Event organizers can manage certificate templates"
  ON "public"."certificate_templates" FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM "public"."events" e
      WHERE e.id = "eventId"
        AND (
          e."organizerId" = (select auth.uid())::text
          OR EXISTS (
            SELECT 1 FROM "public"."event_organizers" eo
            WHERE eo."eventId" = e.id AND eo."userId" = (select auth.uid())::text
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM "public"."events" e
      WHERE e.id = "eventId"
        AND (
          e."organizerId" = (select auth.uid())::text
          OR EXISTS (
            SELECT 1 FROM "public"."event_organizers" eo
            WHERE eo."eventId" = e.id AND eo."userId" = (select auth.uid())::text
          )
        )
    )
  );

-- 11. Create RLS Policies for Issued Certificates
ALTER TABLE "public"."issued_certificates" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users and event organizers can view issued certificates" ON "public"."issued_certificates";
CREATE POLICY "Users and event organizers can view issued certificates"
  ON "public"."issued_certificates" FOR SELECT
  TO authenticated
  USING (
    (select auth.uid())::text = "userId"
    OR EXISTS (
      SELECT 1 FROM "public"."events" e
      WHERE e.id = "eventId"
        AND (
          e."organizerId" = (select auth.uid())::text
          OR EXISTS (
            SELECT 1 FROM "public"."event_organizers" eo
            WHERE eo."eventId" = e.id AND eo."userId" = (select auth.uid())::text
          )
        )
    )
  );

