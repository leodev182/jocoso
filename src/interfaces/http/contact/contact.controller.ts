import { Controller, Post, Body, HttpCode, HttpStatus, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../../../infrastructure/security/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { SendContactMessageUseCase } from '../../../application/contact/use-cases/send-contact-message.usecase';
import { SendContactMessageDto } from './dto/send-contact-message.dto';

@Controller('contact')
export class ContactController {
  constructor(private readonly sendContactMessage: SendContactMessageUseCase) {}

  @Post()
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { ttl: 600_000, limit: 5 } })
  @HttpCode(HttpStatus.NO_CONTENT)
  async send(@Body() dto: SendContactMessageDto, @CurrentUser() user: { id: string }) {
    await this.sendContactMessage.execute({
      userId: user.id,
      phone: dto.phone,
      message: dto.message,
      website: dto.website,
      captchaToken: dto.captchaToken,
    });
  }
}
