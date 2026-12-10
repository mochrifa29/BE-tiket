import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreatePaymentDto } from './dto/create-payment.dto.js';

@Injectable()
export class PaymentsService {
  constructor(private readonly prisma: PrismaService) {}

  private parseBigIntId(rawId: string, label = 'id'): bigint {
    if (!/^\d+$/.test(rawId)) {
      throw new BadRequestException(`Parameter ${label} tidak valid`);
    }
    return BigInt(rawId);
  }

  private generatePaymentReference(): string {
    const randomPart = Math.random().toString(36).substring(2, 7).toUpperCase();
    return `PAY-${Date.now().toString().slice(-6)}-${randomPart}`;
  }

  async create(dto: CreatePaymentDto) {
    const bookingId = this.parseBigIntId(dto.booking_id, 'booking_id');
    const now = new Date();
    const paymentReference =
      dto.payment_reference?.trim() || this.generatePaymentReference();

    return this.prisma.$transaction(
      async (tx) => {
        const booking = await tx.booking.findUnique({
          where: { id: bookingId },
        });

        if (!booking) {
          throw new NotFoundException(
            `Booking dengan id ${dto.booking_id} tidak ditemukan`,
          );
        }

        const bookingStatus = String(booking.status).toUpperCase();

        if (bookingStatus === 'PAID') {
          throw new ConflictException('Booking ini sudah dibayar lunas');
        }

        if (bookingStatus === 'CANCELLED' || bookingStatus === 'EXPIRED') {
          throw new BadRequestException(
            `Booking dengan status ${bookingStatus} tidak dapat diproses pembayarannya`,
          );
        }

        if (booking.expiresAt && new Date(booking.expiresAt) <= now) {
          throw new BadRequestException(
            'Waktu pembayaran booking sudah habis (expired)',
          );
        }

        const payment = await tx.payment.create({
          data: {
            bookingId: booking.id,
            paymentReference,
            paymentMethod: dto.payment_method as never,
            amount: booking.totalAmount,
            status: 'SUCCESS' as never,
            paidAt: now,
          },
        });

        const updatedBooking = await tx.booking.update({
          where: { id: booking.id },
          data: {
            status: 'PAID',
            verifiedAt: now,
          },
        });

        return {
          id: payment.id.toString(),
          booking_id: payment.bookingId.toString(),
          booking_code: updatedBooking.bookingCode,
          payment_reference: payment.paymentReference,
          payment_method: payment.paymentMethod,
          amount: Number(payment.amount),
          payment_status: payment.status,
          booking_status: updatedBooking.status,
          paid_at: payment.paidAt,
          created_at: payment.createdAt,
        };
      },
      {
        isolationLevel: 'Serializable',
      },
    );
  }
}