import { Body, Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { UserSummaryDto } from '../auth/auth.service.js';
import {
  AdminUsersService,
  type AdminUserDetailDto,
  type AdminUserListItemDto,
  type UpdateAdminUserDto,
} from './admin-users.service.js';

@Controller('admin/users')
@UseGuards(JwtAuthGuard)
export class AdminUsersController {
  constructor(private readonly adminUsersService: AdminUsersService) {}

  @Get()
  async list(
    @CurrentUser() user: UserSummaryDto,
  ): Promise<{ success: boolean; data: AdminUserListItemDto[] }> {
    return { success: true, data: await this.adminUsersService.list(user) };
  }

  @Get(':id')
  async findOne(
    @CurrentUser() user: UserSummaryDto,
    @Param('id') id: string,
  ): Promise<{ success: boolean; data: AdminUserDetailDto }> {
    return { success: true, data: await this.adminUsersService.findOne(user, id) };
  }

  @Patch(':id')
  async update(
    @CurrentUser() user: UserSummaryDto,
    @Param('id') id: string,
    @Body() dto: UpdateAdminUserDto,
  ): Promise<{ success: boolean; data: AdminUserDetailDto }> {
    return { success: true, data: await this.adminUsersService.update(user, id, dto) };
  }
}
