import { UnauthorizedException, ServiceUnavailableException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { LoginUseCase } from './login.usecase';
import { User, Role } from '../../../domain/auth/entities/user.entity';
import { AuthDomainService } from '../../../domain/auth/services/auth.domain.service';
import { USER_REPOSITORY } from '../../../domain/auth/repositories/user.repository';
import { REFRESH_TOKEN_REPOSITORY } from '../../../domain/auth/repositories/refresh-token.repository';
import { TOKEN_SERVICE } from '../ports/token.service';
import { BcryptService } from '../../../infrastructure/security/bcrypt.service';
import { LoginChallengeService } from '../../../infrastructure/security/login-challenge.service';
import { EMAIL_SERVICE } from '../../email/ports/email.port';

function fakeUser(overrides: Partial<{ twoFactorEnabled: boolean; role: Role }> = {}) {
  return User.reconstitute({
    id: 'u-1', email: 'user@test.com', passwordHash: 'hashed',
    googleId: null, name: null, phone: null,
    role: overrides.role ?? Role.CUSTOMER, twoFactorSecret: null,
    twoFactorEnabled: overrides.twoFactorEnabled ?? false,
    isActive: true, createdAt: new Date(), updatedAt: new Date(),
  });
}

const mockUserRepo   = { findByEmail: jest.fn(), save: jest.fn(), findById: jest.fn() };
const mockTokenRepo  = { create: jest.fn(), findByTokenHash: jest.fn(), revoke: jest.fn() };
const mockTokenSvc   = {
  generateAccessToken: jest.fn().mockReturnValue('at'),
  generateRefreshToken: jest.fn().mockReturnValue('rt'),
  hashToken: jest.fn().mockReturnValue('rt-hash'),
};
const mockBcrypt     = { hash: jest.fn(), compare: jest.fn() };
const mockAuthDomain = new AuthDomainService();
const mockEmail      = { sendLoginCode: jest.fn() };
let challenges: LoginChallengeService;

describe('LoginUseCase', () => {
  let useCase: LoginUseCase;

  beforeEach(async () => {
    jest.clearAllMocks();
    challenges = new LoginChallengeService();
    const module = await Test.createTestingModule({
      providers: [
        LoginUseCase,
        { provide: USER_REPOSITORY,          useValue: mockUserRepo },
        { provide: REFRESH_TOKEN_REPOSITORY, useValue: mockTokenRepo },
        { provide: TOKEN_SERVICE,            useValue: mockTokenSvc },
        { provide: BcryptService,            useValue: mockBcrypt },
        { provide: AuthDomainService,        useValue: mockAuthDomain },
        { provide: LoginChallengeService,    useValue: challenges },
        { provide: EMAIL_SERVICE,            useValue: mockEmail },
      ],
    }).compile();
    useCase = module.get(LoginUseCase);
  });

  it('returns tokens for valid credentials', async () => {
    mockUserRepo.findByEmail.mockResolvedValue(fakeUser());
    mockBcrypt.compare.mockResolvedValue(true);
    mockTokenRepo.create.mockResolvedValue(undefined);

    const result = await useCase.execute('user@test.com', 'correct-pass');
    expect(result).toEqual({ accessToken: 'at', refreshToken: 'rt' });
  });

  it('throws UnauthorizedException when user not found', async () => {
    mockUserRepo.findByEmail.mockResolvedValue(null);
    await expect(useCase.execute('x@x.com', 'pass')).rejects.toThrow(UnauthorizedException);
  });

  it('throws UnauthorizedException on wrong password', async () => {
    mockUserRepo.findByEmail.mockResolvedValue(fakeUser());
    mockBcrypt.compare.mockResolvedValue(false);
    await expect(useCase.execute('user@test.com', 'wrong')).rejects.toThrow(UnauthorizedException);
    expect(mockTokenRepo.create).not.toHaveBeenCalled();
  });

  it('throws UnauthorizedException when the user was soft deleted', async () => {
    const deleted = User.reconstitute({ ...fakeUser().toPersistence(), deletedAt: new Date() });
    mockUserRepo.findByEmail.mockResolvedValue(deleted);
    await expect(useCase.execute('user@test.com', 'pass')).rejects.toThrow(UnauthorizedException);
    expect(mockTokenRepo.create).not.toHaveBeenCalled();
  });

  it('normalizes email to lowercase before lookup', async () => {
    mockUserRepo.findByEmail.mockResolvedValue(null);
    await expect(useCase.execute('USER@TEST.COM', 'pass')).rejects.toThrow(UnauthorizedException);
    expect(mockUserRepo.findByEmail).toHaveBeenCalledWith('user@test.com');
  });

  describe('segundo factor por email (ADMIN y SUPPORT)', () => {
    const admin = () => fakeUser({ role: Role.ADMIN });

    beforeEach(() => {
      mockUserRepo.findByEmail.mockResolvedValue(admin());
      mockUserRepo.findById.mockResolvedValue(admin());
      mockBcrypt.compare.mockResolvedValue(true);
      mockEmail.sendLoginCode.mockResolvedValue(undefined);
    });

    it('con contraseña correcta no entrega tokens: manda código y pide el segundo paso', async () => {
      const result = await useCase.execute('user@test.com', 'pass');
      expect(result).toEqual({ twoFactorRequired: true, challengeId: expect.any(String), emailHint: 'us**@test.com' });
      expect(mockTokenRepo.create).not.toHaveBeenCalled();
      expect(mockEmail.sendLoginCode).toHaveBeenCalledWith(expect.objectContaining({ email: 'user@test.com', code: expect.stringMatching(/^\d{6}$/) }));
    });

    it('con el código correcto entrega los tokens', async () => {
      const r = await useCase.execute('user@test.com', 'pass') as { challengeId: string };
      const code = mockEmail.sendLoginCode.mock.calls[0][0].code;
      await expect(useCase.verifyCode(r.challengeId, code)).resolves.toEqual({ accessToken: 'at', refreshToken: 'rt' });
    });

    it('con código incorrecto rechaza', async () => {
      const r = await useCase.execute('user@test.com', 'pass') as { challengeId: string };
      const code = mockEmail.sendLoginCode.mock.calls[0][0].code;
      await expect(useCase.verifyCode(r.challengeId, code === '000000' ? '111111' : '000000')).rejects.toThrow(UnauthorizedException);
      expect(mockTokenRepo.create).not.toHaveBeenCalled();
    });

    it('si el email falla, avisa con 503 y no entrega sesión', async () => {
      mockEmail.sendLoginCode.mockRejectedValue(new Error('resend down'));
      await expect(useCase.execute('user@test.com', 'pass')).rejects.toThrow(ServiceUnavailableException);
      expect(mockTokenRepo.create).not.toHaveBeenCalled();
    });

    it('clientes (CUSTOMER) siguen entrando sin código', async () => {
      mockUserRepo.findByEmail.mockResolvedValue(fakeUser());
      await expect(useCase.execute('user@test.com', 'pass')).resolves.toEqual({ accessToken: 'at', refreshToken: 'rt' });
      expect(mockEmail.sendLoginCode).not.toHaveBeenCalled();
    });
  });
});
