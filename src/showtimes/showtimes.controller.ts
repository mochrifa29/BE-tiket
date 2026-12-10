import { Controller, Get, Param } from '@nestjs/common';
import { ShowtimesService } from './showtimes.service.js';

@Controller('showtimes')
export class ShowtimesController {
  constructor(private readonly showtimesService: ShowtimesService) {}

  // GET /showtimes/:id/seats
  @Get(':id/seats')
  getSeats(@Param('id') id: string) {
    return this.showtimesService.getSeats(id);
  }

  // GET /showtimes/:id
  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.showtimesService.findOne(id);
  }
}