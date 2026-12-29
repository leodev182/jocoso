import { SendOrderConfirmationUseCase } from './send-order-confirmation.usecase';

function makeUseCase() {
  const email = {
    sendOrderConfirmation: jest.fn().mockResolvedValue(undefined),
    sendOwnerOrderNotification: jest.fn().mockResolvedValue(undefined),
  };
  const userRepo = {
    findById: jest.fn().mockResolvedValue({ getName: () => 'Ana', getEmail: () => 'ana@example.com', getPhone: () => null }),
  };
  const variantRepo = { findById: jest.fn().mockResolvedValue({ getProductId: () => 'p-1', getSku: () => 'SKU-1' }) };
  const productRepo = { findById: jest.fn().mockResolvedValue({ getTitle: () => 'Producto' }) };
  const concursoRepo = { findActiveQualifying: jest.fn().mockResolvedValue([]) };
  const config = { get: (_key: string, fallback: string) => fallback };
  const useCase = new SendOrderConfirmationUseCase(
    email as any, userRepo as any, variantRepo as any, productRepo as any, concursoRepo as any, config as any,
  );
  return { useCase, email, concursoRepo };
}

const input = {
  orderId: 'ord-1',
  userId: 'u-1',
  totalAmount: 200,
  items: [{ id: 'oi-1', orderId: 'ord-1', variantId: 'v-1', quantity: 2, price: 100 }],
  createdAt: new Date(),
  paymentOrigin: 'WEB' as const,
};

describe('SendOrderConfirmationUseCase', () => {
  it('avisa al dueño aunque falle el mail del cliente, y propaga el error', async () => {
    const { useCase, email } = makeUseCase();
    email.sendOrderConfirmation.mockRejectedValue(new Error('customer down'));

    await expect(useCase.execute(input)).rejects.toThrow('customer down');
    expect(email.sendOwnerOrderNotification).toHaveBeenCalledTimes(1);
  });

  it('la alerta de stock va solo al dueño', async () => {
    const { useCase, email } = makeUseCase();

    await useCase.execute({ ...input, stockProblems: [{ variantId: 'v-1', quantity: 2, reason: 'sin stock' }] });

    expect(email.sendOwnerOrderNotification.mock.calls[0][0].stockProblems).toEqual([
      { productName: 'Producto', sku: 'SKU-1', quantity: 2, reason: 'sin stock' },
    ]);
    expect(email.sendOrderConfirmation.mock.calls[0][0]).not.toHaveProperty('stockProblems');
  });

  it('no lanza si falla el mail del dueño', async () => {
    const { useCase, email } = makeUseCase();
    email.sendOwnerOrderNotification.mockRejectedValue(new Error('owner down'));

    await expect(useCase.execute(input)).resolves.toBeUndefined();
  });

  it('avisa al dueño aunque falle la búsqueda de concursos', async () => {
    const { useCase, email, concursoRepo } = makeUseCase();
    concursoRepo.findActiveQualifying.mockRejectedValue(new Error('db down'));

    await useCase.execute(input);

    expect(email.sendOwnerOrderNotification).toHaveBeenCalledTimes(1);
  });
});
