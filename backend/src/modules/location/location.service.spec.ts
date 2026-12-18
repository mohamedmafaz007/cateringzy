import { LocationService } from './location.service';

describe('LocationService', () => {
  let service: LocationService;

  beforeEach(() => {
    service = new LocationService();
  });

  it('normalizes Nominatim address into clean area, city, state, postalCode, and displayLocation', () => {
    const normalized = service.normalizeNominatimItem(9.9261, 78.1487, {
      display_name: 'Anna Nagar, Madurai, Tamil Nadu, 625020, India',
      address: {
        road: '80 Feet Road',
        suburb: 'Anna Nagar',
        city: 'Madurai',
        state: 'Tamil Nadu',
        postcode: '625020',
      },
    });

    expect(normalized.latitude).toBe(9.9261);
    expect(normalized.longitude).toBe(78.1487);
    expect(normalized.area).toBe('Anna Nagar, 80 Feet Road');
    expect(normalized.city).toBe('Madurai');
    expect(normalized.state).toBe('Tamil Nadu');
    expect(normalized.postalCode).toBe('625020');
    expect(normalized.displayLocation).toBe('Anna Nagar, Madurai');
    expect(normalized.fullAddress).toContain('80 Feet Road, Anna Nagar, Madurai, Tamil Nadu, 625020');
  });

  it('falls back cleanly when suburb equals city', () => {
    const normalized = service.normalizeNominatimItem(13.0827, 80.2707, {
      address: {
        city: 'Chennai',
        state: 'Tamil Nadu',
        postcode: '600001',
      },
    });

    expect(normalized.city).toBe('Chennai');
    expect(normalized.displayLocation).toBe('Chennai');
  });
});

