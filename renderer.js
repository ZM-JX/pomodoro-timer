// ===== 常量 =====
const WORK_TIME = 25 * 60;        // 25 分钟工作
const SHORT_BREAK = 5 * 60;      // 5 分钟短休息
const LONG_BREAK = 15 * 60;      // 15 分钟长休息
const LONG_BREAK_INTERVAL = 4;   // 每 4 个番茄后长休息

const CIRCUMFERENCE = 2 * Math.PI * 116; // 进度环周长 ≈ 728.8

// ===== 状态 =====
let state = {
  mode: 'work',              // work | shortBreak | longBreak
  status: 'idle',            // idle | running | paused
  remainingSeconds: WORK_TIME,
  totalSeconds: WORK_TIME,
  completedPomodoros: 0,     // 本次会话完成的番茄数
  sessionCount: 0,           // 连续工作计数（用于判断长休）
  // 统计数据（从 localStorage 加载）
  stats: {
    todayPomodoros: 0,
    totalPomodoros: 0,
    todayFocusMinutes: 0,
    date: getDateString()
  }
};

// ===== DOM 元素 =====
const timerText = document.getElementById('timerText');
const timerLabel = document.getElementById('timerLabel');
const timerCircle = document.getElementById('timerCircle');
const progressCircle = document.getElementById('progressCircle');
const btnPlay = document.getElementById('btnPlay');
const btnReset = document.getElementById('btnReset');
const btnSkip = document.getElementById('btnSkip');
const badgeWork = document.getElementById('badgeWork');
const badgeShort = document.getElementById('badgeShort');
const badgeLong = document.getElementById('badgeLong');
const statToday = document.getElementById('statToday');
const statTotal = document.getElementById('statTotal');
const statFocus = document.getElementById('statFocus');

let timerInterval = null;

// ===== 工具函数 =====
function getDateString() {
  const now = new Date();
  return `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

// ===== 存储 =====
function loadStats() {
  try {
    const saved = localStorage.getItem('pomodoro-stats');
    if (saved) {
      const parsed = JSON.parse(saved);
      // 如果日期不同，重置今日统计
      if (parsed.date !== getDateString()) {
        parsed.todayPomodoros = 0;
        parsed.todayFocusMinutes = 0;
        parsed.date = getDateString();
      }
      state.stats = parsed;
    }
  } catch (e) {
    // 使用默认值
  }
}

function saveStats() {
  try {
    localStorage.setItem('pomodoro-stats', JSON.stringify(state.stats));
  } catch (e) {
    // 存储不可用
  }
}

function updateStatsDisplay() {
  statToday.textContent = state.stats.todayPomodoros;
  statTotal.textContent = state.stats.totalPomodoros;
  statFocus.textContent = state.stats.todayFocusMinutes + 'm';
}

// ===== 进度环 =====
function updateProgress() {
  const progress = state.remainingSeconds / state.totalSeconds;
  const offset = CIRCUMFERENCE * (1 - progress);
  progressCircle.style.strokeDashoffset = offset;

  // 根据状态改变进度环颜色
  let color;
  if (state.status === 'paused') {
    color = 'rgba(199,91,73,0.25)';
  } else if (state.mode === 'work') {
    color = '#c75b49';
  } else if (state.mode === 'shortBreak') {
    color = '#8dad8a';
  } else {
    color = '#8a9dad';
  }
  progressCircle.style.stroke = color;
}

// ===== 声音提醒 =====
function playSound() {
  try {
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

    // 播放三声清脆的提示音
    [0, 0.15, 0.3].forEach((delay, i) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);

      osc.type = 'sine';
      osc.frequency.setValueAtTime(800 + i * 200, audioCtx.currentTime + delay);
      gain.gain.setValueAtTime(0.3, audioCtx.currentTime + delay);
      gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + delay + 0.2);

      osc.start(audioCtx.currentTime + delay);
      osc.stop(audioCtx.currentTime + delay + 0.25);
    });
  } catch (e) {
    // 音频不可用
  }
}

// ===== 通知 =====
function showNotification(title, body) {
  // 通过 Electron API 发送原生通知
  if (window.electronAPI) {
    window.electronAPI.sendNotification(title, body);
  }

  // Web Notification 作为后备
  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification(title, { body, silent: false });
  }
}

function requestNotificationPermission() {
  if ('Notification' in window && Notification.permission === 'default') {
    document.getElementById('permissionHint').textContent = '💡 点击任意按钮以启用桌面通知';
    // 在首次用户交互时请求权限
    const requestPerm = () => {
      Notification.requestPermission().then(perm => {
        if (perm === 'granted') {
          document.getElementById('permissionHint').textContent = '✅ 通知已启用';
          setTimeout(() => { document.getElementById('permissionHint').textContent = ''; }, 2000);
        }
      });
    };
    document.addEventListener('click', requestPerm, { once: true });
  } else if ('Notification' in window && Notification.permission === 'granted') {
    document.getElementById('permissionHint').textContent = '';
  }
}

// ===== 界面更新 =====
function updateDisplay() {
  timerText.textContent = formatTime(state.remainingSeconds);

  // 更新标签
  if (state.status === 'idle') {
    if (state.mode === 'work') timerLabel.textContent = '准备专注';
    else if (state.mode === 'shortBreak') timerLabel.textContent = '休息一下';
    else timerLabel.textContent = '好好休息';
  } else if (state.status === 'paused') {
    timerLabel.textContent = '已暂停';
  } else {
    if (state.mode === 'work') timerLabel.textContent = '专注中…';
    else if (state.mode === 'shortBreak') timerLabel.textContent = '休息中…';
    else timerLabel.textContent = '放松中…';
  }

  // 更新圆的样式
  timerCircle.className = 'timer-circle';
  if (state.status === 'running') {
    timerCircle.classList.add(state.mode === 'work' ? 'working' :
      state.mode === 'shortBreak' ? 'shortBreak' : 'longBreak');
  } else if (state.status === 'paused') {
    timerCircle.classList.add('paused');
    timerCircle.classList.add(state.mode === 'work' ? 'working' :
      state.mode === 'shortBreak' ? 'shortBreak' : 'longBreak');
  }

  // 更新按钮
  if (state.status === 'running') {
    btnPlay.innerHTML = '⏸';
    btnPlay.classList.add('paused');
  } else {
    btnPlay.innerHTML = '▶';
    btnPlay.classList.remove('paused');
  }

  // 更新状态徽章
  badgeWork.className = 'status-badge';
  badgeShort.className = 'status-badge shortBreak';
  badgeLong.className = 'status-badge longBreak';
  const activeBadge = state.mode === 'work' ? badgeWork :
    state.mode === 'shortBreak' ? badgeShort : badgeLong;
  activeBadge.classList.add('active');

  updateProgress();
  updateStatsDisplay();

  // 同步到菜单栏
  syncToTray();
}

function syncToTray() {
  if (window.electronAPI) {
    const labelMap = {
      work: state.status === 'running' ? '专注中' : state.status === 'paused' ? '已暂停' : '就绪',
      shortBreak: state.status === 'running' ? '休息中' : state.status === 'paused' ? '已暂停' : '短休',
      longBreak: state.status === 'running' ? '长休息中' : state.status === 'paused' ? '已暂停' : '长休'
    };

    window.electronAPI.updateTimer({
      status: state.status === 'running' ? state.mode :
              state.status === 'paused' ? 'paused' : 'idle',
      remainingSeconds: state.remainingSeconds,
      totalSeconds: state.totalSeconds,
      completedPomodoros: state.stats.totalPomodoros,
      label: labelMap[state.mode]
    });
  }
}

// ===== 计时器控制 =====
function startTimer() {
  if (state.status === 'running') return;

  if (state.status === 'idle') {
    state.totalSeconds = state.remainingSeconds;
  }

  state.status = 'running';
  updateDisplay();

  timerInterval = setInterval(() => {
    state.remainingSeconds--;

    if (state.remainingSeconds <= 0) {
      clearInterval(timerInterval);
      timerInterval = null;
      onTimerComplete();
      return;
    }

    // 每分钟同步一次托盘（减少 IPC 调用）
    if (state.remainingSeconds % 2 === 0) {
      syncToTray();
    }

    updateDisplay();
  }, 1000);
}

function pauseTimer() {
  if (state.status !== 'running') return;

  clearInterval(timerInterval);
  timerInterval = null;
  state.status = 'paused';
  updateDisplay();
}

function resumeTimer() {
  if (state.status !== 'paused') return;
  startTimer();
}

function resetTimer() {
  clearInterval(timerInterval);
  timerInterval = null;

  state.status = 'idle';
  state.remainingSeconds = state.mode === 'work' ? WORK_TIME :
    state.mode === 'shortBreak' ? SHORT_BREAK : LONG_BREAK;
  state.totalSeconds = state.remainingSeconds;

  updateDisplay();
}

function skipTimer() {
  clearInterval(timerInterval);
  timerInterval = null;

  // 如果是工作中跳过，不计入完成
  if (state.mode === 'work') {
    state.sessionCount = Math.max(0, state.sessionCount - 1);
  }

  onTimerComplete();
}

// ===== 计时完成 =====
function onTimerComplete() {
  playSound();

  if (state.mode === 'work') {
    // 工作完成
    state.completedPomodoros++;
    state.sessionCount++;
    state.stats.todayPomodoros++;
    state.stats.totalPomodoros++;
    state.stats.todayFocusMinutes += WORK_TIME / 60;
    state.stats.date = getDateString();
    saveStats();

    showNotification(
      '🍅 番茄完成！',
      `已完成 ${state.stats.todayPomodoros} 个番茄，休息一下吧~`
    );

    // 判断长短休息
    if (state.sessionCount % LONG_BREAK_INTERVAL === 0) {
      switchMode('longBreak');
    } else {
      switchMode('shortBreak');
    }

    // 自动开始休息
    state.status = 'idle';
    state.remainingSeconds = state.mode === 'shortBreak' ? SHORT_BREAK : LONG_BREAK;
    state.totalSeconds = state.remainingSeconds;
    updateDisplay();
    startTimer();

  } else {
    // 休息完成
    showNotification(
      state.mode === 'shortBreak' ? '☕ 休息结束' : '🌴 长休息结束',
      '准备开始下一个番茄吧！'
    );

    switchMode('work');
    state.status = 'idle';
    state.remainingSeconds = WORK_TIME;
    state.totalSeconds = WORK_TIME;
    updateDisplay();
  }
}

// ===== 模式切换 =====
function switchMode(mode) {
  state.mode = mode;
  state.status = 'idle';
  state.remainingSeconds = mode === 'work' ? WORK_TIME :
    mode === 'shortBreak' ? SHORT_BREAK : LONG_BREAK;
  state.totalSeconds = state.remainingSeconds;

  clearInterval(timerInterval);
  timerInterval = null;

  updateDisplay();
}

// ===== 事件处理 =====
btnPlay.addEventListener('click', () => {
  if (state.status === 'idle') {
    startTimer();
  } else if (state.status === 'running') {
    pauseTimer();
  } else if (state.status === 'paused') {
    resumeTimer();
  }
});

btnReset.addEventListener('click', () => {
  resetTimer();
});

btnSkip.addEventListener('click', () => {
  skipTimer();
});

badgeWork.addEventListener('click', () => switchMode('work'));
badgeShort.addEventListener('click', () => switchMode('shortBreak'));
badgeLong.addEventListener('click', () => switchMode('longBreak'));

// 键盘快捷键
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    e.preventDefault();
    btnPlay.click();
  } else if (e.code === 'KeyR') {
    e.preventDefault();
    resetTimer();
  } else if (e.code === 'KeyS') {
    e.preventDefault();
    skipTimer();
  } else if (e.code === 'Digit1') {
    switchMode('work');
  } else if (e.code === 'Digit2') {
    switchMode('shortBreak');
  } else if (e.code === 'Digit3') {
    switchMode('longBreak');
  }
});

// ===== 接收主进程指令 =====
if (window.electronAPI) {
  window.electronAPI.onStartWork(() => {
    if (state.status === 'idle') {
      switchMode('work');
      startTimer();
    }
  });

  window.electronAPI.onTogglePause(() => {
    if (state.status === 'running') {
      pauseTimer();
    } else if (state.status === 'paused') {
      resumeTimer();
    } else {
      switchMode('work');
      startTimer();
    }
  });
}

// ===== 初始化 =====
function init() {
  loadStats();

  // 确保日期正确
  if (state.stats.date !== getDateString()) {
    state.stats.todayPomodoros = 0;
    state.stats.todayFocusMinutes = 0;
    state.stats.date = getDateString();
    saveStats();
  }

  state.remainingSeconds = WORK_TIME;
  state.totalSeconds = WORK_TIME;
  updateDisplay();
  requestNotificationPermission();
}

init();
