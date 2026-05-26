import { IsString, IsOptional, IsNumber, IsObject } from 'class-validator';
import { Type } from 'class-transformer';

export class CollectEventDto {
  @IsString() site_id: string;
  @IsString() session_id: string;
  @IsOptional() @IsString() visitor_id?: string;
  @IsString() event: string;
  @IsString() url: string;
  @IsString() path: string;
  @IsOptional() @IsString() referrer?: string;
  @IsOptional() @IsNumber() @Type(() => Number) screen_w?: number;
  @IsOptional() @IsNumber() @Type(() => Number) screen_h?: number;
  @IsOptional() @IsString() utm_source?: string;
  @IsOptional() @IsString() utm_medium?: string;
  @IsOptional() @IsString() utm_campaign?: string;
  @IsOptional() @IsObject() props?: Record<string, string>;
  @IsOptional() @IsNumber() @Type(() => Number) lcp?: number;
  @IsOptional() @IsNumber() @Type(() => Number) fid?: number;
  @IsOptional() @IsNumber() @Type(() => Number) cls?: number;
  @IsOptional() @IsNumber() @Type(() => Number) ttfb?: number;
  @IsOptional() @IsNumber() timestamp?: number;
}
