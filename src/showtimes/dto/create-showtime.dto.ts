import {
  IsDateString,
  IsNotEmpty,
  IsNumber,
  IsString,
  Matches,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateShowtimeDto {
  // ID dikirim sebagai string/angka lalu diparse ke BigInt di service
  @IsString()
  @IsNotEmpty()
  movieId: string;

  @IsString()
  @IsNotEmpty()
  studioId: string;

  // Format tanggal YYYY-MM-DD
  @IsDateString()
  showDate: string;

  // Format jam HH:mm atau HH:mm:ss
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, {
    message: 'startTime harus berformat HH:mm atau HH:mm:ss',
  })
  startTime: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  basePrice: number;
}