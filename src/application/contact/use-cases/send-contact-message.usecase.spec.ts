import { ServiceUnavailableException } from '@nestjs/common';
import { SendContactMessageUseCase } from './send-contact-message.usecase';

const email = { sendContactMessage: jest.fn() };

describe('SendContactMessageUseCase', () => {
  const useCase = new SendContactMessageUseCase(email as never);

  beforeEach(() => jest.resetAllMocks());

  it('reenvía el mensaje al dueño con los campos limpios', async () => {
    email.sendContactMessage.mockResolvedValue(undefined);
    await useCase.execute({ name: ' Ana ', email: 'ana@test.cl ', phone: ' ', message: ' Hola, consulta ' });
    expect(email.sendContactMessage).toHaveBeenCalledWith({
      name: 'Ana', email: 'ana@test.cl', phone: null, message: 'Hola, consulta',
    });
  });

  it('descarta en silencio si el honeypot viene lleno', async () => {
    await useCase.execute({ name: 'Bot', email: 'bot@spam.com', message: 'compra ahora', website: 'http://spam' });
    expect(email.sendContactMessage).not.toHaveBeenCalled();
  });

  it('responde 503 si falla el envío', async () => {
    email.sendContactMessage.mockRejectedValue(new Error('resend down'));
    await expect(useCase.execute({ name: 'Ana', email: 'ana@test.cl', message: 'Hola, consulta' }))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
