-- Lockout after repeated failed sign-ins (task 3.4). Counted for any email, known or not.
-- The application has no access to the table; only these two functions reach it.

CREATE POLICY "login_throttles_owner" ON "login_throttles" FOR ALL TO actovara_owner USING (true) WITH CHECK (true);

-- Counts an attempt before the password is checked, so parallel guesses cannot slip past the limit.
-- The tenth attempt locks for 15 minutes; a successful sign-in clears the count.
CREATE FUNCTION "auth_throttle_attempt"(p_email_hash text)
RETURNS TABLE (attempts integer, locked_until timestamptz, already_locked boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  entry login_throttles%ROWTYPE;
BEGIN
  INSERT INTO login_throttles (email_hash, failed_count, updated_at) VALUES (p_email_hash, 0, now())
  ON CONFLICT (email_hash) DO NOTHING;
  SELECT * INTO entry FROM login_throttles t WHERE t.email_hash = p_email_hash FOR UPDATE;

  IF entry.locked_until > now() THEN
    RETURN QUERY SELECT entry.failed_count, entry.locked_until, true;
    RETURN;
  END IF;
  IF entry.locked_until IS NOT NULL THEN
    entry.failed_count := 0;
    entry.locked_until := NULL;
  END IF;
  entry.failed_count := entry.failed_count + 1;
  IF entry.failed_count >= 10 THEN
    entry.locked_until := now() + interval '15 minutes';
  END IF;
  UPDATE login_throttles t
     SET failed_count = entry.failed_count, locked_until = entry.locked_until, updated_at = now()
   WHERE t.email_hash = p_email_hash;
  RETURN QUERY SELECT entry.failed_count, entry.locked_until, false;
END $$;

CREATE FUNCTION "auth_throttle_clear"(p_email_hash text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  DELETE FROM login_throttles WHERE email_hash = p_email_hash
$$;

REVOKE ALL ON FUNCTION "auth_throttle_attempt"(text), "auth_throttle_clear"(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "auth_throttle_attempt"(text), "auth_throttle_clear"(text) TO actovara_app;
