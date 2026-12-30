import {
  Controller,
  Post,
  Body,
  UploadedFiles,
  UseInterceptors,
  Res,
  Req,
  Get,
  Patch,
  Delete,
  Param,
  Query,
  BadRequestException,
  NotFoundException,
  UseGuards,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { DocumentsService, OrganizePageOp } from './documents.service';
import { QrService } from '../qr/qr.service';
import { AuthGuard } from '../auth/auth.guard';
import type { AuthenticatedRequest } from '../auth/auth.guard';
import type { Request, Response } from 'express';

const UPLOAD_LIMITS = { limits: { fileSize: 50 * 1024 * 1024 } }; // 50 MB max

@UseGuards(AuthGuard)
@Controller('documents')
export class DocumentsController {
  constructor(
    private readonly documentsService: DocumentsService,
    private readonly qrService: QrService,
  ) {}

  @Get()
  async listDocuments(@Req() req: AuthenticatedRequest) {
    return this.documentsService.listDocuments(req.user.id);
  }

  @Post('upload')
  @UseInterceptors(FilesInterceptor('files', 1, UPLOAD_LIMITS))
  async uploadFile(
    @UploadedFiles() files: Express.Multer.File[],
    @Req() req: AuthenticatedRequest,
    @Body('title') title?: string,
    @Body('docId') docId?: string,
  ) {
    if (!files || files.length === 0) {
      throw new BadRequestException('A PDF file must be provided.');
    }
    return this.documentsService.createAndStoreDocument(
      files[0].buffer,
      files[0].originalname,
      title,
      docId,
      req.user.id,
    );
  }

  @Post('merge')
  @UseInterceptors(FilesInterceptor('files', 20, UPLOAD_LIMITS))
  async mergeFiles(
    @UploadedFiles() files: Express.Multer.File[],
    @Res() res: Response,
  ) {
    if (!files || files.length < 2) {
      return res.status(400).json({ error: 'At least 2 PDF files must be provided for merging.' });
    }
    const buffers = files.map((file) => file.buffer);
    const mergedBuffer = await this.documentsService.mergeDocuments(buffers);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="merged.pdf"');
    return res.send(mergedBuffer);
  }

  @Post('split')
  @UseInterceptors(FilesInterceptor('files', 1, UPLOAD_LIMITS))
  async splitFile(
    @UploadedFiles() files: Express.Multer.File[],
    @Body('ranges') rangesStr: string,
    @Res() res: Response,
  ) {
    if (!files || files.length === 0) {
      return res.status(400).json({ error: 'A PDF file must be provided for splitting.' });
    }
    const splitBuffer = await this.documentsService.splitDocument(files[0].buffer, rangesStr || '1');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="split.pdf"');
    return res.send(splitBuffer);
  }

  @Post('compress')
  @UseInterceptors(FilesInterceptor('files', 1, UPLOAD_LIMITS))
  async compressFile(
    @UploadedFiles() files: Express.Multer.File[],
    @Body('quality') quality: 'low' | 'medium' | 'high' | 'extreme',
    @Res() res: Response,
  ) {
    if (!files || files.length === 0) {
      return res.status(400).json({ error: 'A PDF file must be provided for compression.' });
    }
    const mode = quality || 'medium';
    const result = await this.documentsService.compressDocument(files[0].buffer, mode);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('X-Original-Size', result.originalSize.toString());
    res.setHeader('X-Compressed-Size', result.compressedSize.toString());
    res.setHeader('X-Compression-Ratio', result.ratio.toFixed(4));
    res.setHeader('Content-Disposition', `attachment; filename="compressed_${mode}.pdf"`);
    return res.send(result.buffer);
  }

  @Post('watermark')
  @UseInterceptors(FilesInterceptor('files', 1, UPLOAD_LIMITS))
  async watermarkFile(
    @UploadedFiles() files: Express.Multer.File[],
    @Body('text') text: string,
    @Body('opacity') opacityStr: string,
    @Body('fontSize') fontSizeStr: string,
    @Body('color') color: string,
    @Body('rotation') rotationStr: string,
    @Body('position') position: 'center' | 'top' | 'bottom' | 'tiled',
    @Res() res: Response,
  ) {
    if (!files || files.length === 0) {
      return res.status(400).json({ error: 'A PDF file must be provided.' });
    }
    const watermarkedBuffer = await this.documentsService.addWatermark(files[0].buffer, {
      text: text || 'CONFIDENTIAL',
      opacity: opacityStr ? parseFloat(opacityStr) : 0.22,
      fontSize: fontSizeStr ? parseInt(fontSizeStr, 10) : 48,
      color: color || '#64748b',
      rotation: rotationStr !== undefined ? parseFloat(rotationStr) : 45,
      position: position || 'center',
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="watermarked.pdf"');
    return res.send(watermarkedBuffer);
  }

  @Post('images-to-pdf')
  @UseInterceptors(FilesInterceptor('files', 30, UPLOAD_LIMITS))
  async imagesToPdf(
    @UploadedFiles() files: Express.Multer.File[],
    @Body('pageMode') pageMode: 'a4' | 'fit',
    @Res() res: Response,
  ) {
    const pdfBuffer = await this.documentsService.imagesToPdf(files, pageMode || 'a4');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="images_converted.pdf"');
    return res.send(pdfBuffer);
  }

  @Post('organize')
  @UseInterceptors(FilesInterceptor('files', 1, UPLOAD_LIMITS))
  async organizePages(
    @UploadedFiles() files: Express.Multer.File[],
    @Body('operations') opsJson: string,
    @Res() res: Response,
  ) {
    if (!files || files.length === 0) {
      return res.status(400).json({ error: 'A PDF file must be provided.' });
    }
    let ops: OrganizePageOp[];
    try {
      ops = JSON.parse(opsJson || '[]');
    } catch {
      throw new BadRequestException('Invalid operations JSON.');
    }
    const out = await this.documentsService.organizePages(files[0].buffer, ops);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="organized.pdf"');
    return res.send(out);
  }

  @Post('publish')
  @UseInterceptors(FilesInterceptor('files', 1, UPLOAD_LIMITS))
  async publishFile(
    @UploadedFiles() files: Express.Multer.File[],
    @Body('label') label: string,
    @Body('expiresAt') expiresAt: string,
    @Body('password') password: string,
    @Body('fgColor') fgColor: string,
    @Body('bgColor') bgColor: string,
    @Body('errorLevel') errorLevel: 'L' | 'M' | 'Q' | 'H',
    @Body('baseUrl') baseUrl: string,
    @Body('docId') existingDocId: string,
    @Req() req: AuthenticatedRequest,
    @Res() res: Response,
  ) {
    if (!files || files.length === 0) {
      return res.status(400).json({ error: 'A PDF file must be provided.' });
    }

    try {
      const doc = await this.documentsService.createAndStoreDocument(
        files[0].buffer,
        files[0].originalname,
        label?.trim() ? undefined : files[0].originalname,
        existingDocId || undefined,
        req.user.id,
      );

      const campaign = await this.qrService.createCampaign(
        {
          documentId: doc.id,
          label: label?.trim() || doc.title,
          expiresAt: expiresAt || null,
          password: password || null,
          fgColor,
          bgColor,
          errorLevel,
          baseUrl: baseUrl || null,
        },
        req,
        req.user.id,
      );

      return res.json({
        docId: doc.id,
        document: doc,
        token: campaign.token,
        label: campaign.label,
        qrCodeDataUrl: campaign.qrCodeDataUrl,
        svgMarkup: (campaign as any).svgMarkup,
        redirectUrl: campaign.redirectUrl,
        scanUrl: campaign.scanUrl,
        campaign,
      });
    } catch (error: any) {
      return res.status(500).json({ error: `Cloud publishing failed: ${error.message}` });
    }
  }

  @Post(':id/stamp-qr')
  async stampQrOnDocument(
    @Param('id') id: string,
    @Body()
    body: {
      token?: string;
      pageMode?: 'first' | 'last' | 'all';
      corner?: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';
      size?: number;
      caption?: string;
      baseUrl?: string;
    },
    @Req() req: AuthenticatedRequest,
    @Res() res: Response,
  ) {
    const doc = await this.documentsService.getDocument(id, req.user.id);
    const pdfBuffer = await this.documentsService.getFileBuffer(id);

    let qrUrl: string;
    let fgColor = '#0f172a';
    let bgColor = '#ffffff';
    let errorLevel: 'L' | 'M' | 'Q' | 'H' = 'M';

    if (body.token) {
      const campaign = await this.qrService.getCampaignByToken(body.token);
      if (campaign && campaign.document.ownerId === req.user.id) {
        const base = this.qrService.resolveBaseUrl(req, body.baseUrl);
        qrUrl = this.qrService.getCampaignScanUrl(campaign.qrToken, campaign.redirectUrl, base);
        fgColor = campaign.fgColor;
        bgColor = campaign.bgColor;
        errorLevel = (campaign.errorLevel as 'L' | 'M' | 'Q' | 'H') || 'M';
      } else {
        const base = this.qrService.resolveBaseUrl(req, body.baseUrl);
        qrUrl = `${base}/q/${body.token}`;
      }
    } else {
      const campaign = await this.qrService.createCampaign(
        { documentId: id, label: doc.title, baseUrl: body.baseUrl || null },
        req,
        req.user.id,
      );
      qrUrl = campaign.scanUrl;
    }

    const qrPngBuffer = await this.qrService.generateQrPngBuffer(qrUrl, {
      fgColor,
      bgColor,
      errorLevel,
      width: 512,
      margin: 2,
    });

    const stamped = await this.documentsService.stampQrOnPdf(pdfBuffer, {
      qrPngBuffer,
      pageMode: body.pageMode || 'first',
      corner: body.corner || 'bottom-right',
      size: body.size || 90,
      caption: body.caption !== undefined ? body.caption : 'Scan to view PDF',
    });

    const safeName = (doc.title || 'document').replace(/\.pdf$/i, '').replace(/[^a-zA-Z0-9_-]/g, '_');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}_with_qr.pdf"`);
    return res.send(stamped);
  }

  @Get(':id')
  async getDocument(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.documentsService.getDocument(id, req.user.id);
  }

  @Patch(':id')
  async updateDocument(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: { title?: string; isStarred?: boolean },
  ) {
    return this.documentsService.updateDocument(id, body, req.user.id);
  }

  @Delete(':id')
  async deleteDocument(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.documentsService.deleteDocument(id, req.user.id);
  }

  @Get(':id/view')
  async viewFile(
    @Param('id') id: string,
    @Query('download') download: string,
    @Req() req: AuthenticatedRequest,
    @Res() res: Response,
  ) {
    try {
      const doc = await this.documentsService.getDocument(id, req.user.id);
      const buffer = await this.documentsService.getFileBuffer(id);
      return this.documentsService.sendPdfWithRanges(
        req,
        res,
        buffer,
        doc.title || `${id}.pdf`,
        download === '1',
      );
    } catch (err) {
      if (err instanceof NotFoundException) {
        return res.status(404).json({ error: 'Document not found.' });
      }
      return res.status(404).json({ error: 'Document not found.' });
    }
  }
}
