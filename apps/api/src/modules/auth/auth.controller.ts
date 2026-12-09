import { Body, Controller, Get, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser, type AuthUser } from '../../common/current-user.decorator';
import { AuthService } from './auth.service';
import {
  AdminRequestOtpDto,
  AdminVerifyOtpDto,
  ChangePasswordDto,
  ForgotPasswordDto,
  GoogleAuthDto,
  LoginDto,
  RefreshDto,
  RegisterDto,
  ResendEmailOtpDto,
  ResetPasswordDto,
  ProductTourDto,
  SetPasswordDto,
  TotpCodeDto,
  VerifyEmailOtpDto,
} from './dto/auth.dto';
import { JwtAuthGuard } from './jwt-auth.guard';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Get('access')
  @ApiOperation({ summary: 'Whether public signup is invite-only, and if a code is valid' })
  access(@Query('code') code?: string) {
    return { success: true, data: this.authService.accessStatus(code) };
  }

  @Post('register')
  @ApiOperation({ summary: 'Register — sends email OTP; does not issue tokens until verified' })
  @ApiOkResponse({ description: 'Pending email verification' })
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post('verify-email')
  @ApiOperation({ summary: 'Verify signup email with 6-digit OTP, then user can log in' })
  verifyEmail(@Body() dto: VerifyEmailOtpDto) {
    return this.authService.verifyEmailOtp(dto);
  }

  @Post('resend-otp')
  @ApiOperation({ summary: 'Resend signup email OTP' })
  resendOtp(@Body() dto: ResendEmailOtpDto) {
    return this.authService.resendEmailOtp(dto);
  }

  @Post('login')
  @ApiOperation({ summary: 'Login with email and password' })
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Post('admin/request-otp')
  @ApiOperation({ summary: 'Request admin console OTP (allowlisted ADMIN emails only)' })
  requestAdminOtp(@Body() dto: AdminRequestOtpDto) {
    return this.authService.requestAdminOtp(dto);
  }

  @Post('admin/verify-otp')
  @ApiOperation({ summary: 'Verify admin OTP and issue session tokens' })
  verifyAdminOtp(@Body() dto: AdminVerifyOtpDto) {
    return this.authService.verifyAdminOtp(dto);
  }

  @Post('google')
  @ApiOperation({ summary: 'Sign in or register with a Google ID token' })
  google(@Body() dto: GoogleAuthDto) {
    return this.authService.google(dto);
  }

  @Post('forgot-password')
  @ApiOperation({ summary: 'Request a password reset email' })
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto);
  }

  @Post('reset-password')
  @ApiOperation({ summary: 'Reset password using email token' })
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto);
  }

  @Post('set-password')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Set password on a Google-only (passwordless) account' })
  setPassword(@CurrentUser() user: AuthUser, @Body() dto: SetPasswordDto) {
    return this.authService.setPassword(user.userId, dto);
  }

  @Post('change-password')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Change password when one already exists' })
  changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto) {
    return this.authService.changePassword(user.userId, dto);
  }

  @Post('refresh')
  @ApiOperation({ summary: 'Refresh access token' })
  refresh(@Body() dto: RefreshDto) {
    return this.authService.refresh(dto.refreshToken);
  }

  @Post('logout')
  @ApiOperation({ summary: 'Invalidate refresh token' })
  logout(@Body() dto: RefreshDto) {
    return this.authService.logout(dto.refreshToken);
  }

  @Post('2fa/setup')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Start authenticator setup. Does not enable 2FA until the code is confirmed.' })
  setupTotp(@CurrentUser() user: AuthUser) {
    return this.authService.setupTotp(user.userId);
  }

  @Post('2fa/enable')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Confirm authenticator setup and require a code on withdrawals' })
  enableTotp(@CurrentUser() user: AuthUser, @Body() dto: TotpCodeDto) {
    return this.authService.enableTotp(user.userId, dto.code);
  }

  @Post('2fa/disable')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Turn off authenticator 2FA after a valid code' })
  disableTotp(@CurrentUser() user: AuthUser, @Body() dto: TotpCodeDto) {
    return this.authService.disableTotp(user.userId, dto.code);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Current authenticated user profile' })
  me(@CurrentUser() user: AuthUser) {
    return this.authService.me(user.userId);
  }

  @Patch('me/tour')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Mark a page tour finished, or clear it to replay (defaults to home)' })
  setTour(@CurrentUser() user: AuthUser, @Body() dto: ProductTourDto) {
    return this.authService.setProductTour(user.userId, dto.completed, dto.page);
  }
}
