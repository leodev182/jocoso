import { BadRequestException, UnprocessableEntityException } from '@nestjs/common';
import { CreateOrderUseCase } from './create-order.usecase';
import { DeliveryMethod } from '../../../domain/orders/entities/order.entity';
import { OrderDomainService } from '../../../domain/orders/services/order.domain.service';

function makeUseCase(stock = 10) {
  const orderRepo = { save: jest.fn() };
  const variantRepo = { findById: jest.fn().mockResolvedValue({ getPrice: () => 100, getStock: () => stock, getSku: () => 'SKU-1' }) };
  const addressRepo = { findById: jest.fn().mockResolvedValue({ toPersistence: () => ({ userId: 'u-1' }) }) };
  const useCase = new CreateOrderUseCase(orderRepo as any, variantRepo as any, addressRepo as any, new OrderDomainService());
  return { useCase, orderRepo, addressRepo };
}

const items = [{ variantId: 'v-1', quantity: 1 }];

describe('CreateOrderUseCase', () => {
  it('envío a domicilio por defecto con dirección', async () => {
    const { useCase } = makeUseCase();
    const order = await useCase.execute({ userId: 'u-1', items, addressId: 'a-1' });
    expect(order.getDeliveryMethod()).toBe(DeliveryMethod.SHIPPING);
    expect(order.getAddressId()).toBe('a-1');
  });

  it('envío a domicilio sin dirección falla', async () => {
    const { useCase, orderRepo } = makeUseCase();
    await expect(useCase.execute({ userId: 'u-1', items, deliveryMethod: DeliveryMethod.SHIPPING }))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(orderRepo.save).not.toHaveBeenCalled();
  });

  it('retiro en tienda no requiere dirección y descarta la enviada', async () => {
    const { useCase, addressRepo } = makeUseCase();
    const order = await useCase.execute({ userId: 'u-1', items, addressId: 'a-1', deliveryMethod: DeliveryMethod.PICKUP });
    expect(order.getDeliveryMethod()).toBe(DeliveryMethod.PICKUP);
    expect(order.getAddressId()).toBeNull();
    expect(addressRepo.findById).not.toHaveBeenCalled();
  });

  it('rechaza sin guardar cuando falta stock', async () => {
    const { useCase, orderRepo } = makeUseCase(1);
    const promise = useCase.execute({ userId: 'u-1', items: [{ variantId: 'v-1', quantity: 2 }], addressId: 'a-1' });
    await expect(promise).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(promise).rejects.toThrow('SKU-1. Unidades disponibles: 1');
    expect(orderRepo.save).not.toHaveBeenCalled();
  });

  it('suma las cantidades de una variante repetida', async () => {
    const { useCase, orderRepo } = makeUseCase(3);
    const repeated = [{ variantId: 'v-1', quantity: 2 }, { variantId: 'v-1', quantity: 2 }];
    await expect(useCase.execute({ userId: 'u-1', items: repeated, addressId: 'a-1' }))
      .rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(orderRepo.save).not.toHaveBeenCalled();
  });

  it('acepta comprar la última unidad', async () => {
    const { useCase, orderRepo } = makeUseCase(1);
    await useCase.execute({ userId: 'u-1', items, addressId: 'a-1' });
    expect(orderRepo.save).toHaveBeenCalledTimes(1);
  });
});
