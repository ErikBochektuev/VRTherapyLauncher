<script setup lang="ts">
import { ref } from 'vue';
const status = ref('');

const MAPS = ['L_XRTemplate', 'Meadow_Island_01'] as const;
type Maps = typeof MAPS[number]; // 'L_XRTemplate' | 'Meadow_Island_01'

const selectedMap = ref<Maps | undefined>(undefined);

function selectMap(map: Maps) {
    selectedMap.value = map 
}

async function startGame() {
    if (!selectedMap.value) return ;
    const gamePath: string = 'C:/UEProjects/exe/Windows/VRTherapy.exe'
    // const args = ['-fullscreen', '-RCWebControlEnable']
    // const args = ['L_XRTemplate','-fullscreen', '-RCWebControlEnable']
    const args = [selectedMap.value,'-fullscreen', '-RCWebControlEnable']
    status.value = 'Запуск...'
    const result = await window.electronAPI.launchGame(gamePath, args)

    status.value = result.success ? 'Игра запущена' : 'Ошибка' + result.error
}

async function downloadGame() {
    const url = `https://github.com/ErikBochektuev/VRTherapy/releases/download/v0.0.1/VRTherapy_Setup.exe`

    await window.electronAPI.downloadAndInstall(url)
}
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
        <button @click="startGame">Играть</button>
        <button @click="downloadGame">Установить</button>
    </div>
</template>

<style scoped>
.mapSelectBlock {
    display: flex;
    gap: 24px;
}
</style>
