import { Module } from '@nestjs/common';
import { SendContactMessageUseCase } from '../../application/contact/use-cases/send-contact-message.usecase';
import { ContactController } from '../../interfaces/http/contact/contact.controller';
import { USER_REPOSITORY } from '../../domain/auth/repositories/user.repository';
import { UserPrismaRepository } from '../../infrastructure/auth/user.prisma-repo';
import { TurnstileService } from '../../infrastructure/security/turnstile/turnstile.service';

@Module({
  controllers: [ContactController],
  providers: [
    SendContactMessageUseCase,
    TurnstileService,
    { provide: USER_REPOSITORY, useClass: UserPrismaRepository },
  ],
})
export class ContactModule {}
