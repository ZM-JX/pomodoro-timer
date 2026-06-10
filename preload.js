const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // 更新菜单栏状态
  updateTimer: (state) => ipcRenderer.send('update-timer', state),

  // 发送系统通知
  sendNotification: (title, body) => ipcRenderer.send('send-notification', { title, body }),

  // 监听主进程指令
  onStartWork: (callback) => ipcRenderer.on('start-work', callback),
  onTogglePause: (callback) => ipcRenderer.on('toggle-pause', callback),

  // 获取统计
  getStats: () => ipcRenderer.invoke('get-stats')
});
