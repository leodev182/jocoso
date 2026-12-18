import { Module } from '@nestjs/common';
import { SendContactMessageUseCase } from '../../application/contact/use-cases/send-contact-message.usecase';
import { ContactController } from '../../interfaces/http/contact/contact.controller';

@Module({
  controllers: [ContactController],
  providers: [SendContactMessageUseCase],
})
export class ContactModule {}
