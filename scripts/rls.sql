-- Idempotent PostgreSQL Row-Level Security (RLS) policies for domain and sensitive tables.
-- Enforced for the non-superuser runtime role `lycanor_app` (NOBYPASSRLS).

ALTER TABLE daily_learning_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS daily_logs_owner_or_admin ON daily_learning_logs;
CREATE POLICY daily_logs_owner_or_admin ON daily_learning_logs
  USING (
    user_id = NULLIF(current_setting('app.user_id', true), '')
    OR current_setting('app.user_role', true) = 'admin'
  )
  WITH CHECK (
    user_id = NULLIF(current_setting('app.user_id', true), '')
  );

ALTER TABLE user_roadmap_progress ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS roadmap_progress_owner_or_admin ON user_roadmap_progress;
CREATE POLICY roadmap_progress_owner_or_admin ON user_roadmap_progress
  USING (
    user_id = NULLIF(current_setting('app.user_id', true), '')
    OR current_setting('app.user_role', true) IN ('admin', 'mentor')
  )
  WITH CHECK (
    user_id = NULLIF(current_setting('app.user_id', true), '')
  );

ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS notifications_owner ON notifications;
CREATE POLICY notifications_owner ON notifications
  USING (
    user_id = NULLIF(current_setting('app.user_id', true), '')
    OR current_setting('app.user_role', true) = 'admin'
  )
  WITH CHECK (
    user_id = NULLIF(current_setting('app.user_id', true), '')
    OR current_setting('app.user_role', true) IN ('admin', 'mentor')
    OR current_setting('app.context', true) = 'system_notify'
  );

ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS messages_participant_or_admin ON messages;
CREATE POLICY messages_participant_or_admin ON messages
  USING (
    sender_id = NULLIF(current_setting('app.user_id', true), '')
    OR recipient_id = NULLIF(current_setting('app.user_id', true), '')
    OR current_setting('app.user_role', true) = 'admin'
  )
  WITH CHECK (
    sender_id = NULLIF(current_setting('app.user_id', true), '')
  );

ALTER TABLE lyca_messages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS lyca_messages_owner ON lyca_messages;
CREATE POLICY lyca_messages_owner ON lyca_messages
  USING (user_id = NULLIF(current_setting('app.user_id', true), ''))
  WITH CHECK (user_id = NULLIF(current_setting('app.user_id', true), ''));

ALTER TABLE lyca_daily_usage ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS lyca_usage_owner ON lyca_daily_usage;
CREATE POLICY lyca_usage_owner ON lyca_daily_usage
  USING (user_id = NULLIF(current_setting('app.user_id', true), ''))
  WITH CHECK (user_id = NULLIF(current_setting('app.user_id', true), ''));

ALTER TABLE client_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS client_requests_admin_read_intake_insert ON client_requests;
CREATE POLICY client_requests_admin_read_intake_insert ON client_requests
  FOR SELECT USING (current_setting('app.user_role', true) = 'admin');
DROP POLICY IF EXISTS client_requests_insert_intake ON client_requests;
CREATE POLICY client_requests_insert_intake ON client_requests
  FOR INSERT WITH CHECK (
    current_setting('app.context', true) = 'public_intake'
    OR current_setting('app.user_role', true) = 'admin'
  );
DROP POLICY IF EXISTS client_requests_admin_update ON client_requests;
CREATE POLICY client_requests_admin_update ON client_requests
  FOR UPDATE USING (current_setting('app.user_role', true) = 'admin')
  WITH CHECK (current_setting('app.user_role', true) = 'admin');

ALTER TABLE lycanor_projects ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS projects_member_showcase_or_admin ON lycanor_projects;
CREATE POLICY projects_member_showcase_or_admin ON lycanor_projects
  FOR SELECT USING (
    current_setting('app.user_role', true) = 'admin'
    OR (status = 'completed' AND is_showcase_public = true AND client_permission_written = true)
    OR EXISTS (
      SELECT 1 FROM project_members pm
      WHERE pm.project_id = lycanor_projects.id
        AND pm.user_id = NULLIF(current_setting('app.user_id', true), '')
    )
  );
DROP POLICY IF EXISTS projects_admin_write ON lycanor_projects;
CREATE POLICY projects_admin_write ON lycanor_projects
  FOR ALL USING (current_setting('app.user_role', true) = 'admin')
  WITH CHECK (current_setting('app.user_role', true) = 'admin');

CREATE OR REPLACE FUNCTION lycanor_is_project_member(p_project_id text, p_user_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT CASE
    WHEN p_user_id IS NULL OR p_user_id = '' THEN false
    ELSE EXISTS (
      SELECT 1 FROM project_members pm
      WHERE pm.project_id = p_project_id
        AND pm.user_id = p_user_id
    )
  END;
$$;

ALTER TABLE project_members ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS project_members_read_scoped ON project_members;
CREATE POLICY project_members_read_scoped ON project_members
  FOR SELECT USING (
    current_setting('app.user_role', true) = 'admin'
    OR user_id = NULLIF(current_setting('app.user_id', true), '')
    OR lycanor_is_project_member(project_id, NULLIF(current_setting('app.user_id', true), ''))
  );
DROP POLICY IF EXISTS project_members_admin_write ON project_members;
CREATE POLICY project_members_admin_write ON project_members
  FOR ALL USING (current_setting('app.user_role', true) = 'admin')
  WITH CHECK (current_setting('app.user_role', true) = 'admin');

ALTER TABLE client_digests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS client_digests_admin_only ON client_digests;
CREATE POLICY client_digests_admin_only ON client_digests
  USING (current_setting('app.user_role', true) = 'admin')
  WITH CHECK (current_setting('app.user_role', true) = 'admin');

ALTER TABLE admin_audit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS admin_audit_logs_policy ON admin_audit_logs;
CREATE POLICY admin_audit_logs_policy ON admin_audit_logs
  FOR SELECT USING (current_setting('app.user_role', true) = 'admin');
DROP POLICY IF EXISTS admin_audit_logs_insert ON admin_audit_logs;
CREATE POLICY admin_audit_logs_insert ON admin_audit_logs
  FOR INSERT WITH CHECK (
    current_setting('app.user_role', true) = 'admin'
    OR current_setting('app.context', true) = 'system_audit'
  );
