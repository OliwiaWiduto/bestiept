import type { CapacitorConfig } from '@capacitor/cli'

// The iPhone app: the same app as the website, built into dist/ and shipped inside a native shell (ios/).
const config: CapacitorConfig = {
  appId: 'com.bestiept.app',
  appName: 'BestiePT',
  webDir: 'dist',
  backgroundColor: '#FFF8F3',
  ios: { contentInset: 'never' },
  plugins: {
    SplashScreen: { launchAutoHide: false, backgroundColor: '#F6DFD2', showSpinner: false },
    PushNotifications: { presentationOptions: ['banner', 'list', 'sound'] },
  },
}
export default config
