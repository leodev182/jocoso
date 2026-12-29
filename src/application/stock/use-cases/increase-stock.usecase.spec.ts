import { Test } from '@nestjs/testing';
import { IncreaseStockUseCase } from './increase-stock.usecase';
import { Stock } from '../../../domain/stock/entities/stock.entity';
import { StockDomainService } from '../../../domain/stock/services/stock.domain.service';
import { STOCK_REPOSITORY } from '../../../domain/stock/repositories/stock.repository';
import { STOCK_MOVEMENT_REPOSITORY } from '../../../domain/stock/repositories/stock-movement.repository';
import { StockSource, ReferenceType } from '../../../domain/stock/entities/stock-movement.entity';

const mockStockRepo    = { findByVariantId: jest.fn(), decreaseWithLock: jest.fn(), increase: jest.fn() };
const mockMovementRepo = { findByExternalId: jest.fn(), findByVariantId: jest.fn(), findByReferenceId: jest.fn() };

const baseCmd = {
  variantId: 'v-1',
  quantity: 2,
  source: StockSource.ADMIN,
  referenceType: ReferenceType.ORDER,
  referenceId: 'ord-1',
};

describe('IncreaseStockUseCase', () => {
  let useCase: IncreaseStockUseCase;

  beforeEach(async () => {
    jest.resetAllMocks();
    mockStockRepo.findByVariantId.mockResolvedValue(Stock.reconstitute('v-1', 10));
    const module = await Test.createTestingModule({
      providers: [
        IncreaseStockUseCase,
        StockDomainService,
        { provide: STOCK_REPOSITORY,          useValue: mockStockRepo },
        { provide: STOCK_MOVEMENT_REPOSITORY, useValue: mockMovementRepo },
      ],
    }).compile();
    useCase = module.get(IncreaseStockUseCase);
  });

  it('sin externalId suma el stock y no consulta movimientos', async () => {
    await useCase.execute(baseCmd);

    expect(mockMovementRepo.findByExternalId).not.toHaveBeenCalled();
    expect(mockStockRepo.increase).toHaveBeenCalledTimes(1);
    const [variantId, qty, movement] = mockStockRepo.increase.mock.calls[0];
    expect(variantId).toBe('v-1');
    expect(qty).toBe(2);
    expect(movement.getExternalId()).toBeNull();
  });

  it('pasa el externalId nuevo al movimiento', async () => {
    mockMovementRepo.findByExternalId.mockResolvedValue(null);

    await useCase.execute({ ...baseCmd, externalId: 'ext-1' });

    expect(mockStockRepo.increase.mock.calls[0][2].getExternalId()).toBe('ext-1');
  });

  it('no suma si el externalId ya existe', async () => {
    mockMovementRepo.findByExternalId.mockResolvedValue({ id: 'existing-movement' });

    await useCase.execute({ ...baseCmd, externalId: 'ext-1' });

    expect(mockStockRepo.increase).not.toHaveBeenCalled();
  });

  it('trata como hecho un choque simultáneo', async () => {
    mockMovementRepo.findByExternalId.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'existing-movement' });
    mockStockRepo.increase.mockRejectedValue(new Error('Unique constraint failed'));

    await expect(useCase.execute({ ...baseCmd, externalId: 'ext-1' })).resolves.toBeUndefined();
  });

  it('relanza el error original si el movimiento no existe', async () => {
    mockMovementRepo.findByExternalId.mockResolvedValue(null);
    mockStockRepo.increase.mockRejectedValue(new Error('db caída'));

    await expect(useCase.execute({ ...baseCmd, externalId: 'ext-1' })).rejects.toThrow('db caída');
  });

  it('relanza el error cuando no hay externalId', async () => {
    mockStockRepo.increase.mockRejectedValue(new Error('db caída'));

    await expect(useCase.execute(baseCmd)).rejects.toThrow('db caída');
  });
});
