import { Request, Response } from 'express';
import { prisma } from '../services/prisma.js';
import { mapPet, mapSighting } from '../services/dbMappers.js';
import { AuthenticatedRequest } from '../middleware/auth.js';
import { Species, PetSize, User } from '../types/index.js';
import { calculateDistanceMeters, calculateEstimatedRadius, isValidCoordinates } from '../services/geoService.js';
import { broadcastRadarWave, emitSocketEvent } from '../services/socketService.js';
import { sendPushByProximity, sendPushToUsers } from '../services/pushService.js';
import { resolveAndStoreImage, ImageValidationError } from '../services/storageService.js';
import { sendPerimeterEscapeAlertEmail } from '../services/emailService.js';

export const SAFE_HOME_PERIMETER_METERS = 150;

function isPaidTier(tier?: string | null, role?: string | null): boolean {
  return Boolean((tier && tier !== 'free') || role === 'admin');
}

function hasPetAccess(petRow: { ownerId: string; coOwnerEmails?: string[] }, user: User): boolean {
  if (petRow.ownerId === user.id || user.role === 'admin' || user.role === 'employee') {
    return true;
  }
  const normalizedEmail = user.email.trim().toLowerCase();
  return Array.isArray(petRow.coOwnerEmails) && petRow.coOwnerEmails.includes(normalizedEmail);
}

function scaleRadarForPlan(
  baseRadar: { daysLost: number; radiusMeters: number; formattedRadius: string },
  isPaid: boolean,
  isRedAlert: boolean
) {
  const multiplier = isPaid ? 2 : 1;
  const scaledMeters = Math.min(35000, Math.round(baseRadar.radiusMeters * multiplier) + (isRedAlert ? 1000 : 0));
  const formattedRadius =
    scaledMeters >= 1000 ? `${(scaledMeters / 1000).toFixed(1)} km` : `${scaledMeters} m`;
  return {
    daysLost: baseRadar.daysLost,
    radiusMeters: scaledMeters,
    formattedRadius,
  };
}

async function resolveHouseholdUserIds(ownerId: string, coOwnerEmails: string[] = []): Promise<string[]> {
  const ids = new Set<string>([ownerId]);
  const cleanEmails = coOwnerEmails.map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (cleanEmails.length > 0) {
    const coOwners = await prisma.user.findMany({
      where: { email: { in: cleanEmails } },
      select: { id: true },
    });
    for (const u of coOwners) {
      ids.add(u.id);
    }
  }
  return Array.from(ids);
}

function sanitizeCoOwnerEmails(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const unique = Array.from(
    new Set(
      raw
        .map((e) => String(e || '').trim().toLowerCase())
        .filter((e) => emailRegex.test(e))
    )
  );
  return unique.slice(0, 2); // Owner + up to 2 co-tutors = 3 tutors total
}

export async function getMyPets(req: AuthenticatedRequest, res: Response) {
  if (!req.user) return res.status(401).json({ code: 'UNAUTHORIZED', error: 'No autenticado.' });

  try {
    const userEmail = req.user.email.trim().toLowerCase();
    const petRows = await prisma.pet.findMany({
      where: {
        OR: [{ ownerId: req.user.id }, { coOwnerEmails: { has: userEmail } }],
      },
      include: {
        owner: {
          select: { subscriptionTier: true, role: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const ownPetCount = petRows.filter((r) => r.ownerId === req.user?.id).length;

    const enrichedPets = petRows.map((row) => {
      const pet = mapPet(row);
      if (pet.isLost && pet.lostSince) {
        const baseRadius = calculateEstimatedRadius(pet.species, pet.size, pet.lostSince);
        const ownerPaid = isPaidTier(row.owner?.subscriptionTier, row.owner?.role);
        return {
          ...pet,
          radar: scaleRadarForPlan(baseRadius, ownerPaid, Boolean(pet.isRedAlertActive)),
        };
      }
      return pet;
    });

    return res.json({
      pets: enrichedPets,
      subscriptionTier: req.user.subscriptionTier,
      canAddMore: isPaidTier(req.user.subscriptionTier, req.user.role) || ownPetCount < 1,
    });
  } catch (error) {
    console.error('getMyPets error:', error);
    return res.status(500).json({ code: 'INTERNAL_ERROR', error: 'Error al consultar tus mascotas.' });
  }
}

export async function registerPet(req: AuthenticatedRequest, res: Response) {
  if (!req.user) return res.status(401).json({ code: 'UNAUTHORIZED', error: 'No autenticado.' });

  try {
    const {
      name,
      species,
      breed,
      age,
      size,
      color,
      microchipNumber,
      collarDetails,
      photoUrl,
      homeLatitude,
      homeLongitude,
      homeAddress,
      description,
      rewardAmount,
      vaccines,
      allergies,
      sterilized,
      coOwnerEmails,
    } = req.body;

    // Validate required fields & coordinates BEFORE querying the database
    if (!name || !String(name).trim() || !species || homeLatitude === undefined || homeLongitude === undefined) {
      return res.status(400).json({ code: 'MISSING_FIELDS', error: 'Nombre, especie y ubicación de casa son requeridos.' });
    }

    const latNum = Number(homeLatitude);
    const lngNum = Number(homeLongitude);
    if (!isValidCoordinates(latNum, lngNum)) {
      return res.status(400).json({ code: 'INVALID_COORDINATES', error: 'Coordenadas del hogar fuera de rango válido.' });
    }

    const userPaid = isPaidTier(req.user.subscriptionTier, req.user.role);
    const normalizedChip =
      microchipNumber && String(microchipNumber).trim() !== '' ? String(microchipNumber).trim() : null;
    const petId = `pet_${Date.now()}`;

    // Run independent DB checks and optional Supabase Storage upload concurrently
    const [currentPetCount, existingChip, storedImage] = await Promise.all([
      userPaid
        ? Promise.resolve(0)
        : prisma.pet.count({ where: { ownerId: req.user.id } }),
      normalizedChip
        ? prisma.pet.findUnique({
            where: { microchipNumber: normalizedChip },
            select: { id: true },
          })
        : Promise.resolve(null),
      photoUrl
        ? resolveAndStoreImage(String(photoUrl), { folder: 'pets', entityId: petId })
        : Promise.resolve({ url: '', storedInCloud: false }),
    ]);

    if (!userPaid && currentPetCount >= 1) {
      return res.status(403).json({
        code: 'SUBSCRIPTION_LIMIT_REACHED',
        error:
          'Has alcanzado el límite de 1 mascota del Plan Gratuito. Suscríbete a Plan Tutor Pro ($2.990 CLP/mes) o Plan Manada ($4.990 CLP/mes) para registrar mascotas ilimitadas.',
      });
    }

    if (existingChip) {
      return res.status(409).json({
        code: 'DUPLICATE_MICROCHIP',
        error: 'Ya existe una mascota registrada en UbicaDog con ese número de microchip.',
      });
    }

    const canLinkCoOwners = req.user.subscriptionTier === 'family_pack' || req.user.role === 'admin';
    const parsedCoOwners = canLinkCoOwners
      ? sanitizeCoOwnerEmails(coOwnerEmails).filter((e) => e !== req.user?.email.toLowerCase())
      : [];

    const qrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(
      `https://ubicadog.com/p/${petId}`
    )}`;

    const createdRow = await prisma.pet.create({
      data: {
        id: petId,
        ownerId: req.user.id,
        name: String(name).trim(),
        species: species as Species,
        breed: breed ? String(breed).trim() : 'Mestizo',
        age: age !== undefined && age !== '' ? Number(age) : null,
        size: (size as PetSize) || 'medium',
        color: color ? String(color).trim() : 'No especificado',
        microchipNumber: normalizedChip,
        collarDetails: collarDetails ? String(collarDetails) : null,
        photoUrl:
          storedImage.url ||
          'https://images.unsplash.com/photo-1543466835-00a7907e9de1?auto=format&fit=crop&w=600&q=80',
        homeLatitude: latNum,
        homeLongitude: lngNum,
        homeAddress: homeAddress || 'Dirección registrada',
        isLost: false,
        description: description ? String(description) : null,
        rewardAmount: rewardAmount !== undefined && rewardAmount !== '' ? Number(rewardAmount) : null,
        vaccines: Array.isArray(vaccines) ? vaccines : ['Antirrábica al día', 'Óctuple al día'],
        allergies: allergies ? String(allergies) : null,
        sterilized: Boolean(sterilized),
        qrCodeUrl,
        hasPurchasedPlate: false,
        coOwnerEmails: parsedCoOwners,
      },
    });

    return res.status(201).json({
      message: 'Mascota registrada exitosamente.',
      pet: mapPet(createdRow),
    });
  } catch (error) {
    if (error instanceof ImageValidationError) {
      return res.status(error.statusCode).json({ code: error.code, error: error.message });
    }
    console.error('registerPet error:', error);
    return res.status(500).json({ code: 'INTERNAL_ERROR', error: 'Error al registrar mascota.' });
  }
}

/**
 * Update all editable details of a registered pet (including photo, home address, medical record & Plan Manada co-tutors)
 */
export async function updatePet(req: AuthenticatedRequest, res: Response) {
  if (!req.user) return res.status(401).json({ code: 'UNAUTHORIZED', error: 'No autenticado.' });

  try {
    const petId = String(req.params.petId);
    const {
      name,
      species,
      breed,
      age,
      size,
      color,
      microchipNumber,
      collarDetails,
      photoUrl,
      homeLatitude,
      homeLongitude,
      homeAddress,
      description,
      rewardAmount,
      vaccines,
      allergies,
      sterilized,
      medicalNotes,
      coOwnerEmails,
    } = req.body;

    if (name !== undefined && !String(name).trim()) {
      return res.status(400).json({ code: 'MISSING_FIELDS', error: 'El nombre de la mascota no puede estar vacío.' });
    }

    const requestedChip =
      microchipNumber !== undefined && String(microchipNumber).trim() !== ''
        ? String(microchipNumber).trim()
        : null;
    const hasNewPhotoData = typeof photoUrl === 'string' && photoUrl.trim().startsWith('data:');

    // Fetch minimal fields (omitting large photoUrl/qrCodeUrl blobs) in parallel with chip check & cloud upload
    const [petRow, duplicateChipRow, storedImage] = await Promise.all([
      prisma.pet.findUnique({
        where: { id: petId },
        select: {
          id: true,
          ownerId: true,
          coOwnerEmails: true,
          homeLatitude: true,
          homeLongitude: true,
          microchipNumber: true,
          owner: { select: { email: true, subscriptionTier: true, role: true } },
        },
      }),
      requestedChip
        ? prisma.pet.findFirst({
            where: { microchipNumber: requestedChip, id: { not: petId } },
            select: { id: true },
          })
        : Promise.resolve(null),
      hasNewPhotoData
        ? resolveAndStoreImage(photoUrl, { folder: 'pets', entityId: petId })
        : Promise.resolve(null),
    ]);

    if (!petRow) {
      return res.status(404).json({ code: 'NOT_FOUND', error: 'Mascota no encontrada.' });
    }

    if (!hasPetAccess(petRow, req.user)) {
      return res.status(403).json({ code: 'FORBIDDEN', error: 'No tienes permisos para editar esta mascota.' });
    }

    const updateData: Record<string, unknown> = {};

    if (homeLatitude !== undefined || homeLongitude !== undefined) {
      const nextLat = homeLatitude !== undefined ? Number(homeLatitude) : petRow.homeLatitude;
      const nextLng = homeLongitude !== undefined ? Number(homeLongitude) : petRow.homeLongitude;
      if (!isValidCoordinates(nextLat, nextLng)) {
        return res.status(400).json({ code: 'INVALID_COORDINATES', error: 'Coordenadas del hogar fuera de rango válido.' });
      }
      updateData.homeLatitude = nextLat;
      updateData.homeLongitude = nextLng;
    }

    if (microchipNumber !== undefined) {
      if (requestedChip && requestedChip !== petRow.microchipNumber && duplicateChipRow) {
        return res.status(409).json({
          code: 'DUPLICATE_MICROCHIP',
          error: 'Ese número de microchip ya está asociado a otra mascota.',
        });
      }
      updateData.microchipNumber = requestedChip;
    }

    if (coOwnerEmails !== undefined) {
      const requestedEmails = sanitizeCoOwnerEmails(coOwnerEmails).filter(
        (e) => e !== (petRow.owner?.email || '').toLowerCase()
      );
      const ownerHasFamilyPlan =
        petRow.owner?.subscriptionTier === 'family_pack' ||
        req.user.subscriptionTier === 'family_pack' ||
        req.user.role === 'admin';

      if (requestedEmails.length > 0 && !ownerHasFamilyPlan) {
        return res.status(403).json({
          code: 'FAMILY_PLAN_REQUIRED',
          error: 'Vincular hasta 3 tutores simultáneos requiere el Plan Manada / Hogar Múltiple ($4.990 CLP/mes).',
        });
      }
      updateData.coOwnerEmails = ownerHasFamilyPlan ? requestedEmails : [];
    }

    if (name !== undefined) updateData.name = String(name).trim();
    if (species !== undefined) updateData.species = species as Species;
    if (breed !== undefined) updateData.breed = String(breed).trim() || 'Mestizo';
    if (age !== undefined) updateData.age = age === '' || age === null ? null : Number(age);
    if (size !== undefined) updateData.size = size as PetSize;
    if (color !== undefined) updateData.color = String(color).trim() || 'No especificado';
    if (collarDetails !== undefined) updateData.collarDetails = collarDetails ? String(collarDetails) : null;
    if (storedImage?.url) {
      updateData.photoUrl = storedImage.url;
    } else if (photoUrl !== undefined && String(photoUrl).trim()) {
      updateData.photoUrl = String(photoUrl).trim();
    }
    if (homeAddress !== undefined && String(homeAddress).trim()) {
      updateData.homeAddress = String(homeAddress).trim();
    }
    if (description !== undefined) updateData.description = description ? String(description) : null;
    if (rewardAmount !== undefined) {
      updateData.rewardAmount = rewardAmount === '' || rewardAmount === null ? null : Number(rewardAmount);
    }
    if (Array.isArray(vaccines)) updateData.vaccines = vaccines;
    if (allergies !== undefined) updateData.allergies = allergies ? String(allergies) : null;
    if (sterilized !== undefined) updateData.sterilized = Boolean(sterilized);
    if (medicalNotes !== undefined) updateData.medicalNotes = medicalNotes ? String(medicalNotes) : null;

    const updatedRow = await prisma.pet.update({
      where: { id: petId },
      data: updateData,
    });

    const mapped = mapPet(updatedRow);
    emitSocketEvent('pet:updated', mapped);

    return res.json({
      message: `Datos de ${mapped.name} actualizados correctamente.`,
      pet: mapped,
    });
  } catch (error) {
    if (error instanceof ImageValidationError) {
      return res.status(error.statusCode).json({ code: error.code, error: error.message });
    }
    console.error('updatePet error:', error);
    return res.status(500).json({ code: 'INTERNAL_ERROR', error: 'Error al actualizar los datos de la mascota.' });
  }
}

export async function toggleLostStatus(req: AuthenticatedRequest, res: Response) {
  if (!req.user) return res.status(401).json({ code: 'UNAUTHORIZED', error: 'No autenticado.' });

  try {
    const petId = String(req.params.petId);
    const petRow = await prisma.pet.findUnique({
      where: { id: petId },
      select: {
        id: true,
        ownerId: true,
        coOwnerEmails: true,
        isLost: true,
        homeLatitude: true,
        homeLongitude: true,
        owner: { select: { subscriptionTier: true, role: true } },
      },
    });

    if (!petRow) {
      return res.status(404).json({ code: 'NOT_FOUND', error: 'Mascota no encontrada.' });
    }

    if (!hasPetAccess(petRow, req.user)) {
      return res.status(403).json({ code: 'FORBIDDEN', error: 'No tiene permisos para modificar esta mascota.' });
    }

    const nextIsLost = !petRow.isLost;
    const nowDate = new Date();

    const updatedRow = await prisma.pet.update({
      where: { id: petId },
      data: nextIsLost
        ? {
            isLost: true,
            lostSince: nowDate,
            lastSeenLatitude: petRow.homeLatitude,
            lastSeenLongitude: petRow.homeLongitude,
            homeRadioActive: false, // Turn OFF green home presence radar when lost
          }
        : {
            isLost: false,
            lostSince: null,
            redAlertUntil: null,
          },
    });

    const pet = mapPet(updatedRow);
    emitSocketEvent('pet:home-radio:updated', pet);

    if (nextIsLost && pet.lostSince) {
      const ownerPaid = isPaidTier(petRow.owner?.subscriptionTier, petRow.owner?.role);
      const baseRadius = calculateEstimatedRadius(pet.species, pet.size, pet.lostSince);
      const radiusData = scaleRadarForPlan(baseRadius, ownerPaid, Boolean(pet.isRedAlertActive));

      broadcastRadarWave({
        type: 'lost_pet',
        title: `¡ALERTA URGENTE: ${pet.name.toUpperCase()} SE HA EXTRAVIADO!`,
        message: `${pet.name} (${pet.breed}) se extravió cerca de ${pet.homeAddress}. Radio estimado: ${radiusData.formattedRadius}.`,
        latitude: pet.homeLatitude,
        longitude: pet.homeLongitude,
        radiusMeters: radiusData.radiusMeters,
        data: {
          petId: pet.id,
          petName: pet.name,
          photoUrl: pet.photoUrl,
          species: pet.species,
          breed: pet.breed,
          centerLatitude: pet.homeLatitude,
          centerLongitude: pet.homeLongitude,
          homeAddress: pet.homeAddress,
          daysLost: radiusData.daysLost,
          radiusMeters: radiusData.radiusMeters,
          formattedRadius: radiusData.formattedRadius,
          lostSince: pet.lostSince,
          rewardAmount: pet.rewardAmount,
          ownerId: pet.ownerId,
          isRedAlertActive: pet.isRedAlertActive,
        },
      });

      const pushReachMeters = ownerPaid ? Math.max(5000, radiusData.radiusMeters) : radiusData.radiusMeters + 2000;

      // Resolve household IDs and dispatch Web Push without blocking the HTTP response
      void (async () => {
        const householdIds = await resolveHouseholdUserIds(pet.ownerId, pet.coOwnerEmails);
        await sendPushByProximity(
          pet.homeLatitude,
          pet.homeLongitude,
          pushReachMeters,
          {
            title: `🚨 ¡${pet.name} se extravió cerca de ti!`,
            body: `${pet.breed} visto por última vez en ${pet.homeAddress}. Revisa el mapa en vivo.`,
            url: `/p/${pet.id}`,
            tag: `lost-${pet.id}`,
            urgent: true,
            type: 'lost_pet',
          },
          householdIds
        );
      })().catch((err) => {
        console.warn('⚠️ [LostStatus] Error enviando push de extravío:', err);
      });

      return res.json({
        message: `¡Alerta de búsqueda activada para ${pet.name}! El Radio Hogar verde se desactivó y se emitió la onda de búsqueda.`,
        pet: {
          ...pet,
          radar: radiusData,
        },
      });
    }

    return res.json({
      message: `¡Qué gran noticia! ${pet.name} ha sido marcado como recuperado y seguro en casa.`,
      pet,
    });
  } catch (error) {
    console.error('toggleLostStatus error:', error);
    return res.status(500).json({ code: 'INTERNAL_ERROR', error: 'Error al actualizar estado de pérdida.' });
  }
}

export async function getLostPetsRadar(req: Request, res: Response) {
  try {
    const lostRows = await prisma.pet.findMany({
      where: {
        isLost: true,
        lostSince: { not: null },
      },
      include: {
        owner: {
          select: { subscriptionTier: true, role: true },
        },
      },
      orderBy: { lostSince: 'desc' },
    });

    const radarList = lostRows.map((row) => {
      const lostSinceIso = row.lostSince!.toISOString();
      const baseRadius = calculateEstimatedRadius(row.species, row.size, lostSinceIso);
      const ownerPaid = isPaidTier(row.owner?.subscriptionTier, row.owner?.role);
      const isRedAlertActive = Boolean(row.redAlertUntil && row.redAlertUntil.getTime() > Date.now());
      const radiusInfo = scaleRadarForPlan(baseRadius, ownerPaid, isRedAlertActive);

      return {
        petId: row.id,
        petName: row.name,
        species: row.species,
        breed: row.breed,
        photoUrl: row.photoUrl,
        centerLatitude: row.lastSeenLatitude ?? row.homeLatitude,
        centerLongitude: row.lastSeenLongitude ?? row.homeLongitude,
        homeAddress: row.homeAddress,
        daysLost: radiusInfo.daysLost,
        radiusMeters: radiusInfo.radiusMeters,
        formattedRadius: radiusInfo.formattedRadius,
        lostSince: lostSinceIso,
        collarDetails: row.collarDetails ?? undefined,
        rewardAmount: row.rewardAmount ?? undefined,
        ownerId: row.ownerId,
        isRedAlertActive,
        redAlertUntil: row.redAlertUntil ? row.redAlertUntil.toISOString() : undefined,
      };
    });

    // Sort active 72h Red Alert pets first
    radarList.sort((a, b) => Number(Boolean(b.isRedAlertActive)) - Number(Boolean(a.isRedAlertActive)));

    return res.json({ radarPets: radarList });
  } catch (error) {
    console.error('getLostPetsRadar error:', error);
    return res.status(500).json({ code: 'INTERNAL_ERROR', error: 'Error al obtener mascotas en radar.' });
  }
}

export async function getPublicPetProfile(req: Request, res: Response) {
  try {
    const petId = String(req.params.petId);
    const petRow = await prisma.pet.findUnique({
      where: { id: petId },
      include: {
        owner: {
          select: { name: true, phone: true },
        },
      },
    });

    if (!petRow) {
      return res.status(404).json({ code: 'NOT_FOUND', error: 'Mascota no encontrada en el registro nacional de UbicaDog.' });
    }

    const pet = mapPet(petRow);

    return res.json({
      pet: {
        id: pet.id,
        name: pet.name,
        species: pet.species,
        breed: pet.breed,
        color: pet.color,
        collarDetails: pet.collarDetails,
        photoUrl: pet.photoUrl,
        isLost: pet.isLost,
        rewardAmount: pet.rewardAmount,
        medicalRecord: pet.medicalRecord,
        homeAddress: pet.homeAddress,
        ownerName: petRow.owner?.name || 'Tutor Registrado',
        ownerPhone: petRow.owner?.phone || '+56 9 9988 7766',
      },
    });
  } catch (error) {
    console.error('getPublicPetProfile error:', error);
    return res.status(500).json({ code: 'INTERNAL_ERROR', error: 'Error al consultar ficha pública.' });
  }
}

export async function getPetPrintablePass(req: AuthenticatedRequest, res: Response) {
  if (!req.user) {
    return res.status(401).json({ code: 'UNAUTHORIZED', error: 'No autenticado.' });
  }

  try {
    const petId = String(req.params.petId);
    const petRow = await prisma.pet.findUnique({
      where: { id: petId },
      include: {
        owner: {
          select: { name: true, phone: true, subscriptionTier: true, role: true },
        },
      },
    });

    if (!petRow) {
      return res.status(404).json({ code: 'NOT_FOUND', error: 'Mascota no encontrada.' });
    }

    if (!hasPetAccess(petRow, req.user)) {
      return res.status(403).json({ code: 'FORBIDDEN', error: 'No tienes permisos sobre esta mascota.' });
    }

    const isPaidSubscriber =
      isPaidTier(req.user.subscriptionTier, req.user.role) ||
      isPaidTier(petRow.owner?.subscriptionTier, petRow.owner?.role);
    const hasPurchasedPlate = Boolean(petRow.hasPurchasedPlate);

    if (!isPaidSubscriber && !hasPurchasedPlate) {
      return res.status(403).json({
        code: 'SUBSCRIPTION_LIMIT_REACHED',
        error: 'La descarga e impresión del Kit Oficial de Placa QR requiere una suscripción activa ($2.990 CLP/mes) o la compra de la Placa Oficial ($4.500 CLP).',
        requiresUpgrade: true,
        priceClp: 4500,
      });
    }

    return res.json({
      authorized: true,
      passKit: {
        petId: petRow.id,
        petName: petRow.name,
        species: petRow.species,
        breed: petRow.breed,
        photoUrl: petRow.photoUrl,
        microchipNumber: petRow.microchipNumber || 'No registrado',
        qrCodeUrl: petRow.qrCodeUrl,
        publicUrl: `https://ubicadog.vercel.app/p/${petRow.id}`,
        emergencyContactName: petRow.owner?.name || 'Tutor',
        emergencyPhone: petRow.owner?.phone || '+56 9 1234 5678',
        medicalSummary: petRow.allergies || 'Sin alergias registradas',
        generatedAt: new Date().toISOString(),
        dimensionsMm: {
          collarPlate: '30mm x 30mm',
          printableCard: '85mm x 54mm (ID-1 / Tarjeta estándar)',
        },
      },
    });
  } catch (error) {
    console.error('getPetPrintablePass error:', error);
    return res.status(500).json({ code: 'INTERNAL_ERROR', error: 'Error al generar kit de placa QR.' });
  }
}

/**
 * Purchase an individual QR plate for a single pet:
 * - Digital High-Res Kit: $4.500 CLP
 * - Engraved Metal Physical Plate + Shipping: $7.990 CLP
 */
export async function purchasePetPlate(req: AuthenticatedRequest, res: Response) {
  if (!req.user) {
    return res.status(401).json({ code: 'UNAUTHORIZED', error: 'No autenticado.' });
  }

  try {
    const petId = String(req.params.petId);
    const { variant, shippingAddress } = req.body || {};
    const isPhysical = variant === 'physical';

    if (isPhysical && (!shippingAddress || String(shippingAddress).trim().length < 5)) {
      return res.status(400).json({
        code: 'SHIPPING_ADDRESS_REQUIRED',
        error: 'Ingresa la dirección de envío completa para despachar tu placa metálica grabada.',
      });
    }

    const petRow = await prisma.pet.findUnique({
      where: { id: petId },
      select: { id: true, ownerId: true, coOwnerEmails: true },
    });
    if (!petRow) {
      return res.status(404).json({ code: 'NOT_FOUND', error: 'Mascota no encontrada.' });
    }

    if (!hasPetAccess(petRow, req.user)) {
      return res.status(403).json({ code: 'FORBIDDEN', error: 'No tienes permisos sobre esta mascota.' });
    }

    const priceClp = isPhysical ? 7990 : 4500;
    const updatedRow = await prisma.pet.update({
      where: { id: petId },
      data: {
        hasPurchasedPlate: true,
        ...(isPhysical
          ? {
              hasPhysicalPlateOrder: true,
              plateShippingAddress: String(shippingAddress).trim(),
            }
          : {}),
      },
    });

    return res.json({
      message: isPhysical
        ? `¡Placa metálica grabada ($7.990 CLP) solicitada con envío a domicilio y QR digital habilitado para ${updatedRow.name}!`
        : `¡Placa QR oficial ($4.500 CLP) activada para ${updatedRow.name}! Descarga tu QR para habilitar el Radio Hogar.`,
      priceClp,
      pet: mapPet(updatedRow),
    });
  } catch (error) {
    console.error('purchasePetPlate error:', error);
    return res.status(500).json({ code: 'INTERNAL_ERROR', error: 'Error al procesar activación de placa.' });
  }
}

/**
 * Confirms that the tutor has downloaded or printed the pet's QR tag.
 * Required prerequisite before enabling "Activar radio hogar".
 */
export async function confirmQrDownload(req: AuthenticatedRequest, res: Response) {
  if (!req.user) {
    return res.status(401).json({ code: 'UNAUTHORIZED', error: 'No autenticado.' });
  }

  try {
    const petId = String(req.params.petId);
    const petRow = await prisma.pet.findUnique({
      where: { id: petId },
      select: {
        id: true,
        ownerId: true,
        coOwnerEmails: true,
        hasPurchasedPlate: true,
        owner: { select: { subscriptionTier: true, role: true } },
      },
    });

    if (!petRow) {
      return res.status(404).json({ code: 'NOT_FOUND', error: 'Mascota no encontrada.' });
    }

    if (!hasPetAccess(petRow, req.user)) {
      return res.status(403).json({ code: 'FORBIDDEN', error: 'No tienes permisos sobre esta mascota.' });
    }

    const isEligible =
      Boolean(petRow.hasPurchasedPlate) ||
      isPaidTier(req.user.subscriptionTier, req.user.role) ||
      isPaidTier(petRow.owner?.subscriptionTier, petRow.owner?.role);

    if (!isEligible) {
      return res.status(403).json({
        code: 'SUBSCRIPTION_LIMIT_REACHED',
        error: 'Debes adquirir la Placa QR ($4.500 CLP) o contar con Plan Tutor Pro para descargar el código QR.',
      });
    }

    const updatedRow = await prisma.pet.update({
      where: { id: petId },
      data: { hasDownloadedQr: true },
    });

    return res.json({
      message: `¡QR descargado! Ya puedes usar el botón "Activar radio hogar" para ${updatedRow.name}.`,
      pet: mapPet(updatedRow),
    });
  } catch (error) {
    console.error('confirmQrDownload error:', error);
    return res.status(500).json({ code: 'INTERNAL_ERROR', error: 'Error al registrar descarga de QR.' });
  }
}

/**
 * Toggles the Green Home Presence Radar ("Activar radio hogar" — 150m green zone on map).
 * Domain invariants strictly enforced:
 * 1. User must have paid plan (Pro / Annual / Manada) OR purchased QR plate.
 * 2. Pet's QR must have been downloaded/printed (hasDownloadedQr === true).
 * 3. Pet must currently be safe at home (isLost === false).
 */
export async function toggleHomeRadio(req: AuthenticatedRequest, res: Response) {
  if (!req.user) {
    return res.status(401).json({ code: 'UNAUTHORIZED', error: 'No autenticado.' });
  }

  try {
    const petId = String(req.params.petId);
    const petRow = await prisma.pet.findUnique({
      where: { id: petId },
      select: {
        id: true,
        ownerId: true,
        coOwnerEmails: true,
        hasPurchasedPlate: true,
        hasDownloadedQr: true,
        isLost: true,
        homeLatitude: true,
        homeLongitude: true,
        homeRadioActive: true,
        owner: { select: { subscriptionTier: true, role: true } },
      },
    });

    if (!petRow) {
      return res.status(404).json({ code: 'NOT_FOUND', error: 'Mascota no encontrada.' });
    }

    if (!hasPetAccess(petRow, req.user)) {
      return res.status(403).json({ code: 'FORBIDDEN', error: 'No tienes permisos sobre esta mascota.' });
    }

    const isPaidOrPlate =
      Boolean(petRow.hasPurchasedPlate) ||
      isPaidTier(req.user.subscriptionTier, req.user.role) ||
      isPaidTier(petRow.owner?.subscriptionTier, petRow.owner?.role);

    if (!isPaidOrPlate) {
      return res.status(403).json({
        code: 'SUBSCRIPTION_LIMIT_REACHED',
        error: 'El servicio "Radio Hogar" es exclusivo para quienes compran la Placa QR ($4.500 CLP) o activan el Plan Tutor Pro.',
      });
    }

    if (!petRow.hasDownloadedQr) {
      return res.status(400).json({
        code: 'QR_DOWNLOAD_REQUIRED',
        error: 'Primero debes descargar o imprimir la Placa QR para colocarla en el collar antes de activar el Radio Hogar.',
      });
    }

    if (petRow.isLost) {
      return res.status(400).json({
        code: 'PET_IS_LOST',
        error: 'Tu mascota figura como perdida actualmente. Márcala como recuperada antes de activar el Radio Hogar verde.',
      });
    }

    if (!isValidCoordinates(petRow.homeLatitude, petRow.homeLongitude)) {
      return res.status(400).json({
        code: 'INVALID_HOME_COORDINATES',
        error: 'Configura una ubicación de hogar válida para la mascota antes de activar el Radio Hogar.',
      });
    }

    const nextActive = !petRow.homeRadioActive;
    const updatedRow = await prisma.pet.update({
      where: { id: petId },
      data: { homeRadioActive: nextActive },
    });

    const mapped = mapPet(updatedRow);
    emitSocketEvent('pet:home-radio:updated', mapped);

    return res.json({
      message: nextActive
        ? `🟢 Radio Hogar activado para ${mapped.name}. Se muestra en verde en el mapa (150m); si sale de la zona, pasará automáticamente a mascota perdida.`
        : `Radio Hogar desactivado para ${mapped.name}.`,
      pet: mapped,
    });
  } catch (error) {
    console.error('toggleHomeRadio error:', error);
    return res.status(500).json({ code: 'INTERNAL_ERROR', error: 'Error al cambiar estado del Radio Hogar.' });
  }
}

/**
 * One-time Emergency Boost: "Alerta Roja 72h" ($1.990 CLP)
 * Highlights the lost pet pin with high-priority pulsing red alert for 72 hours and sends massive 5km Push.
 */
export async function activateRedAlert72h(req: AuthenticatedRequest, res: Response) {
  if (!req.user) {
    return res.status(401).json({ code: 'UNAUTHORIZED', error: 'No autenticado.' });
  }

  try {
    const petId = String(req.params.petId);
    const petRow = await prisma.pet.findUnique({
      where: { id: petId },
      select: {
        id: true,
        ownerId: true,
        coOwnerEmails: true,
        lostSince: true,
        owner: { select: { subscriptionTier: true, role: true } },
      },
    });

    if (!petRow) {
      return res.status(404).json({ code: 'NOT_FOUND', error: 'Mascota no encontrada.' });
    }

    if (!hasPetAccess(petRow, req.user)) {
      return res.status(403).json({ code: 'FORBIDDEN', error: 'No tienes permisos sobre esta mascota.' });
    }

    const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);
    const updatedRow = await prisma.pet.update({
      where: { id: petId },
      data: {
        isLost: true,
        lostSince: petRow.lostSince ?? new Date(),
        homeRadioActive: false,
        redAlertUntil: expiresAt,
      },
    });

    const pet = mapPet(updatedRow);
    const ownerPaid = isPaidTier(petRow.owner?.subscriptionTier, petRow.owner?.role);
    const baseRadius = calculateEstimatedRadius(pet.species, pet.size, pet.lostSince!);
    const radiusData = scaleRadarForPlan(baseRadius, ownerPaid, true);

    broadcastRadarWave({
      type: 'lost_pet',
      title: `🔥 ALERTA ROJA 72H: ¡AYUDA A ENCONTRAR A ${pet.name.toUpperCase()}!`,
      message: `Difusión prioritaria activada en toda la comuna (${pet.homeAddress}). Radio activo: ${radiusData.formattedRadius}.`,
      latitude: pet.lastSeenLatitude ?? pet.homeLatitude,
      longitude: pet.lastSeenLongitude ?? pet.homeLongitude,
      radiusMeters: Math.max(5000, radiusData.radiusMeters),
      data: {
        petId: pet.id,
        petName: pet.name,
        photoUrl: pet.photoUrl,
        species: pet.species,
        breed: pet.breed,
        centerLatitude: pet.lastSeenLatitude ?? pet.homeLatitude,
        centerLongitude: pet.lastSeenLongitude ?? pet.homeLongitude,
        homeAddress: pet.homeAddress,
        daysLost: radiusData.daysLost,
        radiusMeters: radiusData.radiusMeters,
        formattedRadius: radiusData.formattedRadius,
        lostSince: pet.lostSince,
        rewardAmount: pet.rewardAmount,
        ownerId: pet.ownerId,
        isRedAlertActive: true,
        redAlertUntil: expiresAt.toISOString(),
      },
    });

    // Resolve household IDs and dispatch Web Push asynchronously (non-blocking)
    void (async () => {
      const householdIds = await resolveHouseholdUserIds(pet.ownerId, pet.coOwnerEmails);
      await sendPushByProximity(
        pet.lastSeenLatitude ?? pet.homeLatitude,
        pet.lastSeenLongitude ?? pet.homeLongitude,
        5000,
        {
          title: `🔥 ALERTA ROJA 72H en tu barrio: ${pet.name}`,
          body: `${pet.breed} extraviado cerca de ${pet.homeAddress}. Toca para ayudar a su familia.`,
          url: `/p/${pet.id}`,
          tag: `red-alert-${pet.id}`,
          urgent: true,
          type: 'lost_pet',
        },
        householdIds
      );
    })().catch((err) => {
      console.warn('⚠️ [RedAlert72h] Error enviando push de Alerta Roja:', err);
    });

    return res.json({
      message: `🔥 ¡Alerta Roja 72h ($1.990 CLP) activada para ${pet.name}! Pin resaltado y alerta push enviada en 5 km a la redonda.`,
      priceClp: 1990,
      pet: {
        ...pet,
        radar: radiusData,
      },
    });
  } catch (error) {
    console.error('activateRedAlert72h error:', error);
    return res.status(500).json({ code: 'INTERNAL_ERROR', error: 'Error al activar Alerta Roja 72h.' });
  }
}

/**
 * Unlocks the automatic Social Media & Printable A4 Poster/Flyer generator ($990 CLP for Free tier, $0 included in Pro/Anual/Manada).
 */
export async function unlockPetFlyer(req: AuthenticatedRequest, res: Response) {
  if (!req.user) {
    return res.status(401).json({ code: 'UNAUTHORIZED', error: 'No autenticado.' });
  }

  try {
    const petId = String(req.params.petId);
    const petRow = await prisma.pet.findUnique({
      where: { id: petId },
      select: {
        id: true,
        ownerId: true,
        coOwnerEmails: true,
        owner: { select: { subscriptionTier: true, role: true } },
      },
    });

    if (!petRow) {
      return res.status(404).json({ code: 'NOT_FOUND', error: 'Mascota no encontrada.' });
    }

    if (!hasPetAccess(petRow, req.user)) {
      return res.status(403).json({ code: 'FORBIDDEN', error: 'No tienes permisos sobre esta mascota.' });
    }

    const isIncludedFree =
      isPaidTier(req.user.subscriptionTier, req.user.role) ||
      isPaidTier(petRow.owner?.subscriptionTier, petRow.owner?.role);

    const updatedRow = await prisma.pet.update({
      where: { id: petId },
      data: { hasPurchasedFlyer: true },
    });

    return res.json({
      message: isIncludedFree
        ? `Afiche oficial desbloqueado gratis con tu suscripción.`
        : `¡Afiche / Flyer automático ($990 CLP) desbloqueado para ${updatedRow.name}!`,
      priceClp: isIncludedFree ? 0 : 990,
      pet: mapPet(updatedRow),
    });
  } catch (error) {
    console.error('unlockPetFlyer error:', error);
    return res.status(500).json({ code: 'INTERNAL_ERROR', error: 'Error al habilitar el afiche automático.' });
  }
}

/**
 * Public QR Scan Geofence & Location Alert:
 * Triggered when someone scans a pet's physical QR collar tag and shares GPS coordinates.
 * If the pet leaves its 150m safe home radius, it AUTOMATICALLY transitions to LOST (isLost = true)
 * and turns OFF the green Home Presence Radar (homeRadioActive = false).
 */
export async function reportPublicQrScanLocation(req: Request, res: Response) {
  try {
    const petId = String(req.params.petId);
    const { latitude, longitude, address } = req.body;

    if (latitude === undefined || longitude === undefined) {
      return res.status(400).json({
        code: 'MISSING_FIELDS',
        error: 'Coordenadas GPS requeridas para enviar alerta de ubicación.',
      });
    }

    const latNum = Number(latitude);
    const lngNum = Number(longitude);
    if (!isValidCoordinates(latNum, lngNum)) {
      return res.status(400).json({
        code: 'INVALID_COORDINATES',
        error: 'Coordenadas GPS fuera de rango válido.',
      });
    }

    const petRow = await prisma.pet.findUnique({
      where: { id: petId },
      select: {
        id: true,
        ownerId: true,
        name: true,
        species: true,
        breed: true,
        photoUrl: true,
        homeLatitude: true,
        homeLongitude: true,
        hasPurchasedPlate: true,
        lostSince: true,
        coOwnerEmails: true,
        owner: {
          select: { email: true, phone: true, subscriptionTier: true, role: true },
        },
      },
    });

    if (!petRow) {
      return res.status(404).json({
        code: 'NOT_FOUND',
        error: 'Mascota no encontrada en el registro de UbicaDog.',
      });
    }

    const distanceFromHomeMeters = calculateDistanceMeters(
      petRow.homeLatitude,
      petRow.homeLongitude,
      latNum,
      lngNum
    );

    const ownerPaid = isPaidTier(petRow.owner?.subscriptionTier, petRow.owner?.role);
    const isProtected = Boolean(petRow.hasPurchasedPlate || ownerPaid);
    const escapedSafePerimeter = isProtected && distanceFromHomeMeters > SAFE_HOME_PERIMETER_METERS;
    const formattedDistance =
      distanceFromHomeMeters >= 1000
        ? `${(distanceFromHomeMeters / 1000).toFixed(1)} km`
        : `${distanceFromHomeMeters} m`;

    const scanAddress =
      address || `Escaneo de Placa QR (${latNum.toFixed(4)}, ${lngNum.toFixed(4)})`;

    const lostSinceDate = petRow.lostSince ?? new Date();

    const [updatedPetRow, createdSightingRow] = await prisma.$transaction([
      prisma.pet.update({
        where: { id: petRow.id },
        data: escapedSafePerimeter
          ? {
              lastSeenLatitude: latNum,
              lastSeenLongitude: lngNum,
              isLost: true,
              lostSince: lostSinceDate,
              homeRadioActive: false, // Turn OFF green home radar automatically on escape!
            }
          : {
              lastSeenLatitude: latNum,
              lastSeenLongitude: lngNum,
            },
      }),
      prisma.sighting.create({
        data: {
          id: `sight_qr_${Date.now()}`,
          reporterName: 'Escaneo Placa QR',
          species: petRow.species,
          breed: petRow.breed,
          collarStatus: 'with_collar',
          condition: escapedSafePerimeter ? 'wandering' : 'healthy',
          photoUrl: petRow.photoUrl,
          latitude: latNum,
          longitude: lngNum,
          address: scanAddress,
          seenAt: new Date(),
          notes: escapedSafePerimeter
            ? `🚨 FUGA DE RADIO HOGAR: Placa QR de ${petRow.name} escaneada a ${formattedDistance} de casa (fuera del radio de ${SAFE_HOME_PERIMETER_METERS}m). Marcada automáticamente como perdida.`
            : `Placa QR de ${petRow.name} escaneada a ${formattedDistance} de su hogar.`,
          contactPhone: petRow.owner?.phone || null,
          status: 'active',
        },
      }),
    ]);

    const updatedPet = mapPet(updatedPetRow);
    const sighting = mapSighting(createdSightingRow);

    if (escapedSafePerimeter) {
      emitSocketEvent('pet:home-radio:updated', updatedPet);

      const baseRadius = calculateEstimatedRadius(updatedPet.species, updatedPet.size, lostSinceDate.toISOString());
      const radiusData = scaleRadarForPlan(baseRadius, ownerPaid, Boolean(updatedPet.isRedAlertActive));

      broadcastRadarWave({
        type: 'perimeter_escape',
        title: `🚨 ¡${petRow.name.toUpperCase()} ABANDONÓ EL RADIO HOGAR!`,
        message: `Placa QR escaneada a ${formattedDistance} de casa. El Radio Hogar verde se apagó y ${petRow.name} pasó automáticamente a Mascota Perdida.`,
        latitude: latNum,
        longitude: lngNum,
        radiusMeters: Math.max(1000, radiusData.radiusMeters),
        data: {
          ...sighting,
          petId: petRow.id,
          petName: petRow.name,
          distanceFromHomeMeters,
          safePerimeterMeters: SAFE_HOME_PERIMETER_METERS,
          autoMarkedLost: true,
        },
      });

      broadcastRadarWave({
        type: 'lost_pet',
        title: `🚨 BÚSQUEDA AUTOMÁTICA ACTIVADA: ${petRow.name.toUpperCase()}`,
        message: `${petRow.name} salió del perímetro de ${SAFE_HOME_PERIMETER_METERS}m. Última ubicación: ${scanAddress}.`,
        latitude: latNum,
        longitude: lngNum,
        radiusMeters: radiusData.radiusMeters,
        data: {
          petId: updatedPet.id,
          petName: updatedPet.name,
          photoUrl: updatedPet.photoUrl,
          species: updatedPet.species,
          breed: updatedPet.breed,
          centerLatitude: latNum,
          centerLongitude: lngNum,
          homeAddress: updatedPet.homeAddress,
          daysLost: radiusData.daysLost,
          radiusMeters: radiusData.radiusMeters,
          formattedRadius: radiusData.formattedRadius,
          lostSince: lostSinceDate.toISOString(),
          rewardAmount: updatedPet.rewardAmount,
          ownerId: updatedPet.ownerId,
          isRedAlertActive: updatedPet.isRedAlertActive,
        },
      });

      void (async () => {
        const householdIds = await resolveHouseholdUserIds(petRow.ownerId, petRow.coOwnerEmails);
        const householdEmails = [petRow.owner?.email || '', ...(petRow.coOwnerEmails || [])].filter(Boolean);
        await Promise.all([
          sendPushToUsers(householdIds, {
            title: `🚨 ¡${petRow.name} salió del Radio Hogar!`,
            body: `Escanearon su QR a ${formattedDistance} de casa. Se apagó el Radio Hogar y pasó automáticamente a Mascota Perdida.`,
            url: '/',
            tag: `escape-${petRow.id}`,
            urgent: true,
            type: 'perimeter_escape',
          }),
          sendPushByProximity(
            latNum,
            lngNum,
            ownerPaid ? 5000 : 2000,
            {
              title: `🐾 Mascota con placa fuera de su hogar (${formattedDistance})`,
              body: `${petRow.name} (${petRow.breed}) fue detectado en ${scanAddress}.`,
              url: '/',
              tag: `escape-near-${petRow.id}`,
              urgent: true,
              type: 'perimeter_escape',
            },
            householdIds
          ),
          sendPerimeterEscapeAlertEmail({
            toEmails: householdEmails,
            petName: petRow.name,
            petId: petRow.id,
            distanceFormatted: formattedDistance,
            scanAddress,
            latitude: latNum,
            longitude: lngNum,
          }),
        ]);
      })().catch((err) => {
        console.warn('⚠️ [QrScan] Error enviando push/email de fuga perimetral:', err);
      });
    } else {
      broadcastRadarWave({
        type: 'sighting',
        title: `📍 Placa QR escaneada: ${petRow.name}`,
        message: `Ubicación enviada desde ${scanAddress} (a ${formattedDistance} del hogar).`,
        latitude: latNum,
        longitude: lngNum,
        radiusMeters: 800,
        data: sighting,
      });

      void (async () => {
        const householdIds = await resolveHouseholdUserIds(petRow.ownerId, petRow.coOwnerEmails);
        await sendPushToUsers(householdIds, {
          title: `📍 Escanearon la placa QR de ${petRow.name}`,
          body: `Ubicación detectada a ${formattedDistance} de tu hogar (${scanAddress}).`,
          url: '/',
          tag: `scan-${petRow.id}`,
          urgent: false,
          type: 'sighting',
        });
      })().catch((err) => {
        console.warn('⚠️ [QrScan] Error enviando push de escaneo:', err);
      });
    }

    return res.status(201).json({
      message: escapedSafePerimeter
        ? `¡Alerta de fuga activada! ${petRow.name} está a ${formattedDistance} de su hogar (fuera de los ${SAFE_HOME_PERIMETER_METERS}m), por lo que pasó automáticamente a Mascota Perdida y se notificó a sus tutores.`
        : `¡Ubicación enviada al dueño! ${petRow.name} fue ubicado dentro del rango cercano (${formattedDistance} de casa).`,
      escapedSafePerimeter,
      autoMarkedLost: escapedSafePerimeter,
      distanceFromHomeMeters,
      safePerimeterMeters: SAFE_HOME_PERIMETER_METERS,
      sighting,
    });
  } catch (error) {
    console.error('reportPublicQrScanLocation error:', error);
    return res.status(500).json({
      code: 'INTERNAL_ERROR',
      error: 'Error al registrar alerta de escaneo QR.',
    });
  }
}
