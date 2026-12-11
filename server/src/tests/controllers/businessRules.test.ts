import { describe, it, expect } from 'vitest';
import { DEFAULT_STORES } from '../../services/seed.js';
import { calculateDistanceMeters, isValidCoordinates } from '../../services/geoService.js';
import { PLANS_CONFIG } from '../../controllers/subscriptionController.js';

describe('Business Rules & Domain Invariants', () => {
  describe('Veterinary Ranking Algorithm (Rating + Distance desempate)', () => {
    it('should order veterinaries by rating descending and use reviewCount as tie-breaker', () => {
      const userLat = -33.4489;
      const userLng = -70.6693;

      const sampleVets = [
        { id: 'v1', clinicName: 'Vet A', rating: 4.5, reviewCount: 50, latitude: userLat, longitude: userLng, isEmergency24h: false },
        { id: 'v2', clinicName: 'Vet B', rating: 4.9, reviewCount: 120, latitude: userLat, longitude: userLng, isEmergency24h: true },
        { id: 'v3', clinicName: 'Vet C', rating: 4.9, reviewCount: 200, latitude: userLat, longitude: userLng, isEmergency24h: true },
        { id: 'v4', clinicName: 'Vet D', rating: 3.8, reviewCount: 10, latitude: userLat, longitude: userLng, isEmergency24h: false },
      ];

      const sortedVets = [...sampleVets]
        .map((v) => ({
          ...v,
          dist: calculateDistanceMeters(userLat, userLng, v.latitude, v.longitude),
        }))
        .sort((a, b) => {
          if (b.rating !== a.rating) {
            return b.rating - a.rating;
          }
          return b.reviewCount - a.reviewCount;
        });

      expect(sortedVets[0].id).toBe('v3');
      expect(sortedVets[0].rating).toBeGreaterThanOrEqual(sortedVets[1].rating);
      expect(sortedVets[sortedVets.length - 1].rating).toBe(3.8);
    });

    it('should correctly filter only 24-hour emergency hospitals', () => {
      const sampleVets = [
        { id: 'v1', isEmergency24h: true },
        { id: 'v2', isEmergency24h: false },
        { id: 'v3', isEmergency24h: true },
      ];
      const emergencyVets = sampleVets.filter((v) => v.isEmergency24h);
      expect(emergencyVets.length).toBe(2);
      emergencyVets.forEach((v) => {
        expect(v.isEmergency24h).toBe(true);
      });
    });
  });

  describe('Freemium Subscription Limits & Coordinate Validation', () => {
    it('should define that free tier users cannot register more than 1 pet', () => {
      const freeTierMaxPets = 1;
      const userPets = [{ id: 'pet_1', name: 'Rocky' }];

      const canAddMore = userPets.length < freeTierMaxPets;
      expect(canAddMore).toBe(false);

      const proTierMaxPets = 999;
      const proCanAddMore = userPets.length < proTierMaxPets;
      expect(proCanAddMore).toBe(true);
    });

    it('should validate geographical boundaries (-90 <= lat <= 90 and -180 <= lng <= 180)', () => {
      expect(isValidCoordinates(-33.4489, -70.6693)).toBe(true); // Santiago, Chile
      expect(isValidCoordinates(95.0, -70.6693)).toBe(false); // Invalid latitude
      expect(isValidCoordinates(-33.4489, 195.0)).toBe(false); // Invalid longitude
      expect(isValidCoordinates(NaN, -70.6693)).toBe(false);
    });
  });

  describe('Pet Store Tier Restrictions ($5.000 vs $10.000 CLP)', () => {
    it('basic store ($5.000) should cap catalog to 5 items and forbid promo coupons', () => {
      const rawCatalog = [1, 2, 3, 4, 5, 6, 7];

      const basicTierCatalog = rawCatalog.slice(0, 5);
      const basicTierPromotions: any[] = [];

      expect(basicTierCatalog.length).toBe(5);
      expect(basicTierPromotions.length).toBe(0);
    });

    it('premium store ($10.000) seed data should include promoted status, catalog and coupons', () => {
      const premiumStore = DEFAULT_STORES.find((s) => s.tier === 'store_premium');
      expect(premiumStore).toBeDefined();
      expect(premiumStore?.promotions.length).toBeGreaterThan(0);
    });
  });

  describe('Physical Security Domain Invariants (QR Collar Pass & 150m Safe Perimeter)', () => {
    it('should restrict official high-resolution printable pass to paid subscribers, plate buyers or admins', () => {
      const canDownloadPrintablePass = (tier: string, role: string, hasPurchasedPlate = false) => {
        return Boolean((tier && tier !== 'free') || role === 'admin' || hasPurchasedPlate);
      };

      expect(canDownloadPrintablePass('free', 'user', false)).toBe(false);
      expect(canDownloadPrintablePass('free', 'user', true)).toBe(true);
      expect(canDownloadPrintablePass('pro_owner', 'user')).toBe(true);
      expect(canDownloadPrintablePass('store_premium', 'user')).toBe(true);
      expect(canDownloadPrintablePass('free', 'admin')).toBe(true);
    });

    it('should detect safe home perimeter (150m) breaches accurately using Haversine distance', () => {
      const SAFE_RADIUS = 150;
      const homeLat = -33.4372;
      const homeLng = -70.627;

      // ~45 meters north of home -> inside safe perimeter
      const insideDist = calculateDistanceMeters(homeLat, homeLng, homeLat + 0.0004, homeLng);
      expect(insideDist).toBeLessThanOrEqual(SAFE_RADIUS);

      // ~445 meters north of home -> outside safe perimeter
      const outsideDist = calculateDistanceMeters(homeLat, homeLng, homeLat + 0.004, homeLng);
      expect(outsideDist).toBeGreaterThan(SAFE_RADIUS);
    });

    it('should only enable "Activar radio hogar" after payment (Pro/Plate) AND QR download while pet is at home', () => {
      const canActivateHomeRadio = (params: {
        tier: string;
        role: string;
        hasPurchasedPlate: boolean;
        hasDownloadedQr: boolean;
        isLost: boolean;
      }) => {
        const isPaidOrPlate =
          params.hasPurchasedPlate ||
          params.role === 'admin' ||
          ['pro_owner', 'pro_annual', 'family_pack'].includes(params.tier);
        return Boolean(isPaidOrPlate && params.hasDownloadedQr && !params.isLost);
      };

      // Free user without plate -> denied even if QR flag tampered
      expect(
        canActivateHomeRadio({
          tier: 'free',
          role: 'user',
          hasPurchasedPlate: false,
          hasDownloadedQr: true,
          isLost: false,
        })
      ).toBe(false);

      // Paid plate or Pro user BEFORE downloading QR -> denied
      expect(
        canActivateHomeRadio({
          tier: 'pro_owner',
          role: 'user',
          hasPurchasedPlate: false,
          hasDownloadedQr: false,
          isLost: false,
        })
      ).toBe(false);

      // Purchased QR plate ($4.500 / $7.990) + downloaded QR + safe at home -> allowed
      expect(
        canActivateHomeRadio({
          tier: 'free',
          role: 'user',
          hasPurchasedPlate: true,
          hasDownloadedQr: true,
          isLost: false,
        })
      ).toBe(true);

      // Pet already lost -> green home radar cannot be active
      expect(
        canActivateHomeRadio({
          tier: 'pro_annual',
          role: 'user',
          hasPurchasedPlate: true,
          hasDownloadedQr: true,
          isLost: true,
        })
      ).toBe(false);
    });

    it('should automatically switch pet to lost and turn OFF green home radar when QR is scanned outside 150m', () => {
      const SAFE_RADIUS_METERS = 150;
      const petAtHome = {
        homeLatitude: -33.4372,
        homeLongitude: -70.627,
        isLost: false,
        homeRadioActive: true,
      };

      const evaluateQrScan = (scanLat: number, scanLng: number) => {
        const dist = calculateDistanceMeters(
          petAtHome.homeLatitude,
          petAtHome.homeLongitude,
          scanLat,
          scanLng
        );
        if (dist > SAFE_RADIUS_METERS) {
          return {
            escapedPerimeter: true,
            isLost: true,
            homeRadioActive: false,
          };
        }
        return {
          escapedPerimeter: false,
          isLost: petAtHome.isLost,
          homeRadioActive: petAtHome.homeRadioActive,
        };
      };

      const scanInside = evaluateQrScan(petAtHome.homeLatitude + 0.0003, petAtHome.homeLongitude);
      expect(scanInside.escapedPerimeter).toBe(false);
      expect(scanInside.isLost).toBe(false);
      expect(scanInside.homeRadioActive).toBe(true);

      const scanOutside = evaluateQrScan(petAtHome.homeLatitude + 0.005, petAtHome.homeLongitude);
      expect(scanOutside.escapedPerimeter).toBe(true);
      expect(scanOutside.isLost).toBe(true);
      expect(scanOutside.homeRadioActive).toBe(false);
    });

    it('should expose Pro Monthly ($2.990), Pro Annual ($24.990) and Plan Manada ($4.990 up to 3 tutors)', () => {
      const proMonthly = PLANS_CONFIG.find((p) => p.id === 'pro_owner');
      const proAnnual = PLANS_CONFIG.find((p) => p.id === 'pro_annual');
      const familyPack = PLANS_CONFIG.find((p) => p.id === 'family_pack');

      expect(proMonthly?.priceClp).toBe(2990);
      expect(proAnnual?.priceClp).toBe(24990);
      expect(familyPack?.priceClp).toBe(4990);
      expect(familyPack?.maxCoOwners).toBe(3);
    });
  });
});
