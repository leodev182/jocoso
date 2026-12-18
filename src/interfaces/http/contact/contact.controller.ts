import { Controller, Post, Body, HttpCode, HttpStatus } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { SendContactMessageUseCase } from '../../../application/contact/use-cases/send-contact-message.usecase';
import { SendContactMessageDto } from './dto/send-contact-message.dto';

@Controller('contact')
export class ContactController {
  constructor(private readonly sendContactMessage: SendContactMessageUseCase) {}

  @Post()
  @Throttle({ default: { ttl: 600_000, limit: 5 } })
  @HttpCode(HttpStatus.NO_CONTENT)
  async send(@Body() dto: SendContactMessageDto) {
    await this.sendContactMessage.execute(dto);
  }
}
