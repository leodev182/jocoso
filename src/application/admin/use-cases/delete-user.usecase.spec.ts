import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { DeleteUserUseCase } from './delete-user.usecase';
import { User, Role } from '../../../domain/auth/entities/user.entity';

function fakeUser(overrides: Partial<{ id: string; role: Role; deletedAt: Date | null }> = {}) {
  return User.reconstitute({
    id: overrides.id ?? 'target', email: 'user@test.com', passwordHash: 'hashed',
    googleId: null, name: null, phone: null,
    role: overrides.role ?? Role.CUSTOMER, twoFactorSecret: null,
    twoFactorEnabled: false, isActive: true, deletedAt: overrides.deletedAt ?? null,
    createdAt: new Date(), updatedAt: new Date(),
  });
}

const repo = {
  findById: jest.fn(),
  hasPurchaseHistory: jest.fn(),
  softDelete: jest.fn(),
  hardDelete: jest.fn(),
};

describe('DeleteUserUseCase', () => {
  const useCase = new DeleteUserUseCase(repo as never);

  beforeEach(() => jest.resetAllMocks());

  it('hard deletes a user without purchase history', async () => {
    repo.findById.mockResolvedValue(fakeUser());
    repo.hasPurchaseHistory.mockResolvedValue(false);

    await expect(useCase.execute('target', 'admin')).resolves.toEqual({ id: 'target', mode: 'HARD' });
    expect(repo.hardDelete).toHaveBeenCalledWith('target');
    expect(repo.softDelete).not.toHaveBeenCalled();
  });

  it('soft deletes a user with purchase history', async () => {
    repo.findById.mockResolvedValue(fakeUser());
    repo.hasPurchaseHistory.mockResolvedValue(true);

    await expect(useCase.execute('target', 'admin')).resolves.toEqual({ id: 'target', mode: 'SOFT' });
    expect(repo.softDelete).toHaveBeenCalledWith('target');
    expect(repo.hardDelete).not.toHaveBeenCalled();
  });

  it('rejects unknown and already deleted users', async () => {
    repo.findById.mockResolvedValueOnce(null);
    await expect(useCase.execute('target', 'admin')).rejects.toThrow(NotFoundException);

    repo.findById.mockResolvedValueOnce(fakeUser({ deletedAt: new Date() }));
    await expect(useCase.execute('target', 'admin')).rejects.toThrow(NotFoundException);
  });

  it('rejects deleting yourself or another admin', async () => {
    repo.findById.mockResolvedValueOnce(fakeUser({ id: 'admin' }));
    await expect(useCase.execute('admin', 'admin')).rejects.toThrow(ForbiddenException);

    repo.findById.mockResolvedValueOnce(fakeUser({ role: Role.ADMIN }));
    await expect(useCase.execute('target', 'admin')).rejects.toThrow(ForbiddenException);

    expect(repo.softDelete).not.toHaveBeenCalled();
    expect(repo.hardDelete).not.toHaveBeenCalled();
  });
});
