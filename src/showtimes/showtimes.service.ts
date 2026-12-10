import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class ShowtimesService {
  constructor(private readonly prisma: PrismaService) {}

  private parseBigIntId(rawId: string, label = 'id'): bigint {
    if (!/^\d+$/.test(rawId)) {
      throw new BadRequestException(`Parameter ${label} tidak valid`);
    }
    return BigInt(rawId);
  }

  private formatShowtime(showtime: {
    id: bigint;
    movieId: bigint;
    studioId: bigint;
    showDate: Date;
    startTime: Date;
    basePrice: unknown;
    movie?: {
      id: bigint;
      title: string;
      durationMinutes: number;
      ageRating: string;
      posterUrl: string | null;
    };
    studio?: {
      id: bigint;
      name: string;
      totalSeats: number;
    };
  }) {
    return {
      id: showtime.id.toString(),
      movieId: showtime.movieId.toString(),
      studioId: showtime.studioId.toString(),
      showDate: showtime.showDate.toISOString().slice(0, 10),
      startTime: showtime.startTime.toISOString().slice(11, 19),
      basePrice: Number(showtime.basePrice),
      ...(showtime.movie && {
        movie: {
          id: showtime.movie.id.toString(),
          title: showtime.movie.title,
          durationMinutes: showtime.movie.durationMinutes,
          ageRating: showtime.movie.ageRating,
          posterUrl: showtime.movie.posterUrl,
        },
      }),
      ...(showtime.studio && {
        studio: {
          id: showtime.studio.id.toString(),
          name: showtime.studio.name,
          totalSeats: showtime.studio.totalSeats,
        },
      }),
    };
  }

  async findOne(rawId: string) {
    const id = this.parseBigIntId(rawId, 'showtime id');

    const showtime = await this.prisma.showtime.findUnique({
      where: { id },
      include: {
        movie: {
          select: {
            id: true,
            title: true,
            durationMinutes: true,
            ageRating: true,
            posterUrl: true,
          },
        },
        studio: {
          select: {
            id: true,
            name: true,
            totalSeats: true,
          },
        },
      },
    });

    if (!showtime) {
      throw new NotFoundException(`Jadwal tayang dengan id ${rawId} tidak ditemukan`);
    }

    return this.formatShowtime(showtime);
  }

  async getSeats(rawId: string) {
    const showtimeId = this.parseBigIntId(rawId, 'showtime id');
    const now = new Date();

    const showtime = await this.prisma.showtime.findUnique({
      where: { id: showtimeId },
      include: {
        studio: {
          select: {
            id: true,
            name: true,
            totalSeats: true,
            seats: {
              orderBy: [{ rowLabel: 'asc' }, { seatNumber: 'asc' }],
            },
          },
        },
        bookingSeats: {
          include: {
            booking: {
              select: {
                id: true,
                status: true,
                expiresAt: true,
              },
            },
          },
        },
      },
    });

    if (!showtime) {
      throw new NotFoundException(`Jadwal tayang dengan id ${rawId} tidak ditemukan`);
    }

    // Kumpulkan seatId yang sedang dikunci (PENDING belum expired) atau sudah PAID/CONFIRMED
    const occupiedSeatIds = new Set<string>();

    for (const bs of showtime.bookingSeats) {
      const status = String(bs.booking.status).toUpperCase();
      const isCancelledOrExpiredStatus =
        status === 'CANCELLED' || status === 'EXPIRED' || status === 'FAILED';
      const isPendingExpired =
        status === 'PENDING' &&
        bs.booking.expiresAt !== null &&
        new Date(bs.booking.expiresAt) <= now;

      if (!isCancelledOrExpiredStatus && !isPendingExpired) {
        occupiedSeatIds.add(bs.seatId.toString());
      }
    }

    const seats = showtime.studio.seats.map((seat) => {
      const seatIdStr = seat.id.toString();
      const isOccupied = occupiedSeatIds.has(seatIdStr);

      return {
        id: seatIdStr,
        rowLabel: seat.rowLabel,
        seatNumber: seat.seatNumber,
        seatCode: `${seat.rowLabel}${seat.seatNumber}`,
        isAvailable: !isOccupied,
        status: isOccupied ? 'OCCUPIED' : 'AVAILABLE',
      };
    });

    return {
      showtime: this.formatShowtime(showtime),
      summary: {
        totalSeats: seats.length,
        availableSeats: seats.filter((s) => s.isAvailable).length,
        occupiedSeats: seats.filter((s) => !s.isAvailable).length,
      },
      seats,
    };
  }
}