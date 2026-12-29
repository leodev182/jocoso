import { NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { UpdateOrderStatusUseCase } from './update-order-status.usecase';
import { RestoreOrderStockUseCase } from '../../stock/use-cases/restore-order-stock.usecase';
import { Order, OrderStatus, OrderOrigin, DeliveryMethod } from '../../../domain/orders/entities/order.entity';
import { ORDER_REPOSITORY } from '../../../domain/orders/repositories/order.repository';

const mockOrderRepo = { findById: jest.fn(), update: jest.fn() };
const mockRestore   = { execute: jest.fn() };

const orderIn = (status: OrderStatus) =>
  Order.reconstitute({
    id: 'ord-1',
    userId: 'u-1',
    addressId: null,
    status,
    origin: OrderOrigin.WEB,
    deliveryMethod: DeliveryMethod.PICKUP,
    totalAmount: 1000,
    trackingCode: null,
    shippingLabel: null,
    customerNotes: null,
    adminNotes: null,
    items: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  });

describe('UpdateOrderStatusUseCase', () => {
  let useCase: UpdateOrderStatusUseCase;

  beforeEach(async () => {
    jest.resetAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        UpdateOrderStatusUseCase,
        { provide: ORDER_REPOSITORY,         useValue: mockOrderRepo },
        { provide: RestoreOrderStockUseCase, useValue: mockRestore },
      ],
    }).compile();
    useCase = module.get(UpdateOrderStatusUseCase);
  });

  it('al cancelar devuelve el stock y después guarda', async () => {
    mockOrderRepo.findById.mockResolvedValue(orderIn(OrderStatus.CONFIRMED));

    const result = await useCase.execute('ord-1', OrderStatus.CANCELLED);

    expect(mockRestore.execute).toHaveBeenCalledWith('ord-1');
    expect(mockRestore.execute.mock.invocationCallOrder[0])
      .toBeLessThan(mockOrderRepo.update.mock.invocationCallOrder[0]);
    expect(result.status).toBe(OrderStatus.CANCELLED);
  });

  it('no guarda la orden si falla la devolución', async () => {
    mockOrderRepo.findById.mockResolvedValue(orderIn(OrderStatus.CONFIRMED));
    mockRestore.execute.mockRejectedValue(new Error('db caída'));

    await expect(useCase.execute('ord-1', OrderStatus.CANCELLED)).rejects.toThrow('db caída');
    expect(mockOrderRepo.update).not.toHaveBeenCalled();
  });

  it('cancelar una orden ya cancelada no hace nada', async () => {
    mockOrderRepo.findById.mockResolvedValue(orderIn(OrderStatus.CANCELLED));

    const result = await useCase.execute('ord-1', OrderStatus.CANCELLED);

    expect(result.status).toBe(OrderStatus.CANCELLED);
    expect(mockRestore.execute).not.toHaveBeenCalled();
    expect(mockOrderRepo.update).not.toHaveBeenCalled();
  });

  it('no reactiva una orden cancelada', async () => {
    mockOrderRepo.findById.mockResolvedValue(orderIn(OrderStatus.CANCELLED));

    await expect(useCase.execute('ord-1', OrderStatus.CONFIRMED)).rejects.toThrow(UnprocessableEntityException);
    expect(mockOrderRepo.update).not.toHaveBeenCalled();
  });

  it.each([OrderStatus.SHIPPED, OrderStatus.COMPLETED])('no cancela una orden en %s', async (status) => {
    mockOrderRepo.findById.mockResolvedValue(orderIn(status));

    await expect(useCase.execute('ord-1', OrderStatus.CANCELLED)).rejects.toThrow(UnprocessableEntityException);
    expect(mockRestore.execute).not.toHaveBeenCalled();
    expect(mockOrderRepo.update).not.toHaveBeenCalled();
  });

  it('otra transición no toca el stock', async () => {
    mockOrderRepo.findById.mockResolvedValue(orderIn(OrderStatus.CONFIRMED));

    await useCase.execute('ord-1', OrderStatus.PROCESSING);

    expect(mockRestore.execute).not.toHaveBeenCalled();
    expect(mockOrderRepo.update).toHaveBeenCalledTimes(1);
  });

  it('lanza NotFoundException si la orden no existe', async () => {
    mockOrderRepo.findById.mockResolvedValue(null);

    await expect(useCase.execute('ord-1', OrderStatus.CANCELLED)).rejects.toThrow(NotFoundException);
  });
});
