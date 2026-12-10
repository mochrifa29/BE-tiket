import { BadRequestException,
  Injectable,
  NotFoundException, } from '@nestjs/common';
import { CreateMovieDto } from './dto/create-movie.dto.js';
import { UpdateMovieDto } from './dto/update-movie.dto.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class MoviesService {
  constructor(private prisma: PrismaService) {}

  private parseBigIntId(rawId: string | number, label = 'id'): bigint {
    const str = String(rawId);
    if (!/^\d+$/.test(str)) {
      throw new BadRequestException(`Parameter ${label} tidak valid`);
    }
    return BigInt(str);
  }

  private mapMovie(movie: {
    id: bigint;
    title: string;
    durationMinutes: number;
    ageRating: string;
    synopsis: string | null;
    posterUrl: string | null;
    isActive: boolean;
    createdAt: Date;
  }) {
    return {
      id: movie.id.toString(),
      title: movie.title,
      durationMinutes: movie.durationMinutes,
      ageRating: movie.ageRating,
      synopsis: movie.synopsis,
      posterUrl: movie.posterUrl,
      isActive: movie.isActive,
      createdAt: movie.createdAt,
    };
  }




  async create(createMovieDto: CreateMovieDto) {
   const created = await this.prisma.movie.create({
      data: {
        title: createMovieDto.title,
        durationMinutes: createMovieDto.durationMinutes,
        ageRating: createMovieDto.ageRating,
        synopsis: createMovieDto.synopsis ?? null,
        posterUrl: createMovieDto.posterUrl ?? null,
        isActive: createMovieDto.isActive ?? true,
      },
    });

    return this.mapMovie(created);
  }

  async findAll() {
    const movies = await this.prisma.movie.findMany({
      where: { isActive: true },
      orderBy: { createdAt: 'desc' },
    });

    return movies.map((movie) => this.mapMovie(movie));
  }

  async findOne(rawId: string | number) {
    const id = this.parseBigIntId(rawId, 'movie id');

    const movie = await this.prisma.movie.findUnique({
      where: { id },
    });

    if (!movie || !movie.isActive) {
      throw new NotFoundException(`Film dengan id ${rawId} tidak ditemukan`);
    }

    return this.mapMovie(movie);
  }

  async findShowtimes(rawId: string | number, date?: string) {
    const movieId = this.parseBigIntId(rawId, 'movie id');

    const movie = await this.prisma.movie.findUnique({
      where: { id: movieId },
      select: { id: true, title: true, isActive: true },
    });

    if (!movie || !movie.isActive) {
      throw new NotFoundException(`Film dengan id ${rawId} tidak ditemukan`);
    }

    const whereClause: {
      movieId: bigint;
      showDate?: Date;
    } = { movieId };

    if (date) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        throw new BadRequestException('Format tanggal harus YYYY-MM-DD');
      }
      const parsedDate = new Date(`${date}T00:00:00.000Z`);
      if (Number.isNaN(parsedDate.getTime())) {
        throw new BadRequestException('Tanggal tidak valid');
      }
      whereClause.showDate = parsedDate;
    }

    const showtimes = await this.prisma.showtime.findMany({
      where: whereClause,
      include: {
        studio: {
          select: {
            id: true,
            name: true,
            totalSeats: true,
          },
        },
      },
      orderBy: [{ showDate: 'asc' }, { startTime: 'asc' }],
    });

    return {
      movie: {
        id: movie.id.toString(),
        title: movie.title,
      },
      showtimes: showtimes.map((st) => ({
        id: st.id.toString(),
        movieId: st.movieId.toString(),
        studioId: st.studioId.toString(),
        showDate: st.showDate.toISOString().slice(0, 10),
        startTime: st.startTime.toISOString().slice(11, 19),
        basePrice: Number(st.basePrice),
        studio: {
          id: st.studio.id.toString(),
          name: st.studio.name,
          totalSeats: st.studio.totalSeats,
        },
      })),
    };
  }

  async update(rawId: string | number, updateMovieDto: UpdateMovieDto) {
    const id = this.parseBigIntId(rawId, 'movie id');

    const existing = await this.prisma.movie.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Film dengan id ${rawId} tidak ditemukan`);
    }

    const updated = await this.prisma.movie.update({
      where: { id },
      data: {
        ...(updateMovieDto.title !== undefined && { title: updateMovieDto.title }),
        ...(updateMovieDto.durationMinutes !== undefined && {
          durationMinutes: updateMovieDto.durationMinutes,
        }),
        ...(updateMovieDto.ageRating !== undefined && {
          ageRating: updateMovieDto.ageRating,
        }),
        ...(updateMovieDto.synopsis !== undefined && {
          synopsis: updateMovieDto.synopsis,
        }),
        ...(updateMovieDto.posterUrl !== undefined && {
          posterUrl: updateMovieDto.posterUrl,
        }),
        ...(updateMovieDto.isActive !== undefined && {
          isActive: updateMovieDto.isActive,
        }),
      },
    });

    return this.mapMovie(updated);
  }

  async remove(rawId: string | number) {
    const id = this.parseBigIntId(rawId, 'movie id');

    const existing = await this.prisma.movie.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Film dengan id ${rawId} tidak ditemukan`);
    }

    // Soft delete dengan menonaktifkan film agar riwayat jadwal & booking aman
    const deactivated = await this.prisma.movie.update({
      where: { id },
      data: { isActive: false },
    });

    return {
      message: 'Film berhasil dinonaktifkan',
      movie: this.mapMovie(deactivated),
    };
  }
}
