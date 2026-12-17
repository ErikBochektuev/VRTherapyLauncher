/// <reference types="vite/client" />

interface DownloadProgress {
  received: number;
  total: number;
  percent: number | null;
}

interface ElectronAPI {
  launchGame: (gamePath: string, args?: string[]) => Promise<{ success: boolean; error?: string }>;
  downloadAndInstall: (url: string) => Promise<{ success: boolean; installPath?: string | null }>;
  onDownloadProgress: (callback: (data: DownloadProgress) => void) => () => void;
  getInstallDir: () => Promise<string | null>;
  setConfig: (patch: Record<string, unknown>) => Promise<unknown>;
}

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}

export {};