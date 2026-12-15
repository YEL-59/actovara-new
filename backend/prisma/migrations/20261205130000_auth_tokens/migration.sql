-- Invite and password-reset links are opened without a session (docs/14, section 4).

CREATE POLICY "invite_tokens_owner_lookup" ON "invite_tokens" FOR SELECT TO actovara_owner USING (true);
CREATE POLICY "password_reset_tokens_owner_lookup" ON "password_reset_tokens" FOR SELECT TO actovara_owner USING (true);

CREATE FUNCTION "invite_by_hash"(p_token_hash text)
RETURNS TABLE (token_id uuid, user_id uuid, org_id uuid, expires_at timestamptz, used_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT id, user_id, org_id, expires_at, used_at FROM invite_tokens WHERE token_hash = p_token_hash
$$;

CREATE FUNCTION "reset_by_hash"(p_token_hash text)
RETURNS TABLE (token_id uuid, user_id uuid, org_id uuid, expires_at timestamptz, used_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT id, user_id, org_id, expires_at, used_at FROM password_reset_tokens WHERE token_hash = p_token_hash
$$;

REVOKE ALL ON FUNCTION "invite_by_hash"(text), "reset_by_hash"(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "invite_by_hash"(text), "reset_by_hash"(text) TO actovara_app;
