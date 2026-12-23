import { IsOptional, IsString, Length, MaxLength, Equals, IsBoolean } from 'class-validator';

export class SendContactMessageDto {
  @IsOptional() @IsString() @MaxLength(20)
  phone?: string;

  @IsString() @Length(10, 2000)
  message: string;

  @IsBoolean() @Equals(true, { message: 'Debes aceptar la política de privacidad' })
  privacyAccepted: boolean;

  @IsOptional() @IsString() @MaxLength(2048)
  captchaToken?: string;

  @IsOptional() @IsString() @MaxLength(200)
  website?: string;
}
