import { Injectable, Inject, NotFoundException, ForbiddenException, BadRequestException, UnprocessableEntityException } from '@nestjs/common';
import { Order, OrderOrigin, DeliveryMethod } from '../../../domain/orders/entities/order.entity';
import { IOrderRepository, ORDER_REPOSITORY } from '../../../domain/orders/repositories/order.repository';
import { OrderDomainService } from '../../../domain/orders/services/order.domain.service';
import { IProductVariantRepository, PRODUCT_VARIANT_REPOSITORY } from '../../../domain/products/repositories/product-variant.repository';
import { IAddressRepository, ADDRESS_REPOSITORY } from '../../../domain/auth/repositories/address.repository';

export interface CreateOrderItem { variantId: string; quantity: number; }
export interface CreateOrderCommand { userId: string; items: CreateOrderItem[]; addressId?: string; deliveryMethod?: DeliveryMethod; }

@Injectable()
export class CreateOrderUseCase {
  constructor(
    @Inject(ORDER_REPOSITORY) private readonly orderRepo: IOrderRepository,
    @Inject(PRODUCT_VARIANT_REPOSITORY) private readonly variantRepo: IProductVariantRepository,
    @Inject(ADDRESS_REPOSITORY) private readonly addressRepo: IAddressRepository,
    private readonly orderDomain: OrderDomainService,
  ) {}

  async execute(cmd: CreateOrderCommand): Promise<Order> {
    const deliveryMethod = cmd.deliveryMethod ?? DeliveryMethod.SHIPPING;
    const addressId = deliveryMethod === DeliveryMethod.PICKUP ? null : cmd.addressId ?? null;
    if (deliveryMethod === DeliveryMethod.SHIPPING && !addressId) {
      throw new BadRequestException('El envío a domicilio requiere una dirección');
    }

    // Si viene dirección, verificar que exista y sea del usuario (no atar la de otro)
    if (addressId) {
      const address = await this.addressRepo.findById(addressId);
      if (!address) throw new NotFoundException(`Address ${addressId} not found`);
      if (address.toPersistence().userId !== cmd.userId) {
        throw new ForbiddenException('La dirección no pertenece al usuario');
      }
    }

    // Total pedido por variante: la misma puede venir en varios ítems
    const requested = new Map<string, number>();
    for (const item of cmd.items) {
      requested.set(item.variantId, (requested.get(item.variantId) ?? 0) + item.quantity);
    }

    const resolvedItems = await Promise.all(
      cmd.items.map(async (item) => {
        const variant = await this.variantRepo.findById(item.variantId);
        if (!variant) throw new NotFoundException(`Variant ${item.variantId} not found`);
        // Solo valida: el stock se descuenta al aprobarse el pago
        if (requested.get(item.variantId)! > variant.getStock()) {
          throw new UnprocessableEntityException(
            `No hay stock suficiente del producto ${variant.getSku()}. Unidades disponibles: ${variant.getStock()}.`,
          );
        }
        return { variantId: item.variantId, quantity: item.quantity, price: variant.getPrice() };
      }),
    );

    this.orderDomain.validateItems(resolvedItems);

    const order = Order.create(cmd.userId, resolvedItems, addressId, OrderOrigin.WEB, deliveryMethod);
    await this.orderRepo.save(order);
    return order;
  }
}
