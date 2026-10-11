export {};

declare global {
  interface Window {
    WebToApk?: {
      getAppVersion?: () => string;
      startBackgroundService?: (optionsJson: string) => string;
      stopBackgroundService?: () => boolean;
      isBackgroundServiceRunning?: () => boolean;
    };
  }
}
