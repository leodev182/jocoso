import { Injectable, Inject, UnauthorizedException, ServiceUnavailableException, HttpException, HttpStatus } from '@nestjs/common';
import { IUserRepository, USER_REPOSITORY } from '../../../domain/auth/repositories/user.repository';
import { IRefreshTokenRepository, REFRESH_TOKEN_REPOSITORY } from '../../../domain/auth/repositories/refresh-token.repository';
import { ITokenService, TOKEN_SERVICE } from '../ports/token.service';
import { BcryptService } from '../../../infrastructure/security/bcrypt.service';
import { AuthDomainService } from '../../../domain/auth/services/auth.domain.service';
import { User, Role } from '../../../domain/auth/entities/user.entity';
import { IEmailService, EMAIL_SERVICE } from '../../email/ports/email.port';
import { LoginChallengeService, LOGIN_CODE_TTL_MS } from '../../../infrastructure/security/login-challenge.service';

// Cuentas del panel ops: después de la contraseña se exige un código enviado al email
const SECOND_FACTOR_ROLES: Role[] = [Role.ADMIN, Role.SUPPORT];

export interface LoginTokens { accessToken: string; refreshToken: string }
export interface LoginChallenge { twoFactorRequired: true; challengeId: string; emailHint: string }

const REFRESH_TOKEN_TTL_MS: Record<string, number> = {
  ADMIN:    7 * 24 * 60 * 60 * 1000,
  SUPPORT:  7 * 24 * 60 * 60 * 1000,
  CUSTOMER: 3 * 24 * 60 * 60 * 1000,
};

@Injectable()
export class LoginUseCase {
  constructor(
    @Inject(USER_REPOSITORY) private readonly userRepo: IUserRepository,
    @Inject(REFRESH_TOKEN_REPOSITORY) private readonly tokenRepo: IRefreshTokenRepository,
    @Inject(TOKEN_SERVICE) private readonly tokenService: ITokenService,
    private readonly bcrypt: BcryptService,
    private readonly authDomain: AuthDomainService,
    private readonly challenges: LoginChallengeService,
    @Inject(EMAIL_SERVICE) private readonly email: IEmailService,
  ) {}

  async execute(email: string, password: string): Promise<LoginTokens | LoginChallenge> {
    const user = await this.userRepo.findByEmail(email.toLowerCase());
    if (!user) throw new UnauthorizedException('Invalid credentials');

    if (!this.authDomain.canLogin(user)) {
      throw new UnauthorizedException('Account not available');
    }

    const hash = user.getPasswordHash();
    if (!hash) throw new UnauthorizedException('Esta cuenta usa Google para iniciar sesión');
    const valid = await this.bcrypt.compare(password, hash);
    if (!valid) throw new UnauthorizedException('Invalid credentials');

    if (SECOND_FACTOR_ROLES.includes(user.getRole())) {
      const { challengeId, code } = this.challenges.create(user.getId());
      await this.sendCode(user, code);
      return { twoFactorRequired: true, challengeId, emailHint: maskEmail(user.getEmail()) };
    }

    return this.issueTokens(user);
  }

  async verifyCode(challengeId: string, code: string): Promise<LoginTokens> {
    const result = this.challenges.verify(challengeId, code);
    if (!result.ok) {
      const msg = result.reason === 'invalid'
        ? 'Código incorrecto'
        : result.reason === 'locked'
          ? 'Demasiados intentos. Vuelve a iniciar sesión para recibir un código nuevo.'
          : 'El código expiró. Vuelve a iniciar sesión.';
      throw new UnauthorizedException(msg);
    }
    const user = await this.userRepo.findById(result.userId);
    if (!user || !this.authDomain.canLogin(user)) throw new UnauthorizedException('Account not available');
    return this.issueTokens(user);
  }

  async resendCode(challengeId: string): Promise<{ sent: true }> {
    const result = this.challenges.resend(challengeId);
    if (!result.ok) {
      if (result.reason === 'too_soon') throw new HttpException('Espera unos segundos antes de pedir otro código', HttpStatus.TOO_MANY_REQUESTS);
      if (result.reason === 'limit') throw new HttpException('Ya pediste varios códigos. Vuelve a iniciar sesión.', HttpStatus.TOO_MANY_REQUESTS);
      throw new UnauthorizedException('El código expiró. Vuelve a iniciar sesión.');
    }
    const user = await this.userRepo.findById(result.userId);
    if (!user) throw new UnauthorizedException('Account not available');
    await this.sendCode(user, result.code);
    return { sent: true };
  }

  private async sendCode(user: User, code: string): Promise<void> {
    try {
      await this.email.sendLoginCode({
        email: user.getEmail(), name: user.getName(), code, expiresMinutes: LOGIN_CODE_TTL_MS / 60_000,
      });
    } catch {
      throw new ServiceUnavailableException('No pudimos enviar el código de acceso. Inténtalo de nuevo en unos minutos.');
    }
  }

  private async issueTokens(user: User) {
    const accessToken = this.tokenService.generateAccessToken(
      user.getId(), user.getEmail(), user.getRole(),
    );
    const rawRefresh = this.tokenService.generateRefreshToken();
    const tokenHash = this.tokenService.hashToken(rawRefresh);

    const ttl = REFRESH_TOKEN_TTL_MS[user.getRole()] ?? REFRESH_TOKEN_TTL_MS['CUSTOMER'];
    await this.tokenRepo.create(
      user.getId(),
      tokenHash,
      new Date(Date.now() + ttl),
    );

    return { accessToken, refreshToken: rawRefresh };
  }
}

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  return `${local.slice(0, 2)}${'*'.repeat(Math.max(1, local.length - 2))}@${domain}`;
}
