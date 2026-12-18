import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/roles.decorator';
import { LocationService } from './location.service';

@ApiTags('Location')
@Controller('location')
export class LocationController {
  constructor(private readonly locationService: LocationService) {}

  @Public()
  @Get('reverse')
  @ApiOperation({ summary: 'Reverse geocode GPS coordinates to structured address details' })
  @ApiQuery({ name: 'lat', type: Number, required: true })
  @ApiQuery({ name: 'lng', type: Number, required: true })
  reverseGeocode(@Query('lat') latRaw: string, @Query('lng') lngRaw: string) {
    const lat = Number(latRaw);
    const lng = Number(lngRaw);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      throw new BadRequestException('Invalid latitude value');
    }
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
      throw new BadRequestException('Invalid longitude value');
    }
    return this.locationService.reverseGeocode(lat, lng);
  }

  @Public()
  @Get('search')
  @ApiOperation({ summary: 'Search places/addresses on the map for coordinates' })
  @ApiQuery({ name: 'q', type: String, required: true })
  searchPlaces(@Query('q') query: string) {
    if (!query || query.trim().length < 2) {
      throw new BadRequestException('Query must be at least 2 characters');
    }
    return this.locationService.searchPlaces(query);
  }
}

