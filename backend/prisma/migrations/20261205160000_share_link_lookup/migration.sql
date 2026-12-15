-- Landlord share links are opened without a session (docs/14, section 4).

CREATE POLICY "share_links_owner_lookup" ON "share_links" FOR SELECT TO actovara_owner USING (true);

CREATE FUNCTION "share_link_by_hash"(p_token_hash text)
RETURNS TABLE (link_id uuid, org_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT id, org_id FROM share_links WHERE token_hash = p_token_hash
$$;

REVOKE ALL ON FUNCTION "share_link_by_hash"(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "share_link_by_hash"(text) TO actovara_app;
