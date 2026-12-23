import { BadRequestException, ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { SendContactMessageUseCase } from './send-contact-message.usecase';

const email = { sendContactMessage: jest.fn() };
const users = { findById: jest.fn() };
const turnstile = { verify: jest.fn() };

function fakeUser(overrides: Partial<{ active: boolean; deleted: boolean; name: string | null; phone: string | null }> = {}) {
  return {
    getName: () => ('name' in overrides ? overrides.name : 'Ana'),
    getEmail: () => 'ana@test.cl',
    getPhone: () => overrides.phone ?? null,
    getIsActive: () => overrides.active ?? true,
    isDeleted: () => overrides.deleted ?? false,
  };
}

describe('SendContactMessageUseCase', () => {
  const useCase = new SendContactMessageUseCase(email as never, users as never, turnstile as never);
  const base = { userId: 'u-1', message: ' Hola, consulta ', captchaToken: 'tok' };

  beforeEach(() => {
    jest.resetAllMocks();
    turnstile.verify.mockResolvedValue(true);
    users.findById.mockResolvedValue(fakeUser());
    email.sendContactMessage.mockResolvedValue(undefined);
  });

  it('envía con nombre y email de la cuenta, no del formulario', async () => {
    await useCase.execute({ ...base, phone: ' ' });
    expect(email.sendContactMessage).toHaveBeenCalledWith({
      name: 'Ana', email: 'ana@test.cl', phone: null, message: 'Hola, consulta',
    });
  });

  it('descarta en silencio si el honeypot viene lleno', async () => {
    await useCase.execute({ ...base, website: 'http://spam' });
    expect(email.sendContactMessage).not.toHaveBeenCalled();
    expect(turnstile.verify).not.toHaveBeenCalled();
  });

  it('rechaza si el captcha no pasa', async () => {
    turnstile.verify.mockResolvedValue(false);
    await expect(useCase.execute(base)).rejects.toBeInstanceOf(BadRequestException);
    expect(email.sendContactMessage).not.toHaveBeenCalled();
  });

  it('rechaza usuarios baneados', async () => {
    users.findById.mockResolvedValue(fakeUser({ active: false }));
    await expect(useCase.execute(base)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('responde 503 si falla el envío', async () => {
    email.sendContactMessage.mockRejectedValue(new Error('resend down'));
    await expect(useCase.execute(base)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
