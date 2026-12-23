import { TurnstileService } from './turnstile.service';

const config = (secret?: string) => ({ get: () => secret });

describe('TurnstileService', () => {
  const realFetch = global.fetch;
  afterEach(() => { global.fetch = realFetch; });

  it('sin secreto configurado no bloquea', async () => {
    await expect(new TurnstileService(config() as never).verify(undefined)).resolves.toBe(true);
  });

  it('con secreto exige token', async () => {
    await expect(new TurnstileService(config('s') as never).verify(undefined)).resolves.toBe(false);
  });

  it('acepta cuando Cloudflare confirma', async () => {
    global.fetch = jest.fn().mockResolvedValue({ json: async () => ({ success: true }) }) as never;
    await expect(new TurnstileService(config('s') as never).verify('tok')).resolves.toBe(true);
  });

  it('rechaza cuando Cloudflare no confirma o falla la red', async () => {
    global.fetch = jest.fn().mockResolvedValue({ json: async () => ({ success: false, 'error-codes': ['invalid-input-response'] }) }) as never;
    await expect(new TurnstileService(config('s') as never).verify('tok')).resolves.toBe(false);
    global.fetch = jest.fn().mockRejectedValue(new Error('down')) as never;
    await expect(new TurnstileService(config('s') as never).verify('tok')).resolves.toBe(false);
  });
});
