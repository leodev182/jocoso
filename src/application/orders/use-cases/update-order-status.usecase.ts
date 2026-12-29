import { Injectable, Inject, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { IOrderRepository, ORDER_REPOSITORY } from '../../../domain/orders/repositories/order.repository';
import { OrderStatus } from '../../../domain/orders/entities/order.entity';
import { RestoreOrderStockUseCase } from '../../stock/use-cases/restore-order-stock.usecase';

@Injectable()
export class UpdateOrderStatusUseCase {
  constructor(
    @Inject(ORDER_REPOSITORY) private readonly orderRepo: IOrderRepository,
    private readonly restoreStock: RestoreOrderStockUseCase,
  ) {}

  async execute(id: string, status: OrderStatus) {
    const order = await this.orderRepo.findById(id);
    if (!order) throw new NotFoundException(`Order ${id} not found`);

    // Bloqueos aquí y no en la entidad: el webhook de pagos usa order.confirm()
    if (order.getStatus() === OrderStatus.CANCELLED) {
      if (status === OrderStatus.CANCELLED) return order.toPersistence();
      throw new UnprocessableEntityException(
        'La orden está cancelada y no se puede reactivar. Registra una venta nueva.',
      );
    }
    if (
      status === OrderStatus.CANCELLED &&
      [OrderStatus.SHIPPED, OrderStatus.COMPLETED].includes(order.getStatus())
    ) {
      throw new UnprocessableEntityException('No se puede cancelar una orden enviada o completada.');
    }

    switch (status) {
      case OrderStatus.CONFIRMED:  order.confirm(); break;
      case OrderStatus.PROCESSING: order.process(); break;
      case OrderStatus.SHIPPED:    order.ship(); break;
      case OrderStatus.COMPLETED:  order.complete(); break;
      case OrderStatus.CANCELLED:
        // Primero el stock: si falla, la orden no queda cancelada y se puede reintentar
        await this.restoreStock.execute(order.getId());
        order.cancel();
        break;
      default:
        throw new UnprocessableEntityException(`No se puede cambiar al estado ${status}`);
    }

    await this.orderRepo.update(order);
    return order.toPersistence();
  }
}
