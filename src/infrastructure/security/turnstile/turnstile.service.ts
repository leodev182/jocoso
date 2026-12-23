import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

@Injectable()
export class TurnstileService {
  private readonly logger = new Logger(TurnstileService.name);
  private readonly secret: string | undefined;

  constructor(config: ConfigService) {
    this.secret = config.get<string>('TURNSTILE_SECRET_KEY');
    if (!this.secret) this.logger.warn('TURNSTILE_SECRET_KEY no configurado: el captcha de contacto no se verifica');
  }

  async verify(token: string | undefined): Promise<boolean> {
    // Sin secreto configurado no se bloquea (permite desplegar antes de crear el widget)
    if (!this.secret) return true;
    if (!token) return false;
    try {
      const body = new URLSearchParams({ secret: this.secret, response: token });
      const res = await fetch(VERIFY_URL, { method: 'POST', body });
      const data = (await res.json()) as { success: boolean; 'error-codes'?: string[] };
      if (!data.success) this.logger.warn(`Turnstile rechazado: ${(data['error-codes'] ?? []).join(',')}`);
      return data.success;
    } catch (err) {
      this.logger.error(`Turnstile no disponible: ${err instanceof Error ? err.message : String(err)}`);
      return false;
    }
  }
}
