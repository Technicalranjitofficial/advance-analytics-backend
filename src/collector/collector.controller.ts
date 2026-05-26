import { Controller, Post, Body, Req, Res, HttpCode, Options } from '@nestjs/common';
import { Request, Response } from 'express';
import { CollectorService } from './collector.service';
import { CollectEventDto } from './dto/collect-event.dto';

@Controller('collect')
export class CollectorController {
  constructor(private readonly collector: CollectorService) {}

  // Handle preflight for cross-origin tracker script
  @Options()
  @HttpCode(204)
  preflight(@Res() res: Response) {
    res.set({
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    res.end();
  }

  @Post()
  @HttpCode(202)
  async collect(@Body() body: CollectEventDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    res.set('Access-Control-Allow-Origin', '*');
    // Fire-and-forget — tracker doesn't need to wait for processing
    this.collector.collect(body, req).catch(() => {});
    return { ok: true };
  }
}
