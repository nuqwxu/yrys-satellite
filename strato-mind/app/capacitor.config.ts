import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'kz.yrys.stratomind',
  appName: 'STRATO-MIND',
  webDir: 'dist',
  backgroundColor: '#0a0f1a',
  // Сервер наземной станции работает в локальной сети по http/ws без шифрования.
  // Схема http разрешает приложению подключаться к ws://IP-ноутбука:8000 (иначе — mixed content).
  server: { androidScheme: 'http', cleartext: true },
  android: { allowMixedContent: true },
  ios: { contentInset: 'never' },
};

export default config;
