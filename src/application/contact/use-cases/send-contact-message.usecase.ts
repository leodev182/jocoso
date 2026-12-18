import { Injectable, Inject, Logger, ServiceUnavailableException } from '@nestjs/common';
import { IEmailService, EMAIL_SERVICE } from '../../email/ports/email.port';

export interface SendContactMessageCommand {
  name: string;
  email: string;
  phone?: string;
  message: string;
  website?: string;
}

@Injectable()
export class SendContactMessageUseCase {
  private readonly logger = new Logger(SendContactMessageUseCase.name);

  constructor(@Inject(EMAIL_SERVICE) private readonly email: IEmailService) {}

  async execute(cmd: SendContactMessageCommand): Promise<void> {
    // Honeypot: campo oculto que solo llenan los bots. Se responde OK sin enviar nada.
    if (cmd.website) {
      this.logger.warn('Contact honeypot triggered, message discarded');
      return;
    }

    try {
      await this.email.sendContactMessage({
        name: cmd.name.trim(),
        email: cmd.email.trim(),
        phone: cmd.phone?.trim() || null,
        message: cmd.message.trim(),
      });
    } catch {
      throw new ServiceUnavailableException('No pudimos enviar tu mensaje. Inténtalo de nuevo o escríbenos por WhatsApp.');
    }
  }
}
