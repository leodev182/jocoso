import { IsString, IsUUID, Matches } from 'class-validator';

export class VerifyLoginCodeDto {
  @IsUUID()
  challengeId: string;

  @IsString() @Matches(/^\d{6}$/, { message: 'El código tiene 6 dígitos' })
  code: string;
}

export class ResendLoginCodeDto {
  @IsUUID()
  challengeId: string;
}
