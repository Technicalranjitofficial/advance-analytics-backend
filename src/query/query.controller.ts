import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { JwtGuard } from '../auth/guards/jwt.guard';
import { QueryService } from './query.service';

@Controller('query')
@UseGuards(JwtGuard)
export class QueryController {
  constructor(private readonly query: QueryService) {}

  @Get('overview')
  overview(
    @Query('siteId') siteId: string,
    @Query('from') from: string,
    @Query('to') to: string,
  ) {
    return this.query.getOverview(siteId, from, to);
  }

  @Get('pages')
  pages(
    @Query('siteId') siteId: string,
    @Query('from') from: string,
    @Query('to') to: string,
  ) {
    return this.query.getTopPages(siteId, from, to);
  }

  @Get('sources')
  sources(
    @Query('siteId') siteId: string,
    @Query('from') from: string,
    @Query('to') to: string,
  ) {
    return this.query.getSources(siteId, from, to);
  }

  @Get('devices')
  devices(
    @Query('siteId') siteId: string,
    @Query('from') from: string,
    @Query('to') to: string,
  ) {
    return this.query.getDevices(siteId, from, to);
  }

  @Get('events')
  events(
    @Query('siteId') siteId: string,
    @Query('from') from: string,
    @Query('to') to: string,
  ) {
    return this.query.getCustomEvents(siteId, from, to);
  }

  @Get('vitals')
  vitals(
    @Query('siteId') siteId: string,
    @Query('from') from: string,
    @Query('to') to: string,
  ) {
    return this.query.getWebVitals(siteId, from, to);
  }

  @Get('realtime')
  realtime(@Query('siteId') siteId: string) {
    return this.query.getRealtime(siteId);
  }
}
