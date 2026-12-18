import {
  Controller, Post, Body, Param, Query, Headers, UseGuards,
  HttpCode, HttpStatus, ParseUUIDPipe, UnauthorizedException, Logger,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { InitiatePaymentUseCase } from '../../../application/payments/use-cases/initiate-payment.usecase';
import { HandleWebhookUseCase } from '../../../application/payments/use-cases/handle-webhook.usecase';
import { CancelPaymentUseCase } from '../../../application/payments/use-cases/cancel-payment.usecase';
import { MpClient } from '../../../integrations/mercadopago/mp.client';
import { MpWebhookValidator } from '../../../integrations/mercadopago/mp-webhook.validator';
import { JwtAuthGuard } from '../../../infrastructure/security/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@Controller('payments')
export class PaymentsController {
  private readonly logger = new Logger(PaymentsController.name);

  constructor(
    private readonly initiate: InitiatePaymentUseCase,
    private readonly handleWebhook: HandleWebhookUseCase,
    private readonly cancel: CancelPaymentUseCase,
    private readonly mpClient: MpClient,
    private readonly mpValidator: MpWebhookValidator,
  ) {}

  @Post('orders/:orderId')
  @UseGuards(JwtAuthGuard)
  initiatePayment(@Param('orderId', ParseUUIDPipe) orderId: string) {
    return this.initiate.execute(orderId);
  }

  @Post('webhook')
  @SkipThrottle() // MercadoPago llama este endpoint — no limitar IPs externas de su infraestructura
  @HttpCode(HttpStatus.OK)
  async webhook(
    @Body() body: { type?: string; data?: { id: string } },
    @Query() query: Record<string, string>,
    @Headers('x-signature') xSignature: string,
    @Headers('x-request-id') xRequestId: string,
  ) {
    // MP firma con el data.id que viene en el QUERY STRING (no en el body).
    // Las notificaciones legacy (?id=...&topic=...) ni siquiera traen body.data.id.
    const dataId = query['data.id'] ?? query['id'] ?? body?.data?.id ?? '';

    // Validate HMAC signature from MercadoPago
    if (xSignature) {
      const valid = this.mpValidator.validate(xSignature, xRequestId ?? '', dataId);
      if (!valid) {
        this.logger.warn('Invalid MP webhook signature');
        throw new UnauthorizedException('Invalid webhook signature');
      }
    }

    // Only process payment notifications
    if (body.type !== 'payment' || !body.data?.id) {
      return { received: true };
    }

    const mpPaymentId = body.data.id;
    this.logger.log(`MP webhook: payment ${mpPaymentId}`);

    // Procesamiento tolerante a fallos: nunca devolver 500 a MP (evita tormenta de
    // reintentos por notificaciones no procesables, ej. pagos inexistentes del simulador).
    try {
      const mpPayment = await this.mpClient.getPayment(mpPaymentId);
      const orderId = mpPayment.external_reference;

      if (!orderId) {
        this.logger.warn(`MP payment ${mpPaymentId} has no external_reference`);
        return { received: true };
      }

      const status = mpPayment.status === 'approved' ? 'approved'
        : mpPayment.status === 'rejected' ? 'rejected'
        : null;

      if (!status) {
        this.logger.log(`MP payment ${mpPaymentId} status=${mpPayment.status} — no action`);
        return { received: true };
      }

      await this.handleWebhook.execute({
        paymentId: orderId,         // we use orderId to find our payment
        gatewayId: String(mpPaymentId),
        status,
        // Solo lo necesario para auditar el pago: el objeto de MP trae email, RUT y datos
        // de tarjeta del pagador, que no deben persistirse (minimización, Ley 21.719).
        raw: {
          id: mpPayment.id,
          status: mpPayment.status,
          status_detail: (mpPayment as any).status_detail,
          payment_method_id: (mpPayment as any).payment_method_id,
          payment_type_id: (mpPayment as any).payment_type_id,
          transaction_amount: (mpPayment as any).transaction_amount,
          date_approved: (mpPayment as any).date_approved,
          external_reference: mpPayment.external_reference,
        },
      });
    } catch (err) {
      this.logger.error(
        `Error procesando webhook de pago ${mpPaymentId}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    return { received: true };
  }

  @Post(':id/cancel')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  cancelPayment(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: { id: string },
  ) {
    return this.cancel.execute(id, user.id);
  }
}
