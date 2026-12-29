import { Test } from '@nestjs/testing';
import { RestoreOrderStockUseCase } from './restore-order-stock.usecase';
import { IncreaseStockUseCase } from './increase-stock.usecase';
import { STOCK_MOVEMENT_REPOSITORY } from '../../../domain/stock/repositories/stock-movement.repository';
import { StockMovement, StockSource, ReferenceType } from '../../../domain/stock/entities/stock-movement.entity';

const mockMovementRepo = { findByReferenceId: jest.fn() };
const mockIncrease     = { execute: jest.fn() };

const movement = (variantId: string, quantity: number) =>
  StockMovement.create({
    variantId,
    quantity,
    source: StockSource.WEB,
    referenceType: ReferenceType.ORDER,
    referenceId: 'ord-1',
  });

const restored = (variantId: string, quantity: number) => ({
  variantId,
  quantity,
  source: StockSource.ADMIN,
  referenceType: ReferenceType.ORDER,
  referenceId: 'ord-1',
  externalId: `order-cancel-ord-1-${variantId}`,
});

describe('RestoreOrderStockUseCase', () => {
  let useCase: RestoreOrderStockUseCase;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        RestoreOrderStockUseCase,
        { provide: STOCK_MOVEMENT_REPOSITORY, useValue: mockMovementRepo },
        { provide: IncreaseStockUseCase,      useValue: mockIncrease },
      ],
    }).compile();
    useCase = module.get(RestoreOrderStockUseCase);
  });

  it('devuelve lo descontado sumando los movimientos de la variante', async () => {
    mockMovementRepo.findByReferenceId.mockResolvedValue([movement('v-1', -2), movement('v-1', -1)]);

    await useCase.execute('ord-1');

    expect(mockMovementRepo.findByReferenceId).toHaveBeenCalledWith('ord-1');
    expect(mockIncrease.execute.mock.calls).toEqual([[restored('v-1', 3)]]);
  });

  it('devuelve cada variante por separado', async () => {
    mockMovementRepo.findByReferenceId.mockResolvedValue([movement('v-1', -2), movement('v-2', -5)]);

    await useCase.execute('ord-1');

    expect(mockIncrease.execute.mock.calls).toEqual([[restored('v-1', 2)], [restored('v-2', 5)]]);
  });

  it('no hace nada si la orden nunca descontó', async () => {
    mockMovementRepo.findByReferenceId.mockResolvedValue([]);

    await useCase.execute('ord-1');

    expect(mockIncrease.execute).not.toHaveBeenCalled();
  });

  it('no hace nada si ya se devolvió (neto 0)', async () => {
    mockMovementRepo.findByReferenceId.mockResolvedValue([movement('v-1', -2), movement('v-1', 2)]);

    await useCase.execute('ord-1');

    expect(mockIncrease.execute).not.toHaveBeenCalled();
  });
});
