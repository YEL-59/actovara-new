-- The platform console shows counts only, and a new global code must not collide with an
-- organisation's own code (docs/14, section 4). The platform cannot read the rows themselves.

CREATE POLICY "properties_owner_lookup" ON "properties" FOR SELECT TO actovara_owner USING (true);
CREATE POLICY "compliance_types_owner_lookup" ON "compliance_types" FOR SELECT TO actovara_owner USING (true);

CREATE FUNCTION "platform_org_counts"()
RETURNS TABLE (org_id uuid, active_users int, property_count int)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT o.id,
    (SELECT count(*)::int FROM users u WHERE u.org_id = o.id AND u.status <> 'deactivated'),
    (SELECT count(*)::int FROM properties p WHERE p.org_id = o.id AND p.status = 'active')
  FROM organisations o
  WHERE app_scope() = 'platform'
$$;

CREATE FUNCTION "org_type_code_exists"(p_code text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT app_scope() = 'platform'
    AND EXISTS (SELECT 1 FROM compliance_types WHERE org_id IS NOT NULL AND lower(code) = lower(p_code))
$$;

REVOKE ALL ON FUNCTION "platform_org_counts"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "org_type_code_exists"(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "platform_org_counts"() TO actovara_app;
GRANT EXECUTE ON FUNCTION "org_type_code_exists"(text) TO actovara_app;
