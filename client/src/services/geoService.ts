/**
 * Geolocation & Reverse Geocoding Service for UbicaDog
 * Provides high-accuracy GPS detection and Nominatim OpenStreetMap geocoding
 */

export interface UserCoordinates {
  lat: number;
  lng: number;
  accuracy?: number;
}

export interface GeocodedPlace {
  displayName: string;
  primaryText?: string;
  secondaryText?: string;
  distanceLabel?: string;
  lat: number;
  lng: number;
  type?: string;
}

/**
 * Get device GPS coordinates with high accuracy and sensible timeouts
 */
export function getUserCoordinates(): Promise<UserCoordinates> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Tu navegador no soporta geolocalización GPS.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        });
      },
      (err) => {
        let errorMsg = 'No pudimos obtener tu ubicación GPS.';
        switch (err.code) {
          case err.PERMISSION_DENIED:
            errorMsg = 'Permiso de ubicación denegado. Activa los permisos de GPS en tu navegador.';
            break;
          case err.POSITION_UNAVAILABLE:
            errorMsg = 'La señal de ubicación no está disponible en este momento.';
            break;
          case err.TIMEOUT:
            errorMsg = 'Tiempo de espera agotado al consultar tu GPS. Intenta nuevamente.';
            break;
        }
        reject(new Error(errorMsg));
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 15000,
      }
    );
  });
}

/**
 * Convert lat/lng to a human-readable street address using OpenStreetMap Nominatim
 */
export async function reverseGeocode(lat: number, lng: number): Promise<string> {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`,
      {
        headers: {
          'Accept-Language': 'es',
        },
      }
    );

    if (!res.ok) throw new Error('Geocoding service unavailable');
    const data = await res.json();

    const address = data.address || {};
    const road = address.road || address.pedestrian || address.suburb || '';
    const houseNumber = address.house_number ? ` ${address.house_number}` : '';
    const city = address.city || address.town || address.municipality || address.county || '';

    if (road && city) {
      return `${road}${houseNumber}, ${city}`;
    }
    return data.display_name?.split(',').slice(0, 3).join(',') || `Ubicación (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
  } catch (error) {
    return `Coordenadas (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
  }
}

/**
 * Global hybrid autocomplete search (Photon + Nominatim) biased towards user's GPS/Home location.
 * Supports any country, preserves house numbers cleanly, deduplicates and sorts by proximity.
 */
export async function searchPlaces(
  query: string,
  nearCoords?: { lat: number; lng: number } | null
): Promise<GeocodedPlace[]> {
  if (!query || query.trim().length < 2) return [];

  const rawQuery = query.trim();
  const numberMatch = rawQuery.match(/\b\d+\b/);
  const houseNumber = numberMatch ? numberMatch[0] : null;
  const streetOnly = houseNumber
    ? rawQuery.replace(new RegExp(`\\b${houseNumber}\\b`, 'g'), '').replace(/\s+/g, ' ').trim()
    : rawQuery;

  const normalizeText = (txt: string) =>
    txt
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

  const searchTokens = normalizeText(streetOnly)
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  try {
    const biasParams = nearCoords ? `&lat=${nearCoords.lat}&lon=${nearCoords.lng}` : '';
    const viewboxParam = nearCoords
      ? `&viewbox=${(nearCoords.lng - 0.5).toFixed(3)},${(nearCoords.lat + 0.5).toFixed(3)},${(nearCoords.lng + 0.5).toFixed(3)},${(nearCoords.lat - 0.5).toFixed(3)}`
      : '';

    const requests: Promise<any>[] = [
      fetch(
        `https://photon.komoot.io/api/?q=${encodeURIComponent(rawQuery)}${biasParams}&limit=10`
      )
        .then((r) => (r.ok ? r.json() : { features: [] }))
        .catch(() => ({ features: [] })),
      fetch(
        `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
          rawQuery
        )}&limit=8&addressdetails=1${viewboxParam}`,
        { headers: { 'Accept-Language': 'es' } }
      )
        .then((r) => (r.ok ? r.json() : []))
        .catch(() => []),
    ];

    if (houseNumber && streetOnly.length >= 2) {
      requests.push(
        fetch(
          `https://photon.komoot.io/api/?q=${encodeURIComponent(streetOnly)}${biasParams}&limit=10`
        )
          .then((r) => (r.ok ? r.json() : { features: [] }))
          .catch(() => ({ features: [] }))
      );
      requests.push(
        fetch(
          `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
            streetOnly
          )}&limit=6&addressdetails=1${viewboxParam}`,
          { headers: { 'Accept-Language': 'es' } }
        )
          .then((r) => (r.ok ? r.json() : []))
          .catch(() => [])
      );
    }

    const [photonExact, nomExact, photonStreet, nomStreet] = await Promise.all(requests);

    interface Candidate {
      primaryText: string;
      secondaryText: string;
      lat: number;
      lng: number;
      type?: string;
      tokenMatches: number;
      exactHouse: boolean;
      distKm: number;
    }

    const candidates: Candidate[] = [];

    const addCandidate = (
      road: string,
      returnedNum: string | undefined,
      areaParts: (string | undefined)[],
      lat: number,
      lng: number,
      type?: string
    ) => {
      if (!road || !Number.isFinite(lat) || !Number.isFinite(lng)) return;

      const num = returnedNum || houseNumber || '';
      const primaryText = num && !road.includes(num) ? `${road} ${num}` : road;

      const cleanParts = Array.from(
        new Set(
          areaParts
            .map((p) => (p ? p.trim() : ''))
            .filter((p) => Boolean(p) && p !== road && !primaryText.includes(p))
        )
      );
      const secondaryText = cleanParts.join(', ');

      const fullNormalized = normalizeText(`${road} ${secondaryText}`);
      const tokenMatches = searchTokens.reduce(
        (acc, tok) => (fullNormalized.includes(tok) ? acc + 1 : acc),
        0
      );

      // Filter out irrelevant fuzzy cross-continent hallucinations if tokens don't match
      if (searchTokens.length > 0 && tokenMatches === 0) {
        return;
      }

      const distKm = nearCoords ? calculateDistanceKm(nearCoords.lat, nearCoords.lng, lat, lng) : 9999;

      candidates.push({
        primaryText,
        secondaryText,
        lat,
        lng,
        type,
        tokenMatches,
        exactHouse: Boolean(returnedNum),
        distKm,
      });
    };

    const parsePhoton = (data: any) => {
      for (const f of data?.features || []) {
        const p = f.properties || {};
        const coords = f.geometry?.coordinates;
        if (!coords || coords.length < 2) continue;
        const road = p.street || p.name || '';
        const area = p.district || p.locality || p.suburb || '';
        const city = p.city || p.town || p.county || '';
        addCandidate(road, p.housenumber, [area, city, p.state, p.country], coords[1], coords[0], p.type);
      }
    };

    const parseNominatim = (items: any[]) => {
      for (const item of Array.isArray(items) ? items : []) {
        const a = item.address || {};
        const road = a.road || a.pedestrian || a.street || a.residential || item.display_name?.split(',')[0] || '';
        const area = a.suburb || a.neighbourhood || a.quarter || '';
        const city = a.city || a.town || a.municipality || a.county || '';
        addCandidate(
          road,
          a.house_number,
          [area, city, a.state, a.country],
          parseFloat(item.lat),
          parseFloat(item.lon),
          item.type
        );
      }
    };

    parsePhoton(photonExact);
    parseNominatim(nomExact);
    if (photonStreet) parsePhoton(photonStreet);
    if (nomStreet) parseNominatim(nomStreet);

    // Rank by matching search tokens first, then proximity to user, then exact house number
    candidates.sort((a, b) => {
      if (b.tokenMatches !== a.tokenMatches) return b.tokenMatches - a.tokenMatches;
      if (nearCoords) {
        // Favor nearby matches strongly (within 50km beats faraway results even if exact house)
        const aLocal = a.distKm <= 50;
        const bLocal = b.distKm <= 50;
        if (aLocal !== bLocal) return aLocal ? -1 : 1;
        if (Math.abs(a.distKm - b.distKm) > 1) return a.distKm - b.distKm;
      }
      if (a.exactHouse !== b.exactHouse) return a.exactHouse ? -1 : 1;
      return a.distKm - b.distKm;
    });

    const seen = new Set<string>();
    const results: GeocodedPlace[] = [];

    for (const c of candidates) {
      const dedupeKey = `${normalizeText(c.primaryText)}|${normalizeText(c.secondaryText)}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const distanceLabel =
        nearCoords && c.distKm < 9999
          ? c.distKm < 1
            ? `${Math.max(50, Math.round(c.distKm * 1000))} m`
            : `${c.distKm.toFixed(1)} km`
          : undefined;

      results.push({
        displayName: c.secondaryText ? `${c.primaryText}, ${c.secondaryText}` : c.primaryText,
        primaryText: c.primaryText,
        secondaryText: c.secondaryText,
        distanceLabel,
        lat: c.lat,
        lng: c.lng,
        type: c.type,
      });

      if (results.length >= 8) break;
    }

    return results;
  } catch (error) {
    console.warn('Error in searchPlaces:', error);
    return [];
  }
}

/**
 * Haversine formula to calculate geographical distance in kilometers
 */
export function calculateDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371; // Earth's radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

