// src/stores/game.ts
import { defineStore } from 'pinia';
import { ref } from 'vue';

export const useGameStore = defineStore('game', () => {
  const installDir = ref<string | null>(null);
  const loaded = ref(false);

  async function load() {
    installDir.value = await window.electronAPI.getInstallDir();
    loaded.value = true;
  }

  async function setInstallDir(dir: string) {
    installDir.value = dir;
    await window.electronAPI.setConfig({ installDir: dir });
  }

  return { installDir, loaded, load, setInstallDir };
});