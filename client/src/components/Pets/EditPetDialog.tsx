import React, { useState, useEffect, useRef } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Button,
  Box,
  Typography,
  Grid,
  MenuItem,
  CircularProgress,
  Alert,
  IconButton,
  FormControlLabel,
  Switch,
  Chip,
  Divider,
} from '@mui/material';
import {
  Close as CloseIcon,
  Edit as EditIcon,
  MyLocation as GpsIcon,
  PhotoCamera as CameraIcon,
  Collections as GalleryIcon,
  Group as FamilyIcon,
} from '@mui/icons-material';
import { api, getApiErrorMessage } from '../../services/api';
import { Pet, Species, PetSize } from '../../types';
import {
  getUserCoordinates,
  reverseGeocode,
  formatGpsAccuracyFeedback,
} from '../../services/geoService';
import { AddressAutocompleteField } from '../Common/AddressAutocompleteField';
import { PetPhotoFrame } from '../Common/PetPhotoFrame';
import { compressImage } from '../../utils/imageCompressor';
import { useAuth } from '../../context/AuthContext';

interface EditPetDialogProps {
  open: boolean;
  pet: Pet | null;
  onClose: () => void;
  onPetUpdated: (updatedPet?: Pet) => void;
}

export const EditPetDialog: React.FC<EditPetDialogProps> = ({
  open,
  pet,
  onClose,
  onPetUpdated,
}) => {
  const { user } = useAuth();
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState('');
  const [species, setSpecies] = useState<Species>('dog');
  const [breed, setBreed] = useState('');
  const [age, setAge] = useState<number | ''>('');
  const [size, setSize] = useState<PetSize>('medium');
  const [color, setColor] = useState('');
  const [microchipNumber, setMicrochipNumber] = useState('');
  const [collarDetails, setCollarDetails] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [homeAddress, setHomeAddress] = useState('');
  const [homeLatitude, setHomeLatitude] = useState(-33.4372);
  const [homeLongitude, setHomeLongitude] = useState(-70.627);
  const [description, setDescription] = useState('');
  const [rewardAmount, setRewardAmount] = useState<number | ''>('');
  const [vaccines, setVaccines] = useState('');
  const [allergies, setAllergies] = useState('');
  const [sterilized, setSterilized] = useState(false);
  const [coOwnersInput, setCoOwnersInput] = useState('');

  const [saving, setSaving] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsFeedback, setGpsFeedback] = useState<{
    severity: 'success' | 'info' | 'warning';
    label: string;
  } | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isFamilyPlan = user?.subscriptionTier === 'family_pack' || user?.role === 'admin';

  useEffect(() => {
    if (pet && open) {
      setName(pet.name || '');
      setSpecies(pet.species || 'dog');
      setBreed(pet.breed || '');
      setAge(pet.age ?? '');
      setSize(pet.size || 'medium');
      setColor(pet.color || '');
      setMicrochipNumber(pet.microchipNumber || '');
      setCollarDetails(pet.collarDetails || '');
      setPhotoUrl(pet.photoUrl || '');
      setHomeAddress(pet.homeAddress || '');
      setHomeLatitude(pet.homeLatitude);
      setHomeLongitude(pet.homeLongitude);
      setDescription(pet.description || '');
      setRewardAmount(pet.rewardAmount ?? '');
      setVaccines(pet.medicalRecord?.vaccines?.join(', ') || '');
      setAllergies(pet.medicalRecord?.allergies || '');
      setSterilized(Boolean(pet.medicalRecord?.sterilized));
      setCoOwnersInput(pet.coOwnerEmails?.join(', ') || '');
      setError(null);
      setGpsFeedback(null);
    }
  }, [pet, open]);

  const handleUseGPS = async () => {
    setLocatingGps(true);
    setError(null);
    setGpsFeedback(null);
    try {
      const coords = await getUserCoordinates({
        onProgress: (partial) => {
          setHomeLatitude(partial.lat);
          setHomeLongitude(partial.lng);
        },
      });
      setHomeLatitude(coords.lat);
      setHomeLongitude(coords.lng);
      setGpsFeedback(formatGpsAccuracyFeedback(coords));
      const street = await reverseGeocode(coords.lat, coords.lng);
      setHomeAddress(street);
    } catch (err: any) {
      setError(err.message || 'No se pudo obtener la posición GPS.');
    } finally {
      setLocatingGps(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setCompressing(true);
    setError(null);
    try {
      const compressed = await compressImage(file, {
        maxWidth: 960,
        maxHeight: 960,
        quality: 0.78,
        maxBytes: 180 * 1024,
      });
      setPhotoUrl(compressed);
    } catch {
      setError('Error al procesar la fotografía seleccionada.');
    } finally {
      setCompressing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pet) return;

    if (!name.trim()) {
      setError('El nombre de la mascota es obligatorio.');
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const parsedCoOwners = isFamilyPlan
        ? coOwnersInput
            .split(',')
            .map((s) => s.trim().toLowerCase())
            .filter(Boolean)
        : undefined;

      // Avoid re-uploading an unchanged Base64 photo blob on text/address edits
      const photoChanged = photoUrl !== (pet.photoUrl || '');

      const res = await api.put(`/pets/${pet.id}`, {
        name: name.trim(),
        species,
        breed,
        age: age === '' ? null : Number(age),
        size,
        color,
        microchipNumber,
        collarDetails,
        ...(photoChanged ? { photoUrl } : {}),
        homeLatitude,
        homeLongitude,
        homeAddress,
        description,
        rewardAmount: rewardAmount === '' ? null : Number(rewardAmount),
        vaccines: vaccines
          ? vaccines
              .split(',')
              .map((v) => v.trim())
              .filter(Boolean)
          : [],
        allergies,
        sterilized,
        ...(parsedCoOwners !== undefined ? { coOwnerEmails: parsedCoOwners } : {}),
      });

      onPetUpdated(res.data?.pet);
      onClose();
    } catch (err: unknown) {
      // Preserve form state on error per AGENTS.md invariant
      setError(getApiErrorMessage(err, 'Error al guardar los cambios de la mascota.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={saving ? undefined : onClose}
      maxWidth="md"
      fullWidth
      PaperProps={{ sx: { borderRadius: 3 } }}
    >
      <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Box display="flex" alignItems="center" gap={1}>
          <EditIcon color="primary" />
          <Typography variant="h6" fontWeight="800">
            Editar Datos de {pet?.name || 'Mascota'}
          </Typography>
        </Box>
        <IconButton onClick={onClose} disabled={saving} size="small" sx={{ minWidth: 44, minHeight: 44 }}>
          <CloseIcon />
        </IconButton>
      </DialogTitle>

      <form onSubmit={handleSubmit}>
        <DialogContent dividers>
          {error && (
            <Alert severity="error" sx={{ mb: 2.5, borderRadius: 2 }}>
              {error}
            </Alert>
          )}

          {/* Photo Preview & Upload */}
          <Box mb={3}>
            <Typography variant="subtitle2" color="primary" fontWeight="700" gutterBottom>
              Fotografía de la Mascota (Vista completa sin recortes)
            </Typography>
            {photoUrl && (
              <Box sx={{ borderRadius: 2.5, overflow: 'hidden', mb: 1.5, border: '1px solid', borderColor: 'divider' }}>
                <PetPhotoFrame src={photoUrl} alt={name || 'Mascota'} height={220} allowZoom={false} />
              </Box>
            )}

            <input
              type="file"
              accept="image/*"
              capture="environment"
              ref={cameraInputRef}
              style={{ display: 'none' }}
              onChange={handleFileChange}
            />
            <input
              type="file"
              accept="image/*"
              ref={galleryInputRef}
              style={{ display: 'none' }}
              onChange={handleFileChange}
            />

            <Box display="flex" gap={1.5} flexWrap="wrap">
              <Button
                variant="contained"
                color="primary"
                startIcon={compressing ? <CircularProgress size={16} color="inherit" /> : <CameraIcon />}
                disabled={compressing || saving}
                onClick={() => cameraInputRef.current?.click()}
                sx={{ minHeight: 44, fontWeight: 700 }}
              >
                Tomar Nueva Foto
              </Button>
              <Button
                variant="outlined"
                color="inherit"
                startIcon={<GalleryIcon />}
                disabled={compressing || saving}
                onClick={() => galleryInputRef.current?.click()}
                sx={{ minHeight: 44, fontWeight: 700 }}
              >
                Elegir de Galería
              </Button>
            </Box>
          </Box>

          <Grid container spacing={2} sx={{ mb: 2.5 }}>
            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth
                required
                label="Nombre de la mascota"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                select
                fullWidth
                label="Especie"
                value={species}
                onChange={(e) => setSpecies(e.target.value as Species)}
              >
                <MenuItem value="dog">🐶 Perro</MenuItem>
                <MenuItem value="cat">🐱 Gato</MenuItem>
                <MenuItem value="other">🐾 Otro</MenuItem>
              </TextField>
            </Grid>

            <Grid item xs={12} sm={4}>
              <TextField
                fullWidth
                label="Raza"
                value={breed}
                onChange={(e) => setBreed(e.target.value)}
              />
            </Grid>
            <Grid item xs={6} sm={4}>
              <TextField
                fullWidth
                type="number"
                label="Edad (años)"
                value={age}
                onChange={(e) => setAge(e.target.value === '' ? '' : Number(e.target.value))}
              />
            </Grid>
            <Grid item xs={6} sm={4}>
              <TextField
                select
                fullWidth
                label="Tamaño"
                value={size}
                onChange={(e) => setSize(e.target.value as PetSize)}
              >
                <MenuItem value="small">Pequeño (&lt; 10 kg)</MenuItem>
                <MenuItem value="medium">Mediano (10 - 25 kg)</MenuItem>
                <MenuItem value="large">Grande (&gt; 25 kg)</MenuItem>
              </TextField>
            </Grid>

            <Grid item xs={12} sm={4}>
              <TextField
                fullWidth
                label="Color / Señas"
                value={color}
                onChange={(e) => setColor(e.target.value)}
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField
                fullWidth
                label="Número de Microchip"
                value={microchipNumber}
                onChange={(e) => setMicrochipNumber(e.target.value)}
                placeholder="Opcional"
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField
                fullWidth
                type="number"
                label="Recompensa ofrecida (CLP)"
                value={rewardAmount}
                onChange={(e) => setRewardAmount(e.target.value === '' ? '' : Number(e.target.value))}
                placeholder="Opcional"
              />
            </Grid>

            <Grid item xs={12}>
              <TextField
                fullWidth
                label="Detalles del Collar o Placa"
                value={collarDetails}
                onChange={(e) => setCollarDetails(e.target.value)}
                placeholder="Ej. Collar azul reflectante con placa QR"
              />
            </Grid>

            <Grid item xs={12}>
              <TextField
                fullWidth
                multiline
                rows={2}
                label="Descripción adicional"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </Grid>
          </Grid>

          <Divider sx={{ my: 2 }} />

          {/* Home Anchor Location */}
          <Typography variant="subtitle2" color="primary" fontWeight="700" gutterBottom>
            Ubicación del Hogar (Centro del Radio Hogar Verde de 150m)
          </Typography>
          <Grid container spacing={2} sx={{ mb: gpsFeedback ? 1.5 : 2.5 }}>
            <Grid item xs={12} sm={8}>
              <AddressAutocompleteField
                label="Dirección del hogar *"
                placeholder="Ej. Riquelme 8297, La Florida"
                value={homeAddress}
                nearCoords={{ lat: homeLatitude, lng: homeLongitude }}
                onAddressChange={(addr) => setHomeAddress(addr)}
                onPlaceSelected={(place) => {
                  setHomeAddress(place.displayName);
                  setHomeLatitude(place.lat);
                  setHomeLongitude(place.lng);
                  setGpsFeedback(null);
                }}
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <Button
                fullWidth
                variant="outlined"
                color="secondary"
                startIcon={locatingGps ? <CircularProgress size={16} /> : <GpsIcon />}
                disabled={locatingGps || saving}
                onClick={handleUseGPS}
                sx={{ minHeight: 54, fontWeight: 700 }}
              >
                {locatingGps ? 'Refinando GPS...' : 'Actualizar con GPS'}
              </Button>
            </Grid>
          </Grid>

          {gpsFeedback && (
            <Alert severity={gpsFeedback.severity} sx={{ mb: 2, py: 0.4, borderRadius: 2 }}>
              {gpsFeedback.label}
            </Alert>
          )}

          <Divider sx={{ my: 2 }} />

          {/* Health Record */}
          <Typography variant="subtitle2" color="primary" fontWeight="700" gutterBottom>
            Ficha Médica y Vacunas
          </Typography>
          <Grid container spacing={2} sx={{ mb: 2 }}>
            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth
                label="Vacunas (separadas por coma)"
                value={vaccines}
                onChange={(e) => setVaccines(e.target.value)}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth
                label="Alergias o cuidados médicos"
                value={allergies}
                onChange={(e) => setAllergies(e.target.value)}
              />
            </Grid>
            <Grid item xs={12}>
              <FormControlLabel
                control={
                  <Switch
                    checked={sterilized}
                    onChange={(e) => setSterilized(e.target.checked)}
                    color="primary"
                  />
                }
                label="Mascota esterilizada"
              />
            </Grid>
          </Grid>

          <Divider sx={{ my: 2 }} />

          {/* Plan Manada Co-Owners Section */}
          <Box display="flex" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1} mb={1}>
            <Box display="flex" alignItems="center" gap={1}>
              <FamilyIcon color="primary" fontSize="small" />
              <Typography variant="subtitle2" fontWeight="800">
                Tutores / Cuidadores Adicionales (Plan Manada)
              </Typography>
            </Box>
            <Chip
              label={isFamilyPlan ? 'Plan Manada Activo (Hasta 3 tutores)' : 'Exclusivo Plan Manada ($4.990/mes)'}
              color={isFamilyPlan ? 'success' : 'default'}
              size="small"
              sx={{ fontWeight: 700 }}
            />
          </Box>
          <TextField
            fullWidth
            disabled={!isFamilyPlan}
            label="Correos de familiares o paseador (máx. 2 adicionales, separados por coma)"
            placeholder="pareja@correo.com, paseador@correo.com"
            value={coOwnersInput}
            onChange={(e) => setCoOwnersInput(e.target.value)}
            helperText={
              isFamilyPlan
                ? 'Las cuentas con estos correos verán la mascota y recibirán alertas Push si abandona el Radio Hogar.'
                : 'Activa el Plan Manada en Planes para vincular hasta 3 personas al cuidado de tus mascotas.'
            }
          />
        </DialogContent>

        <DialogActions sx={{ px: 3, py: 2, gap: 1 }}>
          <Button onClick={onClose} disabled={saving} color="inherit" sx={{ minHeight: 44, fontWeight: 600 }}>
            Cancelar
          </Button>
          <Button
            type="submit"
            variant="contained"
            color="primary"
            disabled={saving || compressing}
            startIcon={saving ? <CircularProgress size={18} color="inherit" /> : <EditIcon />}
            sx={{ minHeight: 44, px: 3, fontWeight: 800 }}
          >
            {saving ? 'Guardando...' : 'Guardar Cambios'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
};
