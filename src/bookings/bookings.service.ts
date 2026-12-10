import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateBookingDto } from './dto/create-booking.dto.js';

@Injectable()
export class BookingsService {
  private readonly holdDurationMinutes = 15;

  constructor(private readonly prisma: PrismaService) {}

  private parseBigIntId(rawId: string, label = 'id'): bigint {
    if (!/^\d+$/.test(rawId)) {
      throw new BadRequestException(`Parameter ${label} tidak valid`);
    }
    return BigInt(rawId);
  }

  private generateBookingCode(): string {
    const randomPart = Math.random().toString(36).substring(2, 7).toUpperCase();
    return `TIX-${Date.now().toString().slice(-6)}-${randomPart}`;
  }

  async create(dto: CreateBookingDto) {
    const showtimeId = this.parseBigIntId(dto.showtime_id, 'showtime_id');
    const seatIds = dto.seat_ids.map((id) => this.parseBigIntId(id, 'seat_id'));

    const uniqueSeatIds = Array.from(
      new Set(seatIds.map((id) => id.toString())),
    ).map((id) => BigInt(id));

    if (uniqueSeatIds.length !== seatIds.length) {
      throw new BadRequestException(
        'Terdapat seat_id yang ganda dalam satu pemesanan',
      );
    }

    const now = new Date();
    const expiresAt = new Date(
      now.getTime() + this.holdDurationMinutes * 60 * 1000,
    );

    return this.prisma.$transaction(
      async (tx) => {
        const showtime = await tx.showtime.findUnique({
          where: { id: showtimeId },
        });

        if (!showtime) {
          throw new NotFoundException(
            `Jadwal tayang ${dto.showtime_id} tidak ditemukan`,
          );
        }

        const seats = await tx.seat.findMany({
          where: {
            id: { in: uniqueSeatIds },
            studioId: showtime.studioId,
          },
        });

        if (seats.length !== uniqueSeatIds.length) {
          throw new BadRequestException(
            'Satu atau lebih kursi tidak ditemukan atau bukan milik studio jadwal ini',
          );
        }

        const existingBookingSeats = await tx.bookingSeat.findMany({
          where: {
            showtimeId: showtimeId,
            seatId: { in: uniqueSeatIds },
            booking: {
              status: { in: ['PENDING_VERIFICATION', 'PAID'] },
            },
          },
          include: {
            booking: {
              select: {
                status: true,
                expiresAt: true,
              },
            },
            seat: {
              select: {
                id: true,
                rowLabel: true,
                seatNumber: true,
                seatCode: true,
              },
            },
          },
        });

        const conflictingSeats = existingBookingSeats
          .filter((item) => {
            const status = String(item.booking.status).toUpperCase();
            if (status === 'PAID') return true;
            if (status === 'PENDING_VERIFICATION') {
              return (
                !item.booking.expiresAt ||
                new Date(item.booking.expiresAt) > now
              );
            }
            return false;
          })
          .map(
            (item) =>
              item.seat.seatCode ||
              `${item.seat.rowLabel}${item.seat.seatNumber}`,
          );

        if (conflictingSeats.length > 0) {
          throw new ConflictException(
            `Kursi sudah terisi atau sedang dikunci: ${conflictingSeats.join(', ')}`,
          );
        }

        const totalSeats = uniqueSeatIds.length;
        const unitPrice = Number(showtime.basePrice);
        const subtotalAmount = unitPrice * totalSeats;
        const adminFee = dto.admin_fee ?? 0;
        const totalAmount = subtotalAmount + adminFee;
        const bookingCode = this.generateBookingCode();

        const booking = await tx.booking.create({
          data: {
            bookingCode: bookingCode,
            showtimeId: showtimeId,
            customerName: dto.customer_name,
            customerEmail: dto.customer_email,
            customerPhone: dto.customer_phone ?? null,
            totalSeats: totalSeats,
            subtotalAmount: subtotalAmount,
            adminFee: adminFee,
            totalAmount: totalAmount,
            status: 'PENDING_VERIFICATION',
            expiresAt: expiresAt,
            bookingSeats: {
              create: uniqueSeatIds.map((seatId) => ({
                showtimeId: showtimeId,
                seatId: seatId,
                price: unitPrice,
              })),
            },
          },
          include: {
            bookingSeats: {
              include: {
                seat: true,
              },
            },
          },
        });

        return {
          id: booking.id.toString(),
          booking_code: booking.bookingCode,
          showtime_id: booking.showtimeId.toString(),
          customer_name: booking.customerName,
          customer_email: booking.customerEmail,
          customer_phone: booking.customerPhone,
          status: booking.status,
          total_seats: booking.totalSeats,
          subtotal_amount: Number(booking.subtotalAmount),
          admin_fee: Number(booking.adminFee),
          total_amount: Number(booking.totalAmount),
          expires_at: booking.expiresAt,
          seats: booking.bookingSeats.map((bs) => ({
            seat_id: bs.seatId.toString(),
            seat_code:
              bs.seat.seatCode || `${bs.seat.rowLabel}${bs.seat.seatNumber}`,
            row_label: bs.seat.rowLabel,
            seat_number: bs.seat.seatNumber,
          })),
        };
      },
      {
        isolationLevel: 'Serializable',
      },
    );
  }

  async findOne(rawId: string) {
    const id = this.parseBigIntId(rawId, 'booking id');

    const booking = await this.prisma.booking.findUnique({
      where: { id },
      include: {
        showtime: {
          include: {
            movie: true,
            studio: true,
          },
        },
        bookingSeats: {
          include: {
            seat: true,
          },
        },
      },
    });

    if (!booking) {
      throw new NotFoundException(`Booking dengan id ${rawId} tidak ditemukan`);
    }

    return {
      id: booking.id.toString(),
      booking_code: booking.bookingCode,
      showtime_id: booking.showtimeId.toString(),
      customer_name: booking.customerName,
      customer_email: booking.customerEmail,
      customer_phone: booking.customerPhone,
      status: booking.status,
      total_seats: booking.totalSeats,
      subtotal_amount: Number(booking.subtotalAmount),
      admin_fee: Number(booking.adminFee),
      total_amount: Number(booking.totalAmount),
      expires_at: booking.expiresAt,
      created_at: booking.createdAt,
      seats: booking.bookingSeats.map((bs) => ({
        seat_id: bs.seatId.toString(),
        seat_code:
          bs.seat.seatCode || `${bs.seat.rowLabel}${bs.seat.seatNumber}`,
        row_label: bs.seat.rowLabel,
        seat_number: bs.seat.seatNumber,
      })),
    };
  }
}