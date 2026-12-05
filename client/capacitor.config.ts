import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.offlinepay.demo',
  appName: 'OfflinePay',
  webDir: 'dist',
  server: {
    // http://localhost is still a secure context (WebCrypto works) and can call the LAN http backend
    androidScheme: 'http',
    cleartext: true,
  },
};

export default config;
