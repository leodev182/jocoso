import { User, Role } from '../entities/user.entity';

export interface IUserRepository {
  findByEmail(email: string): Promise<User | null>;
  findById(id: string): Promise<User | null>;
  findByGoogleId(googleId: string): Promise<User | null>;
  findAll(page: number, limit: number): Promise<{ users: User[]; total: number }>;
  searchByEmailOrName(query: string, limit?: number): Promise<User[]>;
  save(user: User): Promise<void>;
  update(user: User): Promise<void>;
  updateRole(id: string, role: Role): Promise<void>;
  hasPurchaseHistory(id: string): Promise<boolean>;
  softDelete(id: string): Promise<void>;
  hardDelete(id: string): Promise<void>;
}

export const USER_REPOSITORY = Symbol('IUserRepository');
