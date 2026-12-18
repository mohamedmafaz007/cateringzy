import { Injectable, Logger } from '@nestjs/common';

export interface ReverseGeocodeResult {
  latitude: number;
  longitude: number;
  area: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  fullAddress: string | null;
  displayLocation: string | null;
}

export interface PlaceSearchResult extends ReverseGeocodeResult {
  displayName: string;
}

interface NominatimAddress {
  house_number?: string;
  road?: string;
  pedestrian?: string;
  footway?: string;
  residential?: string;
  suburb?: string;
  neighbourhood?: string;
  quarter?: string;
  city_district?: string;
  locality?: string;
  hamlet?: string;
  village?: string;
  town?: string;
  city?: string;
  municipality?: string;
  state_district?: string;
  county?: string;
  state?: string;
  postcode?: string;
}

interface NominatimItem {
  lat?: string;
  lon?: string;
  name?: string;
  display_name?: string;
  address?: NominatimAddress;
}

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    name?: string;
    street?: string;
    housenumber?: string;
    district?: string;
    locality?: string;
    city?: string;
    town?: string;
    county?: string;
    state?: string;
    postcode?: string;
  };
}

@Injectable()
export class LocationService {
  private readonly logger = new Logger(LocationService.name);
  private readonly reverseCache = new Map<string, ReverseGeocodeResult>();
  private readonly maxCacheEntries = 500;

  async reverseGeocode(lat: number, lng: number): Promise<ReverseGeocodeResult> {
    const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;
    const cached = this.reverseCache.get(cacheKey);
    if (cached) {
      return { ...cached, latitude: lat, longitude: lng };
    }

    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        lat,
      )}&lon=${encodeURIComponent(lng)}&addressdetails=1&zoom=18`;

      const res = await fetch(url, {
        headers: {
          'User-Agent': 'CateringzyApp/1.0 (https://cateringzy.app)',
          'Accept-Language': 'en',
        },
        signal: AbortSignal.timeout(6000),
      });

      if (!res.ok) {
        this.logger.warn(`Nominatim reverse geocode returned HTTP ${res.status}`);
        return this.emptyResult(lat, lng);
      }

      const data = (await res.json()) as NominatimItem;
      const normalized = this.normalizeNominatimItem(lat, lng, data);

      if (this.reverseCache.size >= this.maxCacheEntries) {
        const oldestKey = this.reverseCache.keys().next().value;
        if (oldestKey) this.reverseCache.delete(oldestKey);
      }
      this.reverseCache.set(cacheKey, normalized);
      return normalized;
    } catch (err) {
      this.logger.warn(`Reverse geocode lookup skipped: ${(err as Error).message}`);
      return this.emptyResult(lat, lng);
    }
  }

  async searchPlaces(query: string): Promise<PlaceSearchResult[]> {
    const trimmed = query.trim();
    if (trimmed.length < 2) return [];

    // 1. Use Google Maps Places/Geocoding if GOOGLE_MAPS_API_KEY is configured
    const googleKey = process.env.GOOGLE_MAPS_API_KEY?.trim();
    if (googleKey) {
      const googleResults = await this.searchGooglePlaces(trimmed, googleKey);
      if (googleResults.length > 0) return googleResults;
    }

    // 2. Fallback to OpenStreetMap Nominatim + Photon in parallel for resilient venue lookup
    const [nominatimRes, photonRes] = await Promise.allSettled([
      this.searchNominatim(trimmed),
      this.searchPhoton(trimmed),
    ]);

    const merged: PlaceSearchResult[] = [];
    const seen = new Set<string>();
    const addUnique = (items: PlaceSearchResult[]) => {
      for (const item of items) {
        const key = `${item.latitude.toFixed(4)},${item.longitude.toFixed(4)}`;
        if (!seen.has(key)) {
          seen.add(key);
          merged.push(item);
        }
      }
    };

    if (nominatimRes.status === 'fulfilled') addUnique(nominatimRes.value);
    if (photonRes.status === 'fulfilled') addUnique(photonRes.value);

    return merged.slice(0, 6);
  }

  private async searchGooglePlaces(
    query: string,
    apiKey: string,
  ): Promise<PlaceSearchResult[]> {
    try {
      const url = `https://maps.googleapis.com/maps/api/place/textsearch/json?query=${encodeURIComponent(
        query,
      )}&key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) return [];
      const data = (await res.json()) as {
        results?: Array<{
          name?: string;
          formatted_address?: string;
          geometry?: { location?: { lat?: number; lng?: number } };
        }>;
      };
      const results = data.results ?? [];
      return results
        .map((r): PlaceSearchResult | null => {
          const lat = r.geometry?.location?.lat;
          const lng = r.geometry?.location?.lng;
          if (typeof lat !== 'number' || typeof lng !== 'number') return null;
          const formatted = r.formatted_address?.trim() || r.name?.trim() || query;
          const parts = formatted.split(',').map((s) => s.trim()).filter(Boolean);
          const postalMatch = /\b\d{5,6}\b/.exec(formatted);
          const postalCode = postalMatch ? postalMatch[0] : null;
          const stateCandidate = parts.length >= 2 ? parts[parts.length - 2].replace(/\b\d{5,6}\b/g, '').trim() : null;
          const cityCandidate = parts.length >= 3 ? parts[parts.length - 3] : (parts.length >= 2 ? parts[0] : null);
          return {
            latitude: lat,
            longitude: lng,
            area: r.name?.trim() || (parts.length === 0 ? null : parts[0]),
            city: cityCandidate || null,
            state: stateCandidate || null,
            postalCode,
            fullAddress: formatted,
            displayLocation: r.name?.trim() || formatted,
            displayName: formatted,
          };
        })
        .filter((v): v is PlaceSearchResult => v !== null)
        .slice(0, 5);
    } catch (err) {
      this.logger.warn(`Google Places search skipped: ${(err as Error).message}`);
      return [];
    }
  }

  private async searchNominatim(trimmed: string): Promise<PlaceSearchResult[]> {
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(
        trimmed,
      )}&addressdetails=1&namedetails=1&limit=5`;

      const res = await fetch(url, {
        headers: {
          'User-Agent': 'CateringzyApp/1.0 (https://cateringzy.app)',
          'Accept-Language': 'en',
        },
        signal: AbortSignal.timeout(5000),
      });

      if (!res.ok) return [];

      const items = (await res.json()) as NominatimItem[];
      return items
        .map((item) => {
          const lat = Number(item.lat);
          const lng = Number(item.lon);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
          const base = this.normalizeNominatimItem(lat, lng, item);
          return {
            ...base,
            displayName: item.display_name || base.fullAddress || base.displayLocation || trimmed,
          };
        })
        .filter((v): v is PlaceSearchResult => v !== null);
    } catch (err) {
      this.logger.warn(`Nominatim search skipped: ${(err as Error).message}`);
      return [];
    }
  }

  private async searchPhoton(trimmed: string): Promise<PlaceSearchResult[]> {
    try {
      const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(trimmed)}&limit=5`;
      const res = await fetch(url, {
        headers: { 'Accept-Language': 'en' },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return [];
      const data = (await res.json()) as { features?: PhotonFeature[] };
      return (data.features ?? [])
        .map((f) => {
          const coords = f.geometry?.coordinates;
          if (!coords || coords.length < 2) return null;
          const lng = Number(coords[0]);
          const lat = Number(coords[1]);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
          const p = f.properties ?? {};
          const city = (p.city || p.town || p.county || '').trim();
          const area = (p.locality || p.district || p.street || p.name || '').trim();
          const state = (p.state || '').trim();
          const postalCode = (p.postcode || '').trim();
          const fullParts = [p.name, [p.housenumber, p.street].filter(Boolean).join(' '), p.locality || p.district, city, state, postalCode]
            .map((v) => (v || '').trim())
            .filter((v, idx, arr) => v && arr.indexOf(v) === idx);
          const fullAddress = fullParts.join(', ');
          const displayLocation = [p.name || area, city].filter((v, idx, arr) => v && arr.indexOf(v) === idx).join(', ');
          return {
            latitude: lat,
            longitude: lng,
            area: area || null,
            city: city || null,
            state: state || null,
            postalCode: postalCode || null,
            fullAddress: fullAddress || null,
            displayLocation: displayLocation || null,
            displayName: fullAddress || displayLocation || trimmed,
          };
        })
        .filter((v): v is PlaceSearchResult => v !== null);
    } catch (err) {
      this.logger.warn(`Photon search skipped: ${(err as Error).message}`);
      return [];
    }
  }

  normalizeNominatimItem(
    lat: number,
    lng: number,
    item: NominatimItem,
  ): ReverseGeocodeResult {
    const addr = item.address ?? {};
    const road = (addr.road || addr.pedestrian || addr.residential || addr.footway || '').trim();
    const suburb = (
      addr.suburb ||
      addr.neighbourhood ||
      addr.quarter ||
      addr.locality ||
      addr.city_district ||
      addr.hamlet ||
      ''
    ).trim();
    const city = (
      addr.city ||
      addr.town ||
      addr.village ||
      addr.municipality ||
      addr.state_district ||
      addr.county ||
      ''
    ).trim();
    const state = (addr.state || '').trim();
    const postalCode = (addr.postcode || '').trim();

    const uniqueNonEmpty = (parts: string[]) => {
      const seen = new Set<string>();
      const out: string[] = [];
      for (const raw of parts) {
        const clean = raw.trim();
        if (!clean) continue;
        const lower = clean.toLowerCase();
        if (!seen.has(lower)) {
          seen.add(lower);
          out.push(clean);
        }
      }
      return out;
    };

    const areaParts = uniqueNonEmpty([suburb, road]).filter(
      (p) => p.toLowerCase() !== city.toLowerCase(),
    );
    const area = areaParts.join(', ') || city || '';

    let displayLocation = '';
    if (suburb && city && suburb.toLowerCase() !== city.toLowerCase()) {
      displayLocation = `${suburb}, ${city}`;
    } else if (area && city && area.toLowerCase() !== city.toLowerCase()) {
      displayLocation = `${area}, ${city}`;
    } else {
      displayLocation = city || area || state;
    }

    const fullParts = uniqueNonEmpty([
      [addr.house_number, road].filter(Boolean).join(' '),
      suburb,
      city,
      state,
      postalCode,
    ]);
    const fullAddress = fullParts.join(', ') || item.display_name?.trim() || '';

    return {
      latitude: lat,
      longitude: lng,
      area: area || null,
      city: city || null,
      state: state || null,
      postalCode: postalCode || null,
      fullAddress: fullAddress || null,
      displayLocation: displayLocation || null,
    };
  }

  private emptyResult(lat: number, lng: number): ReverseGeocodeResult {
    return {
      latitude: lat,
      longitude: lng,
      area: null,
      city: null,
      state: null,
      postalCode: null,
      fullAddress: null,
      displayLocation: null,
    };
  }
}

