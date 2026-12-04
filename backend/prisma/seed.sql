-- Checkpoint Database Seed Script
-- Core accounts only. Events, tickets, scans and ~1,500 synthetic users come from seed-generate.js.

BEGIN;

-- 1. Insert Users (Strict Binary Global Role: ADMIN vs USER)
INSERT INTO "public"."users" (
  "id", "email", "passwordHash", "fullName", "role", "studentId", "affiliation", "isActive", "createdAt", "updatedAt"
) VALUES
  ('usr-attendee-alen', 'amc.umandal@gmail.com', '$2b$10$xhBiOs1.J/.L/pnJEax7h.KhthJkxv4MeEkt8Du4Au7gGPGG55.xy', 'Alen Mikel Umandal', 'USER'::"UserRole", '2023-01982-MN-0', 'College of Science and Computer Studies', true, NOW(), NOW()),
  ('usr-organizer-campus', 'organizer@alica.ph', '$2b$10$xhBiOs1.J/.L/pnJEax7h.KhthJkxv4MeEkt8Du4Au7gGPGG55.xy', 'Campus Organizer', 'USER'::"UserRole", NULL, 'University Student Council', true, NOW(), NOW()),
  ('usr-staff-station', 'staff@checkpoint.ph', '$2b$10$xhBiOs1.J/.L/pnJEax7h.KhthJkxv4MeEkt8Du4Au7gGPGG55.xy', 'Station Operator', 'USER'::"UserRole", NULL, 'Event Operations Team', true, NOW(), NOW()),
  ('usr-admin-system', 'admin@dlsud.edu.ph', '$2b$10$xhBiOs1.J/.L/pnJEax7h.KhthJkxv4MeEkt8Du4Au7gGPGG55.xy', 'System Administrator', 'ADMIN'::"UserRole", NULL, 'Information & Communications Technology', true, NOW(), NOW())
ON CONFLICT ("email") DO UPDATE SET
  "passwordHash" = EXCLUDED."passwordHash",
  "fullName" = EXCLUDED."fullName",
  "role" = EXCLUDED."role",
  "studentId" = EXCLUDED."studentId",
  "affiliation" = EXCLUDED."affiliation",
  "updatedAt" = NOW();

-- 2. Insert Saved Autofill Profiles
INSERT INTO "public"."saved_profiles" (
  "id", "userId", "profileName", "fullName", "studentId", "contactNumber", "affiliation", "isDefault", "createdAt", "updatedAt"
) VALUES
  ('prf-alen-student', 'usr-attendee-alen', 'Student Profile', 'Alen Mikel Umandal', '2023-01982-MN-0', '+63 917 123 4567', 'College of Science and Computer Studies', true, NOW(), NOW()),
  ('prf-alen-work', 'usr-attendee-alen', 'Professional Profile', 'Alen Mikel Umandal', NULL, '+63 917 987 6543', 'Project Alica Team', false, NOW(), NOW())
ON CONFLICT ("id") DO NOTHING;

COMMIT;
