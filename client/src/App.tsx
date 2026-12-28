import React, { useState, useEffect, useCallback } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Box, Paper, CircularProgress, Typography, Fade } from '@mui/material';
import { AppThemeProvider } from './theme/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Navbar } from './components/Navbar';
import { ProximityAlertSnackbar } from './components/Alerts/ProximityAlertSnackbar';
import { QuickSightingDialog } from './components/Pets/QuickSightingDialog';

import { MapPage } from './pages/MapPage';
import { MyPetsPage } from './pages/MyPetsPage';
import { SightingsPage } from './pages/SightingsPage';
import { PricingPlansPage } from './pages/PricingPlansPage';
import { PetPublicProfilePage } from './pages/PetPublicProfilePage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { ProfilePage } from './pages/ProfilePage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { LegalPage } from './pages/LegalPage';
import { Sighting, LostRadarPet } from './types';
import { api, warmUpBackend, subscribeSlowBackendStatus } from './services/api';
import { socket } from './services/socket';
import { calculateDistanceKm } from './services/geoService';

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
};

const StaffRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user || (user.role !== 'admin' && user.role !== 'employee')) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
};

function AppContent() {
  const { user } = useAuth();
  const [quickReportOpen, setQuickReportOpen] = useState(false);
  const [lastReportedSighting, setLastReportedSighting] = useState<Sighting | null>(null);
  const [sightingsList, setSightingsList] = useState<Sighting[]>([]);
  const [lostPetsList, setLostPetsList] = useState<LostRadarPet[]>([]);
  const [detectedCoords, setDetectedCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [backendSlow, setBackendSlow] = useState(false);

  // Proactively wake up the cloud backend on mount and when user returns to the tab after idle
  useEffect(() => {
    warmUpBackend();
    const unsubscribeSlow = subscribeSlowBackendStatus(setBackendSlow);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        warmUpBackend();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      unsubscribeSlow();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const activeAnchorCoords =
    detectedCoords ||
    (user?.homeLatitude !== undefined && user?.homeLongitude !== undefined
      ? { lat: user.homeLatitude, lng: user.homeLongitude }
      : null);

  const fetchAlertCounts = useCallback(async () => {
    try {
      const [sightingsRes, radarRes] = await Promise.all([
        api.get('/sightings'),
        api.get('/pets/radar-active'),
      ]);
      setSightingsList(sightingsRes.data.sightings || []);
      setLostPetsList(radarRes.data.radarPets || []);
    } catch {
      // Silent background sync for navbar counter
    }
  }, []);

  useEffect(() => {
    void fetchAlertCounts();

    const handleSightingNew = (newSighting: Sighting) => {
      setSightingsList((prev) => [newSighting, ...prev.filter((s) => s.id !== newSighting.id)]);
    };

    const handleRadarWave = (payload: any) => {
      if ((payload.type === 'sighting' || payload.type === 'perimeter_escape') && payload.data) {
        setSightingsList((prev) => [payload.data, ...prev.filter((s) => s.id !== payload.data.id)]);
      } else if (payload.type === 'lost_pet' && payload.data) {
        void fetchAlertCounts();
      }
    };

    const handleResumeSync = () => {
      if (document.visibilityState === 'visible') {
        void fetchAlertCounts();
      }
    };

    socket.on('sighting:new', handleSightingNew);
    socket.on('radar:wave', handleRadarWave);
    document.addEventListener('visibilitychange', handleResumeSync);

    return () => {
      socket.off('sighting:new', handleSightingNew);
      socket.off('radar:wave', handleRadarWave);
      document.removeEventListener('visibilitychange', handleResumeSync);
    };
  }, [fetchAlertCounts]);

  // Passive GPS detection if user already granted permission and has no home coords
  useEffect(() => {
    if (!user?.homeLatitude && navigator.permissions && navigator.geolocation) {
      navigator.permissions
        .query({ name: 'geolocation' })
        .then((res) => {
          if (res.state === 'granted') {
            navigator.geolocation.getCurrentPosition(
              (pos) => {
                setDetectedCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
              },
              () => {}
            );
          }
        })
        .catch(() => {});
    }
  }, [user?.homeLatitude]);

  // Count real active alerts near the user's region/city (50 km) when anchored, or total active if unanchored
  const localSightingsCount = activeAnchorCoords
    ? sightingsList.filter(
        (s) => calculateDistanceKm(activeAnchorCoords.lat, activeAnchorCoords.lng, s.latitude, s.longitude) <= 50
      ).length
    : sightingsList.length;

  const localLostCount = activeAnchorCoords
    ? lostPetsList.filter(
        (p) =>
          calculateDistanceKm(activeAnchorCoords.lat, activeAnchorCoords.lng, p.centerLatitude, p.centerLongitude) <= 50
      ).length
    : lostPetsList.length;

  const realActiveCount = localSightingsCount + localLostCount;

  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', bgcolor: 'background.default' }}>
      <Navbar onOpenQuickReport={() => setQuickReportOpen(true)} activeLostCount={realActiveCount} />
      <ProximityAlertSnackbar />

      {/* Subtle non-blocking cloud wakeup banner if Render Free takes >3.2s */}
      <Fade in={backendSlow} unmountOnExit>
        <Box
          role="status"
          aria-live="polite"
          sx={{
            position: 'fixed',
            bottom: 16,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 1400,
            pointerEvents: 'none',
            maxWidth: 'calc(100vw - 32px)',
          }}
        >
          <Paper
            elevation={6}
            sx={{
              px: 2,
              py: 1,
              borderRadius: 99,
              display: 'flex',
              alignItems: 'center',
              gap: 1.2,
              bgcolor: 'primary.main',
              color: 'primary.contrastText',
            }}
          >
            <CircularProgress size={16} color="inherit" />
            <Typography variant="caption" fontWeight={700} noWrap>
              Conectando con el servidor en la nube...
            </Typography>
          </Paper>
        </Box>
      </Fade>

      <Box component="main" sx={{ flexGrow: 1 }}>
        <Routes>
          <Route
            path="/"
            element={
              <MapPage
                onOpenQuickReport={() => setQuickReportOpen(true)}
                lastReportedSighting={lastReportedSighting}
                onActiveCoordsChange={setDetectedCoords}
              />
            }
          />
          <Route
            path="/sightings"
            element={
              <SightingsPage
                onOpenQuickReport={() => setQuickReportOpen(true)}
                lastReportedSighting={lastReportedSighting}
              />
            }
          />
          <Route path="/veterinaries" element={<Navigate to="/" replace />} />
          <Route path="/pricing" element={<PricingPlansPage />} />
          {/* Public Smart QR Emergency Profile */}
          <Route path="/p/:petId" element={<PetPublicProfilePage />} />
          <Route
            path="/my-pets"
            element={
              <ProtectedRoute>
                <MyPetsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <ProfilePage />
              </ProtectedRoute>
            }
          />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/employee-login" element={<Navigate to="/login" replace />} />
          <Route
            path="/admin"
            element={
              <StaffRoute>
                <AdminDashboardPage />
              </StaffRoute>
            }
          />
          <Route path="/privacy" element={<LegalPage section="privacy" />} />
          <Route path="/terms" element={<LegalPage section="terms" />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Box>

      {/* Global Quick Sighting Street Dialog */}
      <QuickSightingDialog
        open={quickReportOpen}
        onClose={() => setQuickReportOpen(false)}
        onSightingCreated={(newSighting) => {
          if (newSighting) {
            setLastReportedSighting(newSighting);
            setSightingsList((prev) => [newSighting, ...prev.filter((s) => s.id !== newSighting.id)]);
          }
        }}
      />
    </Box>
  );
}

export default function App() {
  return (
    <AppThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <AppContent />
        </BrowserRouter>
      </AuthProvider>
    </AppThemeProvider>
  );
}
