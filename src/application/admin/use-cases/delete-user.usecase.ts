import { Injectable, Inject, NotFoundException, ForbiddenException } from '@nestjs/common';
import { IUserRepository, USER_REPOSITORY } from '../../../domain/auth/repositories/user.repository';
import { Role } from '../../../domain/auth/entities/user.entity';

export type DeleteUserMode = 'HARD' | 'SOFT';

@Injectable()
export class DeleteUserUseCase {
  constructor(@Inject(USER_REPOSITORY) private readonly userRepo: IUserRepository) {}

  // Sin historial: borrado total. Con órdenes o participaciones: soft delete,
  // para no perder ventas, pagos ni ganadores de concursos.
  async execute(targetId: string, actorId: string): Promise<{ id: string; mode: DeleteUserMode }> {
    const user = await this.userRepo.findById(targetId);
    if (!user || user.isDeleted()) throw new NotFoundException(`User ${targetId} not found`);

    if (targetId === actorId) throw new ForbiddenException('No puedes eliminar tu propia cuenta');
    if (user.getRole() === Role.ADMIN) throw new ForbiddenException('No se puede eliminar a un administrador');

    if (await this.userRepo.hasPurchaseHistory(targetId)) {
      await this.userRepo.softDelete(targetId);
      return { id: targetId, mode: 'SOFT' };
    }

    await this.userRepo.hardDelete(targetId);
    return { id: targetId, mode: 'HARD' };
  }
}
