// electron/main.js
const { app, BrowserWindow, ipcMain, Menu } = require('electron');
const fs = require('fs');
const https = require('https');
const { pipeline } = require('node:stream/promises')
const path = require('node:path');
const { spawn, execFile } = require('child_process');

// Создаем окно
function createWindow() {
  const win = new BrowserWindow({
    width: 1000,
    height: 700,
    // Убираем верхнее меню с кнопками свернуть, закрыть и тд
    // frame: false,

    // Устанавливаем правила для окна
    webPreferences: {
      // задаем путь для прелоада
      preload: path.join(__dirname, 'preload.cjs'),
      // Для безопасности, preload и vue работают в разных контекстах (общение только через contextBridge)
      contextIsolation: true,
      // Отключение инеграции Node.js чтобы vue код работал как в браузере и не имел доступа к файловой системе
      nodeIntegration: false,
    },
  });
  // Выдаем ошибку
  win.webContents.on('preload-error', (event, preloadPath, error) => {
    console.error('❌ Ошибка preload:', preloadPath, error);
  });
  // В режиме разработки грузим Vite dev-сервер, иначе — собранные файлы
  if (process.env.VITE_DEV_SERVER_URL) {
    win.loadURL(process.env.VITE_DEV_SERVER_URL);
    win.webContents.openDevTools();
  } else {
    win.loadFile(path.join(app.getAppPath(), 'dist', 'index.html'));
  }
}

// Убираем стандартное меню приложения, где есть кнопки File, Edit, Veiw
Menu.setApplicationMenu(null); 

// Когда electron полностью инициализировался создаем окно
app.whenReady().then(() => {
  createWindow();

  // Специфичное поведение для Mac (взял из спецификации по electron)
  // На маке при нажатии на крестик приложение остается работать в фоне
  // Если пользоваель кликнет по иконке в доке еще раз, то вызовется "activate"
  app.on('activate', () => {
    // Проверка, есть ли сейчас хоть 1 открытое окно, если окон нет, то создаем новое окно, 
    // иначе открывается ранее открытое (защита от дублирования)
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// Обработчик запуска игры
ipcMain.handle('launch-game', async (event, gamePath, args) => {
  try {
    // Запуск нового процесса
    const child = spawn(gamePath, args || [], {
      // Делаем игру как независимый процесс (при закрытии лаунчера, игра останется работать)
      detached: true,
      // Игнорируем логи консоли в лаунчере
      stdio: 'ignore',
    });
    // Нужна чтобы при закрытии лаунчера, процесс не висел, пока работает игра
    child.unref();
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});


ipcMain.handle('download', async (event, url) => {
  console.log('Старт загрузки');
  const installerPath = path.join(app.getPath('temp'), 'VRTherapy_Setup.exe');

  const sendProgress = (data) => {
    if (!event.sender.isDestroyed()) {
      event.sender.send('download-progress', data);
    }
  };

  try {
    await downloadFile(url, installerPath, 0, sendProgress);
    console.log('Файл успешно скачан');

    const code = await runInstaller(installerPath);
    console.log(`Установщик завершил работу со статусом: ${code}`);
    fs.unlink(installerPath, () => {});
    
    if (code === 0) { 
      const installDir = await getInstallPath()
      const gamePath = path.join(installDir, 'VRTherapy.exe');
      console.log(`Путь к игре: ${gamePath}`)
      saveConfig({ installDir: gamePath })
      return { success: true, installPath: gamePath };
    }
    throw new Error(`Установщик завершился с кодом ${code}`);
  } catch (err) {
    console.error('Ошибка:', err);
    fs.unlink(installerPath, () => {});
    throw err;
  }
});

function downloadFile(url, dest, redirects = 0, onProgress = () => {}) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) return reject(new Error('Слишком много редиректов'));

    // ВАЖНО: у вас в коде используется http, но он не импортирован!
    const lib = url.startsWith('https') ? https : require('http');

    const req = lib.get(url, (res) => {
      console.log(`Ответ: ${res.statusCode}`);

      // Редирект
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        console.log(`Редирект → ${res.headers.location}`);
        // Сохраняем onProgress при редиректе!
        return downloadFile(res.headers.location, dest, redirects + 1, onProgress)
          .then(resolve, reject);
      }

      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`Ошибка скачивания: ${res.statusCode}`));
      }

      // Content-Length может отсутствовать (chunked), тогда total = 0
      const total = parseInt(res.headers['content-length'] || '0', 10);
      let received = 0;

      // Троттлинг: не спамим в renderer на каждый чанк (чанки бывают по 16 КБ)
      let lastSent = 0;
      const THROTTLE_MS = 100;

      res.on('data', (chunk) => {
        received += chunk.length;
        const now = Date.now();
        if (now - lastSent >= THROTTLE_MS) {
          lastSent = now;
          onProgress({
            received,
            total,
            percent: total > 0 ? Math.min(100, (received / total) * 100) : null,
          });
        }
      });

      const file = fs.createWriteStream(dest);

      pipeline(res, file)
        .then(() => {
          // Финальный «100%» — на случай, если последний чанк не попал в троттлинг
          onProgress({
            received,
            total,
            percent: total > 0 ? 100 : null,
          });
          console.log('Все данные записаны в файл');
          resolve();
        })
        .catch(reject);
    });

    req.setTimeout(60_000, () => {
      req.destroy(new Error('Таймаут загрузки'));
    });

    req.on('error', reject);
  });
}

function runInstaller(installerPath) {
  return new Promise((resolve, reject) => {
    const installer = spawn(installerPath, [], { stdio: 'ignore' });
    installer.on('error', reject);
    installer.on('close', resolve);
  });
}



// Когда все окна закрыты приложение полностью завершает работу
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

function getInstallPath() {
  return new Promise((resolve, reject) => {
    execFile('powershell', [
      '-NoProfile', '-Command',
      `Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' ` +
      `| Where-Object { $_.DisplayName -like '*VRTherapy*' } ` +
      `| Select-Object -ExpandProperty InstallLocation`
    ], (err, stdout) => { 
      if (err) return reject(err);
        if (err) return reject(err);
        const p = stdout.trim();
        if (!p) return reject(new Error('InstallLocation не найден'));
        resolve(p);
    });
  })
}

const CONFIG_PATH = path.join(app.getPath('userData'), 'config.json');

function loadConfig() {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  } catch {
    return {}; // файла нет / битый JSON — пустой конфиг
  }
}

function saveConfig(patch) {
  const current = loadConfig();
  const next = { ...current, ...patch };
  fs.mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(next, null, 2));
  return next;
}

ipcMain.handle('config:get', () => loadConfig());

ipcMain.handle('config:set', (_e, patch) => saveConfig(patch));

ipcMain.handle('get-install-dir', () => {
  const cfg = loadConfig();
  return cfg.installDir ?? null;
});