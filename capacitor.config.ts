import { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.kesia.college.nursing.cbt',
  appName: 'Kesia Nursing CBT',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    cleartext: true, // Allow HTTP for development/internal servers
  }
};

export default config;
