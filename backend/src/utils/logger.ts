import { env } from '../config/env';

function maskSensitive(meta?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!meta) return undefined;
  const redacted: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(meta)) {
    const lower = key.toLowerCase();
    if (
      lower.includes('otp') ||
      lower.includes('token') ||
      lower.includes('secret') ||
      lower.includes('password') ||
      lower.includes('authorization')
    ) {
      redacted[key] = '[REDACTED]';
    } else if (lower.includes('mobile') || lower.includes('phone')) {
      const str = String(value);
      redacted[key] = str.length > 4 ? `***${str.slice(-4)}` : '***';
    } else {
      redacted[key] = value;
    }
  }
  return redacted;
}

export const logger = {
  info(message: string, meta?: Record<string, unknown>) {
    if (env.isTest) return;
    console.log(
      JSON.stringify({
        level: 'INFO',
        timestamp: new Date().toISOString(),
        message,
        ...(meta ? { meta: maskSensitive(meta) } : {}),
      }),
    );
  },
  warn(message: string, meta?: Record<string, unknown>) {
    if (env.isTest) return;
    console.warn(
      JSON.stringify({
        level: 'WARN',
        timestamp: new Date().toISOString(),
        message,
        ...(meta ? { meta: maskSensitive(meta) } : {}),
      }),
    );
  },
  error(message: string, meta?: Record<string, unknown>) {
    console.error(
      JSON.stringify({
        level: 'ERROR',
        timestamp: new Date().toISOString(),
        message,
        ...(meta ? { meta: maskSensitive(meta) } : {}),
      }),
    );
  },
};
