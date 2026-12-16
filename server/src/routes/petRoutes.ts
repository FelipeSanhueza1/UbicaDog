import { Router } from 'express';
import {
  getMyPets,
  registerPet,
  updatePet,
  toggleLostStatus,
  getLostPetsRadar,
  getPublicPetProfile,
  getPetPrintablePass,
  purchasePetPlate,
  confirmQrDownload,
  toggleHomeRadio,
  activateRedAlert72h,
  unlockPetFlyer,
  reportPublicQrScanLocation,
} from '../controllers/petController.js';
import { requireAuth } from '../middleware/auth.js';
import { publicQrScanRateLimiter } from '../middleware/security.js';

const router = Router();

router.get('/my-pets', requireAuth, getMyPets);
router.post('/register', requireAuth, registerPet);
router.put('/:petId', requireAuth, updatePet);
router.patch('/:petId/toggle-lost', requireAuth, toggleLostStatus);
router.get('/:petId/qr-pass', requireAuth, getPetPrintablePass);
router.post('/:petId/purchase-plate', requireAuth, purchasePetPlate);
router.post('/:petId/confirm-qr-download', requireAuth, confirmQrDownload);
router.patch('/:petId/toggle-home-radio', requireAuth, toggleHomeRadio);
router.post('/:petId/red-alert', requireAuth, activateRedAlert72h);
router.post('/:petId/unlock-flyer', requireAuth, unlockPetFlyer);
router.get('/radar-active', getLostPetsRadar);
router.get('/public/:petId', getPublicPetProfile);
router.post('/public/:petId/scan-alert', publicQrScanRateLimiter, reportPublicQrScanLocation);

export default router;
