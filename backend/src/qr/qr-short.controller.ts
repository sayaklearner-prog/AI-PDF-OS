import { Controller, Get, Param, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { QrController } from './qr.controller';

/**
 * Ultra-short QR gateway route (/q/:token) so QR codes encode fewer characters
 * and produce larger, faster-scanning modules on every phone camera.
 */
@Controller('q')
export class QrShortController {
  constructor(private readonly qrController: QrController) {}

  @Get(':token')
  async openShortQr(
    @Param('token') token: string,
    @Query('access') accessToken: string,
    @Query('mode') mode: string,
    @Query('download') download: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    return this.qrController.redirectGateway(token, accessToken, mode, download, req, res);
  }
}
