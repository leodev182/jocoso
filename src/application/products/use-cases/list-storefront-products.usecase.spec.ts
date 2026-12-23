import { NotFoundException } from '@nestjs/common';
import { ListStorefrontProductsUseCase } from './list-storefront-products.usecase';

const product = { getId: () => 'p-1', toPersistence: () => ({ id: 'p-1', slug: 'monitor-g271qg', title: 'Monitor' }) };
const variant = { toPersistence: () => ({ id: 'v-1', sku: 'G271QG' }) };
const tag = { toPersistence: () => ({ id: 't-1', slug: 'monitores' }) };

describe('ListStorefrontProductsUseCase.getBySlugOrId', () => {
  const productRepo = { findPublicBySlugOrId: jest.fn() };
  const variantRepo = { findByProductId: jest.fn().mockResolvedValue([variant]) };
  const tagRepo = { findByProductId: jest.fn().mockResolvedValue([tag]) };
  const useCase = new ListStorefrontProductsUseCase(productRepo as never, variantRepo as never, tagRepo as never);

  it('devuelve el producto con variantes y tags', async () => {
    productRepo.findPublicBySlugOrId.mockResolvedValue(product);
    await expect(useCase.getBySlugOrId('monitor-g271qg')).resolves.toEqual({
      id: 'p-1', slug: 'monitor-g271qg', title: 'Monitor',
      variants: [{ id: 'v-1', sku: 'G271QG' }],
      tags: [{ id: 't-1', slug: 'monitores' }],
    });
  });

  it('responde 404 si el producto no existe o no está activo', async () => {
    productRepo.findPublicBySlugOrId.mockResolvedValue(null);
    await expect(useCase.getBySlugOrId('no-existe')).rejects.toBeInstanceOf(NotFoundException);
  });
});
