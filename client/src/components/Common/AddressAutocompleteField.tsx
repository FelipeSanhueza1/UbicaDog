import React, { useState, useEffect } from 'react';
import {
  Autocomplete,
  TextField,
  Box,
  Typography,
  Chip,
  CircularProgress,
  InputAdornment,
} from '@mui/material';
import { Home as HomeIcon, LocationOn as PinIcon } from '@mui/icons-material';
import { searchPlaces, GeocodedPlace } from '../../services/geoService';

interface AddressAutocompleteFieldProps {
  label: string;
  placeholder?: string;
  value: string;
  nearCoords?: { lat: number; lng: number } | null;
  onAddressChange: (address: string) => void;
  onPlaceSelected: (place: GeocodedPlace) => void;
  helperText?: string;
}

/**
 * Reusable address autocomplete input powered by hybrid Photon + Nominatim search
 * biased towards the user's current coordinates.
 */
export const AddressAutocompleteField: React.FC<AddressAutocompleteFieldProps> = ({
  label,
  placeholder,
  value,
  nearCoords,
  onAddressChange,
  onPlaceSelected,
  helperText,
}) => {
  const [options, setOptions] = useState<GeocodedPlace[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const trimmed = value.trim();
    if (trimmed.length < 3) {
      setOptions([]);
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      const places = await searchPlaces(trimmed, nearCoords);
      setOptions(places);
      setLoading(false);
    }, 380);

    return () => clearTimeout(timer);
  }, [value, nearCoords?.lat, nearCoords?.lng]);

  return (
    <Autocomplete
      freeSolo
      options={options}
      filterOptions={(x) => x}
      inputValue={value}
      onInputChange={(_, newInputValue, reason) => {
        if (reason === 'input' || reason === 'clear') {
          onAddressChange(newInputValue);
        }
      }}
      onChange={(_, selectedValue) => {
        if (selectedValue && typeof selectedValue !== 'string') {
          onAddressChange(selectedValue.displayName);
          onPlaceSelected(selectedValue);
        }
      }}
      getOptionLabel={(option) =>
        typeof option === 'string' ? option : option.displayName
      }
      renderOption={(props, option) => {
        const { key, ...restProps } = props as any;
        return (
          <Box
            component="li"
            key={`${option.lat}-${option.lng}-${option.displayName}`}
            {...restProps}
            sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', py: 1, minHeight: 44 }}
          >
            <Box display="flex" alignItems="center" gap={1.2} minWidth={0} flex={1}>
              <PinIcon fontSize="small" color="primary" sx={{ flexShrink: 0 }} />
              <Box minWidth={0}>
                <Typography variant="body2" fontWeight={700} noWrap>
                  {option.primaryText || option.displayName.split(',')[0]}
                </Typography>
                {option.secondaryText && (
                  <Typography variant="caption" color="text.secondary" noWrap display="block">
                    {option.secondaryText}
                  </Typography>
                )}
              </Box>
            </Box>
            {option.distanceLabel && (
              <Chip
                label={option.distanceLabel}
                size="small"
                variant="outlined"
                sx={{ ml: 1, fontSize: '0.68rem', fontWeight: 700, flexShrink: 0 }}
              />
            )}
          </Box>
        );
      }}
      renderInput={(params) => (
        <TextField
          {...params}
          fullWidth
          label={label}
          placeholder={placeholder}
          helperText={helperText}
          InputProps={{
            ...params.InputProps,
            startAdornment: (
              <InputAdornment position="start">
                <HomeIcon sx={{ color: 'text.secondary' }} fontSize="small" />
              </InputAdornment>
            ),
            endAdornment: (
              <>
                {loading ? <CircularProgress color="inherit" size={16} sx={{ mr: 1 }} /> : null}
                {params.InputProps.endAdornment}
              </>
            ),
          }}
        />
      )}
    />
  );
};
