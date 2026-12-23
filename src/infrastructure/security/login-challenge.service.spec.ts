import { LoginChallengeService, LOGIN_CODE_TTL_MS } from './login-challenge.service';

describe('LoginChallengeService', () => {
  let svc: LoginChallengeService;
  beforeEach(() => { svc = new LoginChallengeService(); jest.useRealTimers(); });

  it('genera un código de 6 dígitos y lo acepta una sola vez', () => {
    const { challengeId, code } = svc.create('u-1');
    expect(code).toMatch(/^\d{6}$/);
    expect(svc.verify(challengeId, code)).toEqual({ ok: true, userId: 'u-1' });
    expect(svc.verify(challengeId, code)).toEqual({ ok: false, reason: 'expired' });
  });

  it('bloquea tras 5 intentos fallidos', () => {
    const { challengeId, code } = svc.create('u-1');
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 4; i++) expect(svc.verify(challengeId, wrong)).toEqual({ ok: false, reason: 'invalid' });
    expect(svc.verify(challengeId, wrong)).toEqual({ ok: false, reason: 'locked' });
    expect(svc.verify(challengeId, code)).toEqual({ ok: false, reason: 'expired' });
  });

  it('expira a los 10 minutos', () => {
    jest.useFakeTimers({ now: Date.now() });
    const { challengeId, code } = svc.create('u-1');
    jest.advanceTimersByTime(LOGIN_CODE_TTL_MS + 1);
    expect(svc.verify(challengeId, code)).toEqual({ ok: false, reason: 'expired' });
    jest.useRealTimers();
  });

  it('reenvío: espera 30 s, invalida el código anterior y tiene tope de 3', () => {
    jest.useFakeTimers({ now: Date.now() });
    const { challengeId, code: first } = svc.create('u-1');
    expect(svc.resend(challengeId)).toEqual({ ok: false, reason: 'too_soon' });
    jest.advanceTimersByTime(31_000);
    const r = svc.resend(challengeId);
    expect(r.ok).toBe(true);
    if (r.ok && r.code !== first) expect(svc.verify(challengeId, first)).toEqual({ ok: false, reason: 'invalid' });
    for (let i = 0; i < 2; i++) { jest.advanceTimersByTime(31_000); expect(svc.resend(challengeId).ok).toBe(true); }
    jest.advanceTimersByTime(31_000);
    expect(svc.resend(challengeId)).toEqual({ ok: false, reason: 'limit' });
    jest.useRealTimers();
  });
});
