import { passwordIssue } from '../../common/password';

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

/**
 * Demo people and data are allowed only on a developer or test machine with a local database.
 * Anything unclear (no NODE_ENV, staging, production, a remote database) gets the catalogue only.
 */
export function demoAllowed(nodeEnv: string | undefined, databaseUrl: string, explicitOverride = false): boolean {
  // explicitOverride comes only from SEED_DEMO_DATA=true, set by an operator for a staging
  // server whose database is on the same machine. The local-database check still applies.
  if (nodeEnv !== 'development' && nodeEnv !== 'test' && !explicitOverride) return false;
  try {
    return LOCAL_HOSTS.includes(new URL(databaseUrl).hostname);
  } catch {
    return false;
  }
}

/**
 * There is no built-in password. Demo users can sign in only if SEED_DEMO_PASSWORD is set; a weak one
 * stops the seed. The value is never printed.
 */
export function demoPassword(value: string | undefined): string | null {
  if (!value) return null;
  const issue = passwordIssue(value);
  if (issue) throw new Error(`SEED_DEMO_PASSWORD is not acceptable: ${issue}`);
  return value;
}
