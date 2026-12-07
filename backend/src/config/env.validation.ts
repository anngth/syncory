/**
 * Runs once when ConfigModule loads. Refuses to start with JWT secrets that are
 * missing, short, shared between access and refresh tokens, or copied from the
 * public examples (.env.example, docker-compose.yml): anyone could forge tokens with those.
 */
const PLACEHOLDER = /change-in-production|your-super-secret|min-32-chars|changeme|^secret$/i;
const MIN_LENGTH = 32;

export function validateEnv(config: Record<string, unknown>): Record<string, unknown> {
  const problems: string[] = [];

  for (const name of ['JWT_SECRET', 'JWT_REFRESH_SECRET']) {
    const value = config[name];
    if (typeof value !== 'string' || value.length === 0) {
      problems.push(`${name} is not set`);
    } else if (value.length < MIN_LENGTH) {
      problems.push(`${name} must be at least ${MIN_LENGTH} characters`);
    } else if (PLACEHOLDER.test(value)) {
      problems.push(`${name} is the example placeholder; generate a real secret`);
    }
  }

  if (config.JWT_SECRET && config.JWT_SECRET === config.JWT_REFRESH_SECRET) {
    problems.push('JWT_SECRET and JWT_REFRESH_SECRET must differ');
  }

  if (problems.length) {
    throw new Error(
      `Invalid configuration:\n  - ${problems.join('\n  - ')}\n` +
        `Generate one with: node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`,
    );
  }
  return config;
}
