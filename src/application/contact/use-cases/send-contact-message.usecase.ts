import { Injectable, Inject, Logger, ServiceUnavailableException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { IEmailService, EMAIL_SERVICE } from '../../email/ports/email.port';
import { IUserRepository, USER_REPOSITORY } from '../../../domain/auth/repositories/user.repository';
import { TurnstileService } from '../../../infrastructure/security/turnstile/turnstile.service';

export interface SendContactMessageCommand {
  userId: string;
  phone?: string;
  message: string;
  website?: string;
  captchaToken?: string;
}

@Injectable()
export class SendContactMessageUseCase {
  private readonly logger = new Logger(SendContactMessageUseCase.name);

  constructor(
    @Inject(EMAIL_SERVICE) private readonly email: IEmailService,
    @Inject(USER_REPOSITORY) private readonly users: IUserRepository,
    private readonly turnstile: TurnstileService,
  ) {}

  async execute(cmd: SendContactMessageCommand): Promise<void> {
    // Honeypot: campo oculto que solo llenan los bots. Se responde OK sin enviar nada.
    if (cmd.website) {
      this.logger.warn(`Contact honeypot triggered by user ${cmd.userId}, message discarded`);
      return;
    }

    if (!(await this.turnstile.verify(cmd.captchaToken))) {
      throw new BadRequestException('No pudimos verificar que no eres un robot. Recarga la página e inténtalo de nuevo.');
    }

    const user = await this.users.findById(cmd.userId);
    if (!user || user.isDeleted() || !user.getIsActive()) {
      throw new ForbiddenException('Tu cuenta no puede enviar mensajes. Escríbenos por WhatsApp.');
    }

    try {
      await this.email.sendContactMessage({
        name: user.getName() ?? user.getEmail(),
        email: user.getEmail(),
        phone: cmd.phone?.trim() || user.getPhone() || null,
        message: cmd.message.trim(),
      });
    } catch {
      throw new ServiceUnavailableException('No pudimos enviar tu mensaje. Inténtalo de nuevo o escríbenos por WhatsApp.');
    }
  }
}
