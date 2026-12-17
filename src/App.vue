<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { useGameStore } from './stores/game';

const game = useGameStore()

const status = ref('');


// Выбор карты
const MAPS = ['L_XRTemplate', 'Meadow_Island_01'] as const;
type Maps = typeof MAPS[number]; // 'L_XRTemplate' | 'Meadow_Island_01'

const selectedMap = ref<Maps | undefined>(undefined);

function selectMap(map: Maps) {
    selectedMap.value = map 
}

// Запуск игры
async function startGame() {
    const gamePath = game.installDir
    
    // const gamePath: string = 'C:/UEProjects/exe/Windows/VRTherapy.exe'
    if (!selectedMap.value || !gamePath) return ;
    // const args = ['-fullscreen', '-RCWebControlEnable']
    // const args = ['L_XRTemplate','-fullscreen', '-RCWebControlEnable']
    const args = [selectedMap.value,'-fullscreen', '-RCWebControlEnable']
    status.value = 'Запуск...'
    const result = await window.electronAPI.launchGame(gamePath, args)

    status.value = result.success ? 'Игра запущена' : 'Ошибка' + result.error
}

// Скачивание игры
async function downloadGame() {
    const url = `https://github.com/ErikBochektuev/VRTherapy/releases/download/v0.0.1/VRTherapy_Setup.exe`
    await window.electronAPI.downloadAndInstall(url)
}

// Отображение прогресса скачивания
const progress = ref<number>(0)
const received = ref<number>(0)
const total = ref<number>(0)
const downloading = ref<boolean>(false)

function formatBytes(bytes: number) {
    if (!bytes) return '0 Б'

    const units = ['Б','КБ','МБ','ГБ']
    const i = Math.floor(Math.log(bytes) / Math.log(1024))
    return (bytes / Math.pow(1024,i)).toFixed(1) + ' ' + units[i]
}

async function startDownload() {
  if (downloading.value) return
  downloading.value = true;
  progress.value = 0;
  
  const unsubscribe = window.electronAPI.onDownloadProgress((data) => {
    received.value = data.received;
    total.value = data.total;
    progress.value = data.percent!;
  });

  try {
    const result = await window.electronAPI.downloadAndInstall('https://github.com/ErikBochektuev/VRTherapy/releases/download/v0.0.1/VRTherapy_Setup.exe');
    
    if (result.success && result.installPath) {
        await game.setInstallDir(result.installPath)
    }    

  } catch (e) {
    console.error('Ошибка загрузки:', e);
  } finally {
    downloading.value = false;
    unsubscribe();
  }
}

onMounted(async () => {
    await game.load()
})
</script>

<template>
	<div>
        <h1>Лаунчер</h1>
        <div class="mapSelectBlock">
            <a v-for="map in MAPS" @click="selectMap(map)">
                {{ map }}
            </a>
        </div>
        <h2>
            {{ selectedMap ? `Выбранная карта: ${selectedMap}` : 'Карта не выбрана' }}
        </h2>
        <button @click="startGame" v-if="game.installDir">Играть</button>
        <button @click="startDownload" v-else >{{ downloading ? 'Установка...' : 'Установить' }}</button>
        <div v-if="downloading">
            <progress
                v-if="progress !== null"
                :value="progress"
                max="100"
            />
            <div v-else>
                Скачано: {{ formatBytes(received) }}
            </div>

            <div v-if="total">
                {{ formatBytes(received) }} / {{ formatBytes(total) }}
                ({{ progress?.toFixed(1) }}%)
            </div>
        </div>
    </div>
</template>

<style scoped>
.mapSelectBlock {
    display: flex;
    gap: 24px;
}
</style>
