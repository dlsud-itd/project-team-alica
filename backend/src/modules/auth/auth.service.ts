import {
  Injectable,
  Optional,
  UnauthorizedException,
  ConflictException,
  BadRequestException,
  ServiceUnavailableException,
  Logger,
} from '@nestjs/common';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { MailService } from '../mail/mail.service.js';

export class LoginDto {
  email!: string;
  password!: string;
}

export class RegisterDto {
  fullName!: string;
  email!: string;
  password!: string;
  studentId?: string;
  affiliation?: string;
}

export class ChangePasswordDto {
  currentPassword!: string;
  newPassword!: string;
}

export class ForgotPasswordDto {
  email!: string;
}

export class ForgotPasswordResponseDto {
  sent!: boolean;
  resetToken!: string;
  expiresInMinutes!: number;
}

export class ResetPasswordDto {
  email!: string;
  code!: string;
  resetToken!: string;
  newPassword!: string;
}

export class UpdateAvatarDto {
  /** A small image data URL (png/jpeg/webp), or null to remove the avatar. */
  avatarUrl?: string | null;
}

const AVATAR_DATA_URL = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_AVATAR_LENGTH = 300_000; // ~225 KB of image data as base64 text

export interface SavedProfileDto {
  id: string;
  profileName: string;
  fullName: string;
  studentId: string | null;
  contactNumber: string | null;
  affiliation: string | null;
  isDefault: boolean;
  createdAt: string;
}

export class CreateSavedProfileDto {
  profileName!: string;
  fullName!: string;
  studentId?: string;
  contactNumber?: string;
  affiliation?: string;
  isDefault?: boolean;
}

export interface UserSummaryDto {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  studentId?: string | null;
  affiliation?: string | null;
  avatarUrl?: string | null;
  mustChangePassword?: boolean;
}

export interface AuthResponseDto {
  user: UserSummaryDto;
  token: string;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly jwtSecret =
    process.env.JWT_SECRET || 'checkpoint-secret-key-2026';

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly mailService?: MailService,
  ) {}

  async login(dto: LoginDto): Promise<AuthResponseDto> {
    if (!dto.email || !dto.password) {
      throw new BadRequestException('Email and password are required');
    }

    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        passwordHash: true,
        fullName: true,
        role: true,
        studentId: true,
        affiliation: true,
        avatarUrl: true,
        isActive: true,
        mustChangePassword: true,
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const isMatch = await bcrypt.compare(dto.password, user.passwordHash);
    if (!isMatch) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const token = this.generateToken(user.id, user.email, user.role);

    return {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        studentId: user.studentId,
        affiliation: user.affiliation,
        avatarUrl: user.avatarUrl,
        mustChangePassword: user.mustChangePassword,
      },
      token,
    };
  }

  async register(dto: RegisterDto): Promise<AuthResponseDto> {
    if (!dto.email || !dto.fullName || !dto.password) {
      throw new BadRequestException(
        'Full name, email, and password are required',
      );
    }

    if (dto.password.length < 8) {
      throw new BadRequestException(
        'Password must be at least 8 characters long',
      );
    }

    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (existing) {
      throw new ConflictException('An account with this email already exists');
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(dto.password, salt);

    const user = await this.prisma.user.create({
      data: {
        email,
        passwordHash,
        fullName: dto.fullName.trim(),
        role: UserRole.USER,
        studentId: dto.studentId?.trim() || null,
        affiliation: dto.affiliation?.trim() || 'Attendee',
        isActive: true,
        mustChangePassword: false,
      },
    });

    if (this.mailService?.sendWelcomeEmail) {
      try {
        const mailResult = await this.mailService.sendWelcomeEmail(
          user.email,
          user.fullName,
        );
        if (!mailResult.success) {
          this.logger.warn(
            `Failed to send welcome email to ${user.email}: ${mailResult.error ?? 'Unknown error'}`,
          );
        }
      } catch (err) {
        this.logger.warn(
          `Failed to send welcome email to ${user.email}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    const token = this.generateToken(user.id, user.email, user.role);

    return {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        studentId: user.studentId,
        affiliation: user.affiliation,
        mustChangePassword: false,
      },
      token,
    };
  }

  async getMe(tokenOrAuthHeader: string): Promise<UserSummaryDto> {
    const token = tokenOrAuthHeader.startsWith('Bearer ')
      ? tokenOrAuthHeader.slice(7)
      : tokenOrAuthHeader;

    try {
      const decoded = jwt.verify(token, this.jwtSecret) as {
        sub: string;
        email: string;
        role: UserRole;
      };

      const user = await this.prisma.user.findUnique({
        where: { id: decoded.sub },
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
          studentId: true,
          affiliation: true,
          avatarUrl: true,
          isActive: true,
          mustChangePassword: true,
        },
      });

      if (!user || !user.isActive) {
        throw new UnauthorizedException('User account not found or inactive');
      }

      return {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        studentId: user.studentId,
        affiliation: user.affiliation,
        avatarUrl: user.avatarUrl,
        mustChangePassword: user.mustChangePassword,
      };
    } catch {
      throw new UnauthorizedException(
        'Invalid or expired authentication token',
      );
    }
  }

    async updateAvatar(
    user: UserSummaryDto,
    dto: UpdateAvatarDto,
  ): Promise<{ avatarUrl: string | null }> {
    if (dto.avatarUrl === undefined) {
      throw new BadRequestException(
        'avatarUrl is required (send null to remove the avatar)',
      );
    }

    const avatarUrl = dto.avatarUrl;
    if (avatarUrl !== null) {
      if (typeof avatarUrl !== 'string' || avatarUrl.length > MAX_AVATAR_LENGTH) {
        throw new BadRequestException('Avatar image is too large');
      }
      if (!AVATAR_DATA_URL.test(avatarUrl)) {
        throw new BadRequestException('Avatar must be a PNG, JPEG, or WebP image');
      }
    }

    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: { avatarUrl },
      select: { avatarUrl: true },
    });
    return { avatarUrl: updated.avatarUrl };
  }

  async changePassword(
    user: UserSummaryDto,
    dto: ChangePasswordDto,
  ): Promise<UserSummaryDto> {
    if (!dto.currentPassword || !dto.newPassword) {
      throw new BadRequestException(
        'Current password and new password are required',
      );
    }
    if (dto.newPassword.length < 8) {
      throw new BadRequestException(
        'New password must be at least 8 characters long',
      );
    }

    const account = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: {
        id: true,
        email: true,
        passwordHash: true,
        fullName: true,
        role: true,
        studentId: true,
        affiliation: true,
        avatarUrl: true,
        isActive: true,
      },
    });
    if (!account || !account.isActive) {
      throw new UnauthorizedException('User account not found or inactive');
    }
    if (!(await bcrypt.compare(dto.currentPassword, account.passwordHash))) {
      throw new UnauthorizedException('Current password is incorrect');
    }
    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException(
        'New password must be different from the current password',
      );
    }

    await this.prisma.user.update({
      where: { id: account.id },
      data: {
        passwordHash: await bcrypt.hash(dto.newPassword, 10),
        mustChangePassword: false,
      },
    });

    return {
      id: account.id,
      email: account.email,
      fullName: account.fullName,
      role: account.role,
      studentId: account.studentId,
      affiliation: account.affiliation,
      mustChangePassword: false,
    };
  }

  async getSavedProfiles(user: UserSummaryDto): Promise<SavedProfileDto[]> {
    const profiles = await this.prisma.savedProfile.findMany({
      where: { userId: user.id },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
    return profiles.map((p) => ({
      id: p.id,
      profileName: p.profileName,
      fullName: p.fullName,
      studentId: p.studentId,
      contactNumber: p.contactNumber,
      affiliation: p.affiliation,
      isDefault: p.isDefault,
      createdAt: p.createdAt.toISOString(),
    }));
  }

  async createSavedProfile(
    user: UserSummaryDto,
    dto: CreateSavedProfileDto,
  ): Promise<SavedProfileDto> {
    if (!dto.profileName?.trim() || !dto.fullName?.trim()) {
      throw new BadRequestException('Profile name and full name are required');
    }

    if (dto.isDefault) {
      await this.prisma.savedProfile.updateMany({
        where: { userId: user.id },
        data: { isDefault: false },
      });
    }

    const created = await this.prisma.savedProfile.create({
      data: {
        userId: user.id,
        profileName: dto.profileName.trim(),
        fullName: dto.fullName.trim(),
        studentId: dto.studentId?.trim() || null,
        contactNumber: dto.contactNumber?.trim() || null,
        affiliation: dto.affiliation?.trim() || null,
        isDefault: dto.isDefault ?? false,
      },
    });

    return {
      id: created.id,
      profileName: created.profileName,
      fullName: created.fullName,
      studentId: created.studentId,
      contactNumber: created.contactNumber,
      affiliation: created.affiliation,
      isDefault: created.isDefault,
      createdAt: created.createdAt.toISOString(),
    };
  }

  async deleteSavedProfile(
    user: UserSummaryDto,
    profileId: string,
  ): Promise<void> {
    await this.prisma.savedProfile.deleteMany({
      where: { id: profileId, userId: user.id },
    });
  }

  async forgotPassword(
    dto: ForgotPasswordDto,
  ): Promise<ForgotPasswordResponseDto> {
    const normalizedEmail = dto.email?.trim().toLowerCase();
    if (!normalizedEmail) {
      throw new BadRequestException('Email address is required');
    }

    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (!user || user.deletedAt || !user.isActive) {
      return {
        sent: true,
        resetToken: jwt.sign(
          {
            sub: 'none',
            email: normalizedEmail,
            purpose: 'password-reset',
          },
          this.jwtSecret,
          { expiresIn: '15m' },
        ),
        expiresInMinutes: 15,
      };
    }

    const code = String(randomInt(100000, 1000000));
    const codeDigest = this.hashPasswordResetCode(user.id, code);
    const resetToken = jwt.sign(
      {
        sub: user.id,
        email: user.email.toLowerCase(),
        pwVer: user.passwordHash.slice(-12),
        codeDigest,
        purpose: 'password-reset',
      },
      this.jwtSecret,
      { expiresIn: '15m' },
    );

    if (this.mailService) {
      const mailResult = await this.mailService.sendPasswordResetCode(
        user.email,
        user.fullName,
        code,
      );
      if (!mailResult.success) {
        this.logger.error(
          `Failed to send password reset code to ${user.email}: ${mailResult.error ?? 'Unknown error'}`,
        );
        throw new ServiceUnavailableException(
          'Unable to send password reset email right now. Please try again later.',
        );
      }
    }

    return {
      sent: true,
      resetToken,
      expiresInMinutes: 15,
    };
  }

  async resetPassword(dto: ResetPasswordDto): Promise<void> {
    const normalizedEmail = dto.email?.trim().toLowerCase();
    const code = dto.code?.trim();
    const resetToken = dto.resetToken?.trim();

    if (!normalizedEmail || !code || !resetToken || !dto.newPassword) {
      throw new BadRequestException(
        'Email, verification code, reset token, and new password are required',
      );
    }

    if (dto.newPassword.length < 8) {
      throw new BadRequestException(
        'Password must be at least 8 characters',
      );
    }

    let decoded: {
      sub?: string;
      email?: string;
      pwVer?: string;
      codeDigest?: string;
      purpose?: string;
    };
    try {
      decoded = jwt.verify(resetToken, this.jwtSecret) as typeof decoded;
    } catch {
      throw new BadRequestException(
        'Invalid or expired reset session. Please request a new code.',
      );
    }

    if (
      decoded.purpose !== 'password-reset' ||
      decoded.email !== normalizedEmail ||
      typeof decoded.sub !== 'string' ||
      decoded.sub === 'none' ||
      typeof decoded.codeDigest !== 'string' ||
      typeof decoded.pwVer !== 'string'
    ) {
      throw new BadRequestException('Invalid or expired reset code');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: decoded.sub },
    });

    if (
      !user ||
      user.deletedAt ||
      !user.isActive ||
      user.email.toLowerCase() !== normalizedEmail
    ) {
      throw new BadRequestException('Invalid or expired reset code');
    }

    if (user.passwordHash.slice(-12) !== decoded.pwVer) {
      throw new BadRequestException(
        'This reset code has already been used. Please request a new code.',
      );
    }

    const expectedDigest = this.hashPasswordResetCode(user.id, code);
    const expectedBuf = Buffer.from(expectedDigest, 'hex');
    const actualBuf = Buffer.from(decoded.codeDigest, 'hex');
    if (
      expectedBuf.length !== actualBuf.length ||
      !timingSafeEqual(expectedBuf, actualBuf)
    ) {
      throw new BadRequestException('Invalid or expired reset code');
    }

    const isSamePassword = await bcrypt.compare(
      dto.newPassword,
      user.passwordHash,
    );
    if (isSamePassword) {
      throw new BadRequestException(
        'New password must be different from your current password',
      );
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, 10);
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        mustChangePassword: false,
      },
    });
  }

  private hashPasswordResetCode(userId: string, code: string): string {
    return createHmac('sha256', this.jwtSecret)
      .update(`${userId}:${code}`)
      .digest('hex');
  }

  private generateToken(userId: string, email: string, role: string): string {
    return jwt.sign(
      {
        sub: userId,
        email,
        role,
      },
      this.jwtSecret,
      { expiresIn: '7d' },
    );
  }
}
