import { hash, verify } from '@node-rs/argon2';

/** Argon2id (the library default) with the OWASP minimum parameters. */
const OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };

export const hashPassword = (password: string): Promise<string> => hash(password, OPTIONS);

export const verifyPassword = (passwordHash: string, password: string): Promise<boolean> =>
  verify(passwordHash, password);

export const PASSWORD_MIN = 12;

/** The same policy as the frontend (docs/08, section 3). Returns the first problem, or null. */
export function passwordIssue(password: string, email?: string): string | null {
  if (password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (!/[a-z]/i.test(password) || !/\d/.test(password)) return 'Include at least one letter and one number.';
  const lower = password.toLowerCase();
  const letters = lower.replace(/[^a-z0-9]/g, '');
  const common = ['password', 'password123', 'qwerty', '123456789', '1234567890', 'letmein', 'welcome', 'iloveyou', 'admin', 'actovara'];
  if (common.some((c) => letters.startsWith(c) && lower.length < c.length + 4)) return 'That password is too easy to guess.';
  if (email && lower.includes(email.toLowerCase().split('@')[0])) return 'Do not include your email name in the password.';
  return null;
}
