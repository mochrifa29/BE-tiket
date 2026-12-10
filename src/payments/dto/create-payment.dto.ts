import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreatePaymentDto {
  @IsString()
  @IsNotEmpty()
  booking_id: string;

  @IsString()
  @IsNotEmpty()
  payment_method: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  payment_reference?: string;
}