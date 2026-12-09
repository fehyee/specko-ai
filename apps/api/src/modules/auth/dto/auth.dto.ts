import { IsBoolean, IsEmail, IsOptional, IsString, Matches, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class RegisterDto {
  @ApiProperty({ example: 'analyst@sic.ai' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'password123', minLength: 8 })
  @IsString()
  @MinLength(8)
  password!: string;

  @ApiPropertyOptional({ example: 'analyst' })
  @IsOptional()
  @ValidateIf((_, value) => value != null && String(value).trim() !== '')
  @IsString()
  @Matches(/^[a-zA-Z][a-zA-Z0-9_]{2,31}$/, {
    message: 'Username must be 3–32 chars, start with a letter, and use letters, numbers, or _',
  })
  username?: string;

  @ApiPropertyOptional({ description: 'Shared tester invite from /go/<code>' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  inviteCode?: string;
}

export class LoginDto {
  @ApiProperty({ example: 'analyst@sic.ai' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'password123' })
  @IsString()
  password!: string;
}

export class RefreshDto {
  @ApiProperty()
  @IsString()
  refreshToken!: string;
}

export class GoogleAuthDto {
  @ApiProperty({ description: 'Google ID token from GIS / One Tap' })
  @IsString()
  idToken!: string;

  @ApiPropertyOptional({ description: 'Shared tester invite from /go/<code>' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  inviteCode?: string;
}

export class ForgotPasswordDto {
  @ApiProperty({ example: 'analyst@sic.ai' })
  @IsEmail()
  email!: string;
}

export class ResetPasswordDto {
  @ApiProperty({ description: 'Raw token from the reset email link' })
  @IsString()
  @MinLength(20)
  token!: string;

  @ApiProperty({ example: 'newpassword123', minLength: 8 })
  @IsString()
  @MinLength(8)
  password!: string;
}

export class SetPasswordDto {
  @ApiProperty({
    description: 'Set a password on a Google-only account (no current password required)',
    minLength: 8,
  })
  @IsString()
  @MinLength(8)
  password!: string;
}

export class ChangePasswordDto {
  @ApiProperty({ description: 'Current password' })
  @IsString()
  @MinLength(1)
  currentPassword!: string;

  @ApiProperty({ example: 'newpassword123', minLength: 8 })
  @IsString()
  @MinLength(8)
  newPassword!: string;
}

export class VerifyEmailOtpDto {
  @ApiProperty({ example: 'analyst@sic.ai' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: '482913', description: '6-digit email OTP' })
  @IsString()
  @MinLength(6)
  @MaxLength(6)
  code!: string;
}

export class AdminRequestOtpDto {
  @ApiProperty({ example: 'operator@example.com' })
  @IsEmail()
  email!: string;
}

export class AdminVerifyOtpDto {
  @ApiProperty({ example: 'operator@example.com' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: '482913', description: '6-digit admin OTP' })
  @IsString()
  @MinLength(6)
  @MaxLength(6)
  code!: string;
}

export class ResendEmailOtpDto {
  @ApiProperty({ example: 'analyst@sic.ai' })
  @IsEmail()
  email!: string;
}

export class TotpCodeDto {
  @ApiProperty({ example: '123456', description: '6-digit authenticator code' })
  @IsString()
  @Matches(/^\d{6}$/, { message: 'Enter the 6-digit code from your authenticator.' })
  code!: string;
}

export class ProductTourDto {
  @ApiProperty({
    description: 'True marks the page tour finished/skipped. False clears it so it can replay.',
  })
  @IsBoolean()
  completed!: boolean;

  @ApiPropertyOptional({
    example: 'settings',
    description: 'Page tour id (home, settings, portfolio, …). Defaults to home for legacy clients.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  page?: string;
}

export class UpdateUsernameDto {
  @ApiProperty({ example: 'analyst', minLength: 3, maxLength: 32 })
  @IsString()
  @MinLength(3)
  @MaxLength(32)
  @Matches(/^[a-zA-Z][a-zA-Z0-9_]{2,31}$/, {
    message: 'Username must be 3–32 chars, start with a letter, and use letters, numbers, or _',
  })
  username!: string;
}
