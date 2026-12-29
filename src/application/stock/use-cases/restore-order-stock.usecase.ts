import { Injectable, Inject } from '@nestjs/common';
import { IStockMovementRepository, STOCK_MOVEMENT_REPOSITORY } from '../../../domain/stock/repositories/stock-movement.repository';
import { StockSource, ReferenceType } from '../../../domain/stock/entities/stock-movement.entity';
import { IncreaseStockUseCase } from './increase-stock.usecase';

@Injectable()
export class RestoreOrderStockUseCase {
  constructor(
    @Inject(STOCK_MOVEMENT_REPOSITORY) private readonly movementRepo: IStockMovementRepository,
    private readonly increaseStock: IncreaseStockUseCase,
  ) {}

  async execute(orderId: string): Promise<void> {
    const movements = await this.movementRepo.findByReferenceId(orderId);

    // Neto por variante: ventas negativas, devoluciones positivas
    const net = new Map<string, number>();
    for (const m of movements) {
      net.set(m.getVariantId(), (net.get(m.getVariantId()) ?? 0) + m.getQuantity());
    }

    for (const [variantId, quantity] of net) {
      if (quantity >= 0) continue;
      await this.increaseStock.execute({
        variantId,
        quantity: -quantity,
        source: StockSource.ADMIN,
        referenceType: ReferenceType.ORDER,
        referenceId: orderId,
        externalId: `order-cancel-${orderId}-${variantId}`,
      });
    }
  }
}
