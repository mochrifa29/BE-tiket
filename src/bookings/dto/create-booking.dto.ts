import {
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateBookingDto {
  @IsString()
  @IsNotEmpty()
  showtime_id: string;

  @IsArray()
  @ArrayMinSize(1, { message: 'Pilih minimal 1 kursi' })
  @IsString({ each: true })
  seat_ids: string[];

  @IsString()
  @IsNotEmpty()
  customer_name: string;

  @IsEmail()
  customer_email: string;

  @IsOptional()
  @IsString()
  customer_phone?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  admin_fee?: number;
}