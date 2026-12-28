/**
 * Dynamic Expo configuration extending mobile/app.json.
 * Injects Google Maps API keys securely from environment variables at build time
 * (never hardcode real API keys inside app.json).
 */
module.exports = ({ config }) => {
  const androidGoogleMapsApiKey =
    process.env.GOOGLE_MAPS_ANDROID_API_KEY ||
    process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ||
    undefined;

  const iosGoogleMapsApiKey =
    process.env.GOOGLE_MAPS_IOS_API_KEY ||
    process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ||
    undefined;

  const webAppUrl = (process.env.EXPO_PUBLIC_WEB_URL || 'https://ubicadog.cl').replace(/\/+$/, '');

  const plugins = Array.isArray(config.plugins) ? [...config.plugins] : [];
  if (androidGoogleMapsApiKey || iosGoogleMapsApiKey) {
    const mapsPluginConfig = {};
    if (androidGoogleMapsApiKey) {
      mapsPluginConfig.androidGoogleMapsApiKey = androidGoogleMapsApiKey;
    }
    if (iosGoogleMapsApiKey) {
      mapsPluginConfig.iosGoogleMapsApiKey = iosGoogleMapsApiKey;
    }
    plugins.push(['react-native-maps', mapsPluginConfig]);
  }

  return {
    ...config,
    ios: {
      ...config.ios,
      config: {
        ...(config.ios?.config || {}),
        ...(iosGoogleMapsApiKey ? { googleMapsApiKey: iosGoogleMapsApiKey } : {}),
      },
    },
    android: {
      ...config.android,
      config: {
        ...(config.android?.config || {}),
        ...(androidGoogleMapsApiKey
          ? { googleMaps: { apiKey: androidGoogleMapsApiKey } }
          : {}),
      },
    },
    plugins,
    extra: {
      ...(config.extra || {}),
      webAppUrl,
      privacyPolicyUrl: `${webAppUrl}/privacy`,
      termsUrl: `${webAppUrl}/terms`,
    },
  };
};
