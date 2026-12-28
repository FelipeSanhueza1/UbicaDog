/**
 * Geolocation, Progressive High-Accuracy GPS & Hybrid Geocoding Service for UbicaDog
 * - Progressive satellite/Wi-Fi GPS refinement via watchPosition (fixes coarse cell/IP jumps)
 * - Automatic Google Maps Platform (Places Autocomplete + SessionToken + Geocoder) when VITE_GOOGLE_MAPS_API_KEY is configured
 * - Seamless fallback to enhanced Photon + Nominatim hybrid search biased to user location & Chile
 */

export type GpsPrecisionLevel = 'high' | 'medium' | 'approximate';

export interface UserCoordinates {
  lat: number;
  lng: number;
  accuracy?: number;
  precisionLevel: GpsPrecisionLevel;
}

export interface GetCoordinatesOptions {
  /** Desired accuracy in meters to resolve immediately (default: 25m) */
  desiredAccuracyMeters?: number;
  /** Maximum refinement window once a first coarse fix arrives (default: 4500ms) */
  refinementWindowMs?: number;
  /** Hard timeout for GPS acquisition (default: 11000ms) */
  timeoutMs?: number;
  /** Optional callback fired whenever a better position fix arrives */
  onProgress?: (coords: UserCoordinates) => void;
}

export interface GeocodedPlace {
  displayName: string;
  primaryText?: string;
  secondaryText?: string;
  distanceLabel?: string;
  lat: number;
  lng: number;
  type?: string;
  placeId?: string;
  provider?: 'google' | 'osm';
}

export function classifyGpsAccuracy(accuracyMeters?: number): GpsPrecisionLevel {
  if (accuracyMeters === undefined || !Number.isFinite(accuracyMeters)) {
    return 'medium';
  }
  if (accuracyMeters <= 35) return 'high';
  if (accuracyMeters <= 120) return 'medium';
  return 'approximate';
}

export function formatGpsAccuracyFeedback(coords: UserCoordinates): {
  severity: 'success' | 'info' | 'warning';
  label: string;
} {
  const rounded = coords.accuracy ? Math.round(coords.accuracy) : undefined;
  if (coords.precisionLevel === 'high') {
    return {
      severity: 'success',
      label: rounded ? `GPS preciso (±${rounded} m)` : 'GPS de alta precisión',
    };
  }
  if (coords.precisionLevel === 'medium') {
    return {
      severity: 'info',
      label: rounded
        ? `Ubicación buena (±${rounded} m). Verifica el número de calle.`
        : 'Ubicación detectada. Verifica el número de calle.',
    };
  }
  return {
    severity: 'warning',
    label: rounded
      ? `Señal aproximada (±${rounded} m por red/antena). Ajusta o escribe calle y número exacto.`
      : 'Señal aproximada. Verifica calle y número exacto.',
  };
}

function buildGeolocationErrorMessage(err: GeolocationPositionError): string {
  const isSecure =
    typeof window === 'undefined' ||
    window.isSecureContext ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';

  if (!isSecure) {
    return 'El GPS del navegador requiere conexión segura HTTPS. Abre UbicaDog con https:// para detectar tu ubicación.';
  }

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const isAndroid = /Android/i.test(ua);

  switch (err.code) {
    case err.PERMISSION_DENIED:
      if (isIOS) {
        return 'Permiso de ubicación bloqueado en iOS. Ve a Configuración → Privacidad y seguridad → Localización → Safari y selecciona "Al usar la app" con Ubicación precisa activada.';
      }
      if (isAndroid) {
        return 'Permiso de GPS denegado. Toca el ícono de candado junto a la barra de dirección en Chrome → Permisos → Ubicación → Permitir.';
      }
      return 'Permiso de ubicación denegado. Haz clic en el ícono de permisos junto a la barra URL del navegador para habilitar el GPS.';
    case err.POSITION_UNAVAILABLE:
      return 'Señal GPS no disponible en este momento. Acércate a una ventana o escribe tu dirección manualmente en el buscador.';
    case err.TIMEOUT:
      return 'El GPS tardó demasiado en responder. Intenta nuevamente al aire libre o busca tu calle y número directamente.';
    default:
      return 'No pudimos obtener tu ubicación GPS.';
  }
}

function fallbackLowAccuracyPosition(timeoutMs = 6000): Promise<UserCoordinates> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const accuracy = pos.coords.accuracy;
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy,
          precisionLevel: classifyGpsAccuracy(accuracy),
        });
      },
      (err) => reject(new Error(buildGeolocationErrorMessage(err))),
      {
        enableHighAccuracy: false,
        timeout: timeoutMs,
        maximumAge: 10_000,
      }
    );
  });
}

/**
 * Acquires device GPS coordinates using progressive watchPosition refinement:
 * - Forces fresh hardware read (maximumAge: 0, enableHighAccuracy: true) so stale cell/IP fixes are discarded.
 * - Keeps listening briefly if the first fix is coarse (> desiredAccuracyMeters), picking the most accurate reading.
 * - Falls back to network/Wi-Fi positioning if high-accuracy hardware times out indoors or on desktop.
 */
export function getUserCoordinates(options: GetCoordinatesOptions = {}): Promise<UserCoordinates> {
  const {
    desiredAccuracyMeters = 25,
    refinementWindowMs = 4200,
    timeoutMs = 10500,
    onProgress,
  } = options;

  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Tu navegador no soporta geolocalización GPS.'));
      return;
    }

    let bestFix: UserCoordinates | null = null;
    let settled = false;
    let watchId: number | null = null;
    let hardTimer: ReturnType<typeof setTimeout> | null = null;
    let refineTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (watchId !== null && typeof navigator.geolocation.clearWatch === 'function') {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }
      if (hardTimer !== null) {
        clearTimeout(hardTimer);
        hardTimer = null;
      }
      if (refineTimer !== null) {
        clearTimeout(refineTimer);
        refineTimer = null;
      }
    };

    const finishSuccess = (coords: UserCoordinates) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(coords);
    };

    const finishError = (err: GeolocationPositionError) => {
      if (settled) return;
      if (bestFix) {
        finishSuccess(bestFix);
        return;
      }

      // If high-accuracy GPS timed out or was unavailable (common on desktop PCs), try Wi-Fi/network fallback once
      if (err.code === err.TIMEOUT || err.code === err.POSITION_UNAVAILABLE) {
        settled = true;
        cleanup();
        fallbackLowAccuracyPosition(5000).then(resolve).catch(reject);
        return;
      }

      settled = true;
      cleanup();
      reject(new Error(buildGeolocationErrorMessage(err)));
    };

    const handlePosition = (pos: GeolocationPosition) => {
      if (settled) return;
      const accuracy = pos.coords.accuracy;
      const candidate: UserCoordinates = {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy,
        precisionLevel: classifyGpsAccuracy(accuracy),
      };

      const isBetter =
        !bestFix ||
        (accuracy !== undefined &&
          (bestFix.accuracy === undefined || accuracy < bestFix.accuracy));

      if (isBetter) {
        bestFix = candidate;
        onProgress?.(candidate);
      }

      if (accuracy !== undefined && accuracy <= desiredAccuracyMeters) {
        finishSuccess(candidate);
        return;
      }

      // Start refinement window after receiving the first coarse fix
      if (refineTimer === null) {
        refineTimer = setTimeout(() => {
          if (bestFix) {
            finishSuccess(bestFix);
          }
        }, refinementWindowMs);
      }
    };

    hardTimer = setTimeout(() => {
      if (bestFix) {
        finishSuccess(bestFix);
      } else if (!settled) {
        settled = true;
        cleanup();
        fallbackLowAccuracyPosition(5000).then(resolve).catch(reject);
      }
    }, timeoutMs);

    if (typeof navigator.geolocation.watchPosition === 'function') {
      watchId = navigator.geolocation.watchPosition(handlePosition, finishError, {
        enableHighAccuracy: true,
        timeout: timeoutMs,
        maximumAge: 0,
      });
    } else {
      navigator.geolocation.getCurrentPosition(handlePosition, finishError, {
        enableHighAccuracy: true,
        timeout: timeoutMs,
        maximumAge: 0,
      });
    }
  });
}

// ============================================================================
// GOOGLE MAPS PLATFORM DYNAMIC LOADER (WITH AUTOMATIC BILLING SESSION TOKENS)
// ============================================================================

export function getConfiguredGoogleMapsApiKey(): string | null {
  const raw = (import.meta as any).env?.VITE_GOOGLE_MAPS_API_KEY;
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (
    trimmed.length < 15 ||
    trimmed.includes('OPCIONAL') ||
    trimmed.includes('YOUR_') ||
    trimmed.includes('TU_') ||
    trimmed.includes('placeholder')
  ) {
    return null;
  }
  return trimmed;
}

export function isGoogleMapsConfigured(): boolean {
  return Boolean(getConfiguredGoogleMapsApiKey());
}

let googleSdkPromise: Promise<any | null> | null = null;
let activeSessionToken: any = null;

export function loadGoogleMapsSdk(): Promise<any | null> {
  const apiKey = getConfiguredGoogleMapsApiKey();
  if (!apiKey || typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(null);
  }

  const win = window as any;
  if (win.google?.maps?.Map && win.google?.maps?.places && win.google?.maps?.Geocoder) {
    return Promise.resolve(win.google.maps);
  }

  if (googleSdkPromise) {
    return googleSdkPromise;
  }

  googleSdkPromise = new Promise((resolve) => {
    const existingScript = document.getElementById('ubicadog-google-maps-sdk');
    if (existingScript) {
      existingScript.addEventListener('load', () => resolve((window as any).google?.maps || null));
      existingScript.addEventListener('error', () => resolve(null));
      return;
    }

    const script = document.createElement('script');
    script.id = 'ubicadog-google-maps-sdk';
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      apiKey
    )}&libraries=places&language=es&region=CL`;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve((window as any).google?.maps || null);
    script.onerror = () => {
      console.warn('⚠️ [GeoService] No se pudo cargar Google Maps SDK. Usando fallback OpenStreetMap.');
      googleSdkPromise = null;
      resolve(null);
    };
    document.head.appendChild(script);
  });

  return googleSdkPromise;
}

function getOrCreateAutocompleteSessionToken(gmaps: any): any {
  if (!activeSessionToken && gmaps?.places?.AutocompleteSessionToken) {
    activeSessionToken = new gmaps.places.AutocompleteSessionToken();
  }
  return activeSessionToken;
}

function resetAutocompleteSessionToken(): void {
  activeSessionToken = null;
}

async function reverseGeocodeWithGoogle(lat: number, lng: number): Promise<string | null> {
  const gmaps = await loadGoogleMapsSdk();
  if (!gmaps?.Geocoder) return null;

  return new Promise((resolve) => {
    const geocoder = new gmaps.Geocoder();
    geocoder.geocode({ location: { lat, lng } }, (results: any[], status: string) => {
      if (status !== 'OK' || !Array.isArray(results) || results.length === 0) {
        resolve(null);
        return;
      }

      // Prefer ROOFTOP or STREET_ADDRESS result for exact numbering
      const exact =
        results.find((r) => r.geometry?.location_type === 'ROOFTOP') ||
        results.find((r) => Array.isArray(r.types) && r.types.includes('street_address')) ||
        results[0];

      const comps: any[] = exact?.address_components || [];
      const findComp = (type: string) =>
        comps.find((c) => Array.isArray(c.types) && c.types.includes(type))?.long_name || '';

      const route = findComp('route');
      const streetNumber = findComp('street_number');
      const commune =
        findComp('administrative_area_level_3') ||
        findComp('sublocality_level_1') ||
        findComp('locality');
      const city = findComp('locality') || findComp('administrative_area_level_2');

      if (route) {
        const numberPart = streetNumber ? ` ${streetNumber}` : '';
        const areaPart = [commune, city && city !== commune ? city : '']
          .filter(Boolean)
          .join(', ');
        resolve(areaPart ? `${route}${numberPart}, ${areaPart}` : `${route}${numberPart}`);
        return;
      }

      resolve(exact?.formatted_address || null);
    });
  });
}

async function searchPlacesWithGoogle(
  query: string,
  nearCoords?: { lat: number; lng: number } | null
): Promise<GeocodedPlace[] | null> {
  const gmaps = await loadGoogleMapsSdk();
  if (!gmaps?.places?.AutocompleteService) return null;

  return new Promise((resolve) => {
    const service = new gmaps.places.AutocompleteService();
    const sessionToken = getOrCreateAutocompleteSessionToken(gmaps);

    const req: any = {
      input: query,
      sessionToken,
      language: 'es',
      region: 'CL',
    };

    if (nearCoords && gmaps.LatLng) {
      req.locationBias = {
        center: { lat: nearCoords.lat, lng: nearCoords.lng },
        radius: 35000,
      };
    }

    service.getPlacePredictions(req, (predictions: any[] | null, status: string) => {
      if (status === 'ZERO_RESULTS') {
        resolve([]);
        return;
      }
      if (status !== 'OK' || !Array.isArray(predictions)) {
        resolve(null);
        return;
      }

      const mapped: GeocodedPlace[] = predictions.slice(0, 7).map((p) => {
        const primaryText = p.structured_formatting?.main_text || p.description?.split(',')[0] || query;
        const secondaryText =
          p.structured_formatting?.secondary_text ||
          p.description?.split(',').slice(1).join(',').trim() ||
          '';
        const distanceLabel =
          typeof p.distance_meters === 'number'
            ? p.distance_meters < 1000
              ? `${Math.max(50, Math.round(p.distance_meters))} m`
              : `${(p.distance_meters / 1000).toFixed(1)} km`
            : undefined;

        return {
          displayName: p.description || `${primaryText}, ${secondaryText}`,
          primaryText,
          secondaryText,
          distanceLabel,
          lat: nearCoords?.lat ?? -33.4489,
          lng: nearCoords?.lng ?? -70.6693,
          placeId: p.place_id,
          provider: 'google',
        };
      });

      resolve(mapped);
    });
  });
}

/**
 * Resolves exact rooftop coordinates when the user picks an autocomplete option.
 * - For OSM options (which already include lat/lng), returns immediately.
 * - For Google Autocomplete predictions (which carry a placeId), resolves exact coordinates
 *   using PlacesService/Geocoder and closes the billing session token.
 */
export async function resolveSelectedPlace(place: GeocodedPlace): Promise<GeocodedPlace> {
  if (!place.placeId || place.provider !== 'google') {
    return place;
  }

  const gmaps = await loadGoogleMapsSdk();
  if (!gmaps) {
    resetAutocompleteSessionToken();
    return place;
  }

  return new Promise((resolve) => {
    const sessionToken = activeSessionToken;
    resetAutocompleteSessionToken();

    if (gmaps.places?.PlacesService && typeof document !== 'undefined') {
      const dummyDiv = document.createElement('div');
      const placesService = new gmaps.places.PlacesService(dummyDiv);
      placesService.getDetails(
        {
          placeId: place.placeId,
          fields: ['geometry', 'formatted_address', 'name'],
          sessionToken,
        },
        (details: any, status: string) => {
          const loc = details?.geometry?.location;
          if (status === 'OK' && loc) {
            const lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
            const lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
            resolve({
              ...place,
              displayName: details.formatted_address || place.displayName,
              lat,
              lng,
            });
            return;
          }
          resolve(place);
        }
      );
      return;
    }

    if (gmaps.Geocoder) {
      const geocoder = new gmaps.Geocoder();
      geocoder.geocode({ placeId: place.placeId }, (results: any[], status: string) => {
        const loc = results?.[0]?.geometry?.location;
        if (status === 'OK' && loc) {
          resolve({
            ...place,
            displayName: results[0].formatted_address || place.displayName,
            lat: typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat),
            lng: typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng),
          });
          return;
        }
        resolve(place);
      });
      return;
    }

    resolve(place);
  });
}

/**
 * Convert lat/lng to a human-readable street address using Google Geocoder (if configured)
 * with automatic fallback to OpenStreetMap Nominatim (zoom=18 street-level detail).
 */
export async function reverseGeocode(lat: number, lng: number): Promise<string> {
  if (isGoogleMapsConfigured()) {
    const googleAddr = await reverseGeocodeWithGoogle(lat, lng);
    if (googleAddr) {
      return googleAddr;
    }
  }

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
    const road =
      address.road ||
      address.pedestrian ||
      address.residential ||
      address.footway ||
      address.suburb ||
      '';
    const houseNumber = address.house_number ? ` ${address.house_number}` : '';
    const commune =
      address.suburb || address.city_district || address.municipality || address.town || '';
    const city = address.city || address.town || address.municipality || address.county || '';

    if (road && (commune || city)) {
      const areaParts = Array.from(new Set([commune, city].filter(Boolean)));
      return `${road}${houseNumber}, ${areaParts.join(', ')}`;
    }
    return (
      data.display_name?.split(',').slice(0, 3).join(',').trim() ||
      `Ubicación (${lat.toFixed(5)}, ${lng.toFixed(5)})`
    );
  } catch {
    return `Coordenadas (${lat.toFixed(5)}, ${lng.toFixed(5)})`;
  }
}

/**
 * Normalizes common Chilean/Spanish street abbreviations so OSM search matches reliably
 * (e.g., "Av Providencia 1240" -> "Avenida Providencia 1240", "Pje Los Aromos" -> "Pasaje Los Aromos").
 */
export function normalizeChileanStreetQuery(raw: string): string {
  return raw
    .trim()
    .replace(/\bav\.?\s+/gi, 'Avenida ')
    .replace(/\bpje\.?\s+/gi, 'Pasaje ')
    .replace(/\bgral\.?\s+/gi, 'General ')
    .replace(/\bsta\.?\s+/gi, 'Santa ')
    .replace(/\bsn\.?\s+/gi, 'San ')
    .replace(/#/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Global hybrid autocomplete search:
 * 1. Uses Google Places Autocomplete (with billing SessionToken) when VITE_GOOGLE_MAPS_API_KEY is configured.
 * 2. Automatically falls back to hybrid Photon + Nominatim search biased towards user's GPS/Home location.
 */
export async function searchPlaces(
  query: string,
  nearCoords?: { lat: number; lng: number } | null
): Promise<GeocodedPlace[]> {
  if (!query || query.trim().length < 2) return [];

  if (isGoogleMapsConfigured()) {
    const googleResults = await searchPlacesWithGoogle(query.trim(), nearCoords);
    if (googleResults && googleResults.length > 0) {
      return googleResults;
    }
  }

  const rawQuery = normalizeChileanStreetQuery(query);
  const numberMatch = rawQuery.match(/\b\d{1,6}\b/);
  const houseNumber = numberMatch ? numberMatch[0] : null;
  const streetOnly = houseNumber
    ? rawQuery.replace(new RegExp(`\\b${houseNumber}\\b`, 'g'), '').replace(/\s+/g, ' ').trim()
    : rawQuery;

  const normalizeText = (txt: string) =>
    txt
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

  const STOP_TOKENS = new Set(['avenida', 'calle', 'pasaje', 'de', 'del', 'la', 'el', 'los', 'las']);
  const allTokens = normalizeText(streetOnly)
    .split(/\s+/)
    .filter((t) => t.length >= 2);
  const meaningfulTokens = allTokens.filter((t) => !STOP_TOKENS.has(t));
  const searchTokens = meaningfulTokens.length > 0 ? meaningfulTokens : allTokens;

  try {
    const anchor = nearCoords || { lat: -33.4489, lng: -70.6693 }; // Bias to user or Santiago/Chile center
    const biasParams = `&lat=${anchor.lat}&lon=${anchor.lng}`;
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

      if (searchTokens.length > 0 && tokenMatches === 0) {
        return;
      }

      const distKm = nearCoords
        ? calculateDistanceKm(nearCoords.lat, nearCoords.lng, lat, lng)
        : 9999;

      candidates.push({
        primaryText,
        secondaryText,
        lat,
        lng,
        type,
        tokenMatches,
        exactHouse: Boolean(returnedNum && (!houseNumber || returnedNum === houseNumber)),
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
        const road =
          a.road ||
          a.pedestrian ||
          a.street ||
          a.residential ||
          item.display_name?.split(',')[0] ||
          '';
        const area = a.suburb || a.neighbourhood || a.quarter || a.city_district || '';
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

    candidates.sort((a, b) => {
      if (b.tokenMatches !== a.tokenMatches) return b.tokenMatches - a.tokenMatches;
      if (nearCoords) {
        const aLocal = a.distKm <= 50;
        const bLocal = b.distKm <= 50;
        if (aLocal !== bLocal) return aLocal ? -1 : 1;
        if (a.exactHouse !== b.exactHouse && Math.abs(a.distKm - b.distKm) <= 15) {
          return a.exactHouse ? -1 : 1;
        }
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
        provider: 'osm',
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
