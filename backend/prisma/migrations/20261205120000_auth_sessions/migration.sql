-- Login and session lookups happen before the organisation is known (docs/14, section 4).

ALTER TABLE "sessions" ADD COLUMN "remember" boolean NOT NULL DEFAULT false;

-- FORCE ROW LEVEL SECURITY also applies to the table owner, which runs the functions below. It may read
-- these three tables. The application never connects as the owner.
CREATE POLICY "organisations_owner_lookup" ON "organisations" FOR SELECT TO actovara_owner USING (true);
CREATE POLICY "users_owner_lookup" ON "users" FOR SELECT TO actovara_owner USING (true);
CREATE POLICY "sessions_owner_lookup" ON "sessions" FOR SELECT TO actovara_owner USING (true);

CREATE FUNCTION "auth_user_by_email"(p_email text)
RETURNS TABLE (user_id uuid, org_id uuid, user_status text, password_hash text, org_status text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT u.id, u.org_id, u.status::text, u.password_hash, o.status::text
  FROM users u LEFT JOIN organisations o ON o.id = u.org_id
  WHERE lower(u.email) = lower(p_email)
$$;

CREATE FUNCTION "session_by_hash"(p_token_hash text)
RETURNS TABLE (session_id uuid, user_id uuid, org_id uuid, role text, user_status text, org_status text,
               csrf_secret text, remember boolean, last_seen_at timestamptz, expires_at timestamptz, revoked_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT s.id, u.id, u.org_id, u.role::text, u.status::text, o.status::text,
         s.csrf_secret, s.remember, s.last_seen_at, s.expires_at, s.revoked_at
  FROM sessions s JOIN users u ON u.id = s.user_id LEFT JOIN organisations o ON o.id = u.org_id
  WHERE s.token_hash = p_token_hash
$$;

REVOKE ALL ON FUNCTION "auth_user_by_email"(text), "session_by_hash"(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "auth_user_by_email"(text), "session_by_hash"(text) TO actovara_app;
