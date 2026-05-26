import { Controller, Get, Post, Delete, Param, Body, UseGuards } from '@nestjs/common';
import { JwtGuard } from '../auth/guards/jwt.guard';
import { SitesService } from './sites.service';
import { IsString, MinLength } from 'class-validator';

class CreateSiteDto {
  @IsString() @MinLength(1) name: string;
  @IsString() @MinLength(1) domain: string;
}

@Controller('sites')
@UseGuards(JwtGuard)
export class SitesController {
  constructor(private readonly sites: SitesService) {}

  @Get()
  list() {
    return this.sites.getAll();
  }

  @Post()
  async create(@Body() body: CreateSiteDto) {
    const site = await this.sites.create(body.name, body.domain);
    const embedCode = `<script async src="${process.env.FRONTEND_URL?.replace('4200', '4100') || 'http://localhost:4100'}/t.js" data-site-id="${site.api_key}"></script>`;
    return { site, embedCode };
  }

  @Delete(':id')
  async remove(@Param('id') id: string) {
    await this.sites.delete(id);
    return { ok: true };
  }
}
