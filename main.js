const { app, BrowserWindow, Tray, Menu, Notification, ipcMain, nativeImage } = require('electron');
const path = require('path');

let mainWindow = null;
let tray = null;
let isQuitting = false;

// 计时状态
let timerState = {
  status: 'idle',       // idle | working | shortBreak | longBreak | paused
  remainingSeconds: 0,
  totalSeconds: 0,
  completedPomodoros: 0,
  label: ''
};

// 创建图标（用 Canvas 动态生成简单的番茄图标）
function createTrayIcon(text) {
  // 创建一个 16x16 的图标用于菜单栏
  const size = 16;
  const canvas = `
    <svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${size}" height="${size}" rx="3" fill="#c75b49"/>
      <text x="${size/2}" y="${size/2 + 4}" text-anchor="middle"
            font-size="${text ? 9 : 11}" fill="white" font-family="Arial">${text || '🍅'}</text>
    </svg>
  `;
  const encoded = Buffer.from(canvas).toString('base64');
  return nativeImage.createFromDataURL(`data:image/svg+xml;base64,${encoded}`);
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

function updateTray() {
  if (!tray) return;

  const menuItems = [];

  if (timerState.status === 'working') {
    tray.setTitle(`🍅 ${formatTime(timerState.remainingSeconds)}`);
    tray.setToolTip(`番茄钟 - 工作 ${formatTime(timerState.remainingSeconds)}`);
  } else if (timerState.status === 'shortBreak') {
    tray.setTitle(`☕ ${formatTime(timerState.remainingSeconds)}`);
    tray.setToolTip(`短休息 - ${formatTime(timerState.remainingSeconds)}`);
  } else if (timerState.status === 'longBreak') {
    tray.setTitle(`🌴 ${formatTime(timerState.remainingSeconds)}`);
    tray.setToolTip(`长休息 - ${formatTime(timerState.remainingSeconds)}`);
  } else if (timerState.status === 'paused') {
    tray.setTitle(`⏸ ${formatTime(timerState.remainingSeconds)}`);
    tray.setToolTip('已暂停');
  } else {
    tray.setTitle('🍅');
    tray.setToolTip('番茄钟 - 就绪');
  }

  const contextMenu = Menu.buildFromTemplate([
    {
      label: `🍅 番茄钟 - ${timerState.label || '就绪'}`,
      enabled: false
    },
    { type: 'separator' },
    {
      label: '显示窗口',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      }
    },
    {
      label: timerState.status === 'idle' ? '▶ 开始工作' : '⏸ 暂停',
      click: () => {
        if (mainWindow) {
          if (timerState.status === 'idle') {
            mainWindow.webContents.send('start-work');
          } else {
            mainWindow.webContents.send('toggle-pause');
          }
        }
      }
    },
    { type: 'separator' },
    {
      label: '已完成: ' + timerState.completedPomodoros + ' 个番茄',
      enabled: false
    },
    { type: 'separator' },
    {
      label: '退出',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);

  tray.setContextMenu(contextMenu);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 420,
    height: 580,
    resizable: false,
    titleBarStyle: 'hiddenInset',
    title: '🍅 番茄钟',
    backgroundColor: '#f7f1ed',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile('index.html');

  // 关闭窗口时隐藏到托盘而不是退出
  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function createTrayIcon2() {
  // 使用 emoji 作为标题的基础图标
  const icon = createTrayIcon('');
  tray = new Tray(icon);
  tray.setTitle('🍅');
  updateTray();

  tray.on('click', () => {
    if (mainWindow) {
      if (mainWindow.isVisible()) {
        mainWindow.hide();
      } else {
        mainWindow.show();
        mainWindow.focus();
      }
    }
  });
}

// IPC 处理 - 更新计时器状态
ipcMain.on('update-timer', (event, state) => {
  timerState = { ...timerState, ...state };
  updateTray();
});

// IPC 处理 - 发送通知
ipcMain.on('send-notification', (event, { title, body }) => {
  if (Notification.isSupported()) {
    const notification = new Notification({
      title: title,
      body: body,
      silent: false,
      urgency: 'critical'
    });
    notification.show();

    notification.on('click', () => {
      if (mainWindow) {
        mainWindow.show();
        mainWindow.focus();
      }
    });
  }
});

// IPC 处理 - 获取统计数据
ipcMain.handle('get-stats', () => {
  return timerState;
});

app.whenReady().then(() => {
  createWindow();
  createTrayIcon2();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('before-quit', () => {
  isQuitting = true;
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
