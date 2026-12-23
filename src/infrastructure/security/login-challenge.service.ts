import { Injectable } from '@nestjs/common';
import { createHash, randomInt, randomUUID, timingSafeEqual } from 'crypto';

export const LOGIN_CODE_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const MAX_RESENDS = 3;
const RESEND_GAP_MS = 30 * 1000;

interface Challenge {
  userId: string;
  codeHash: string;
  expiresAt: number;
  attempts: number;
  resends: number;
  lastSentAt: number;
}

export type VerifyResult = { ok: true; userId: string } | { ok: false; reason: 'expired' | 'invalid' | 'locked' };
export type ResendResult = { ok: true; code: string; userId: string } | { ok: false; reason: 'expired' | 'too_soon' | 'limit' };

// Códigos de segundo paso del login, en memoria: el backend corre en una sola instancia
// y un código vive 10 minutos, así que no justifica tabla ni Redis. Un reinicio solo obliga a pedir otro.
@Injectable()
export class LoginChallengeService {
  private readonly challenges = new Map<string, Challenge>();

  create(userId: string): { challengeId: string; code: string } {
    this.purgeExpired();
    const challengeId = randomUUID();
    const code = this.newCode();
    const now = Date.now();
    this.challenges.set(challengeId, {
      userId, codeHash: this.hash(code), expiresAt: now + LOGIN_CODE_TTL_MS,
      attempts: 0, resends: 0, lastSentAt: now,
    });
    return { challengeId, code };
  }

  verify(challengeId: string, code: string): VerifyResult {
    const c = this.challenges.get(challengeId);
    if (!c || c.expiresAt < Date.now()) {
      this.challenges.delete(challengeId);
      return { ok: false, reason: 'expired' };
    }
    c.attempts += 1;
    const a = Buffer.from(this.hash(code.trim()));
    const b = Buffer.from(c.codeHash);
    if (a.length === b.length && timingSafeEqual(a, b)) {
      this.challenges.delete(challengeId);
      return { ok: true, userId: c.userId };
    }
    if (c.attempts >= MAX_ATTEMPTS) {
      this.challenges.delete(challengeId);
      return { ok: false, reason: 'locked' };
    }
    return { ok: false, reason: 'invalid' };
  }

  resend(challengeId: string): ResendResult {
    const c = this.challenges.get(challengeId);
    const now = Date.now();
    if (!c || c.expiresAt < now) {
      this.challenges.delete(challengeId);
      return { ok: false, reason: 'expired' };
    }
    if (c.resends >= MAX_RESENDS) return { ok: false, reason: 'limit' };
    if (now - c.lastSentAt < RESEND_GAP_MS) return { ok: false, reason: 'too_soon' };
    const code = this.newCode();
    c.codeHash = this.hash(code);
    c.resends += 1;
    c.attempts = 0;
    c.lastSentAt = now;
    c.expiresAt = now + LOGIN_CODE_TTL_MS;
    return { ok: true, code, userId: c.userId };
  }

  private newCode(): string {
    return randomInt(0, 1_000_000).toString().padStart(6, '0');
  }

  private hash(code: string): string {
    return createHash('sha256').update(code).digest('hex');
  }

  private purgeExpired(): void {
    const now = Date.now();
    for (const [id, c] of this.challenges) if (c.expiresAt < now) this.challenges.delete(id);
  }
}
