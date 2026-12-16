// electron/main.js
const { app, BrowserWindow, ipcMain, Menu } = require('electron');
const fs = require('fs');
const https = require('https');
const { pipeline } = require('node:stream/promises')
const path = require('node:path');
const { spawn } = require('child_process');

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
    win.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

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

  try {
    await downloadFile(url, installerPath, 0);
    console.log('Файл успешно скачан');

    const code = await runInstaller(installerPath);
    console.log(`Установщик завершил работу со статусом: ${code}`);
    fs.unlink(installerPath, () => {});

    if (code === 0) return { success: true };
    throw new Error(`Установщик завершился с кодом ${code}`);
  } catch (err) {
    console.error('Ошибка:', err);
    fs.unlink(installerPath, () => {});
    throw err; // ipcMain.handle сам превратит в rejected promise
  }
});

function downloadFile(url, dest, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) return reject(new Error('Слишком много редиректов'));

    const lib = url.startsWith('https') ? https : http;

    const req = lib.get(url, (res) => {
      console.log(`Ответ: ${res.statusCode}`);

      // Редирект
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume(); // важно: сбросить тело редиректа
        console.log(`Редирект → ${res.headers.location}`);
        return downloadFile(res.headers.location, dest, redirects + 1)
          .then(resolve, reject);
      }

      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`Ошибка скачивания: ${res.statusCode}`));
      }

      // Создаём поток ТОЛЬКО здесь — после финального 200
      const file = fs.createWriteStream(dest);

      // pipeline корректно закроет оба потока и пробросит ошибки
      pipeline(res, file)
        .then(() => {
          console.log('Все данные записаны в файл');
          resolve();
        })
        .catch(reject);
    });

    // Таймаут на подключение и на «молчание» сокета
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

// Когда все окна закрыты приложение полностью завершает работу
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});