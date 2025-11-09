// ============ 全局变量 ============
let video, canvas, ctx;
let hands, camera;
let synth;
let currentNote = null;
let lastNoteTime = 0;
let isPlaying = false;
let currentOctave = 4;
let currentVolume = 0.7;

// 音符配置
const NOTES = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const NOTE_DEBOUNCE_TIME = 100; // 防抖时间（毫秒）

// ============ 初始化 ============
document.addEventListener('DOMContentLoaded', () => {
    initializeElements();
    setupEventListeners();
    initializeToneJS();
});

function initializeElements() {
    video = document.getElementById('video');
    canvas = document.getElementById('canvas');
    ctx = canvas.getContext('2d');
}

function setupEventListeners() {
    // 开始按钮
    document.getElementById('start-btn').addEventListener('click', startApp);

    // 音量控制
    const volumeSlider = document.getElementById('volume');
    volumeSlider.addEventListener('input', (e) => {
        currentVolume = e.target.value / 100;
        document.getElementById('volume-value').textContent = e.target.value + '%';
        if (synth) {
            synth.volume.value = Tone.gainToDb(currentVolume);
        }
    });

    // 八度选择
    document.getElementById('octave').addEventListener('change', (e) => {
        currentOctave = parseInt(e.target.value);
        updateStatus(`已切换到八度 ${currentOctave}`);
    });
}

// ============ Tone.js 音频初始化 ============
function initializeToneJS() {
    // 创建合成器
    synth = new Tone.Synth({
        oscillator: {
            type: 'sine'
        },
        envelope: {
            attack: 0.05,
            decay: 0.1,
            sustain: 0.3,
            release: 0.5
        }
    }).toDestination();

    synth.volume.value = Tone.gainToDb(currentVolume);
}

// ============ 启动应用 ============
async function startApp() {
    const startBtn = document.getElementById('start-btn');
    startBtn.disabled = true;
    startBtn.textContent = '初始化中...';

    try {
        // 启动Tone.js音频上下文
        await Tone.start();
        updateStatus('音频系统已启动');

        // 初始化摄像头
        await initializeCamera();

        // 初始化MediaPipe Hands
        await initializeMediaPipe();

        startBtn.textContent = '运行中';
        startBtn.style.background = 'linear-gradient(135deg, #52c41a 0%, #389e0d 100%)';
        updateStatus('系统运行中 - 请将手伸向摄像头');

    } catch (error) {
        console.error('初始化失败:', error);
        updateStatus('错误: ' + error.message);
        startBtn.disabled = false;
        startBtn.textContent = '重试';
    }
}

// ============ 摄像头初始化 ============
async function initializeCamera() {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({
            video: {
                width: 640,
                height: 480,
                facingMode: 'user'
            }
        });

        video.srcObject = stream;

        return new Promise((resolve) => {
            video.onloadedmetadata = () => {
                canvas.width = video.videoWidth;
                canvas.height = video.videoHeight;
                resolve();
            };
        });
    } catch (error) {
        throw new Error('无法访问摄像头: ' + error.message);
    }
}

// ============ MediaPipe Hands 初始化 ============
async function initializeMediaPipe() {
    hands = new Hands({
        locateFile: (file) => {
            return `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`;
        }
    });

    hands.setOptions({
        maxNumHands: 1,
        modelComplexity: 1,
        minDetectionConfidence: 0.5,
        minTrackingConfidence: 0.5
    });

    hands.onResults(onHandsResults);

    // 使用Camera工具进行实时检测
    camera = new Camera(video, {
        onFrame: async () => {
            await hands.send({ image: video });
        },
        width: 640,
        height: 480
    });

    await camera.start();

    // 隐藏加载提示
    document.getElementById('loading').classList.add('hidden');
}

// ============ 手部检测结果处理 ============
function onHandsResults(results) {
    // 清空canvas
    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
        const landmarks = results.multiHandLandmarks[0];

        // 绘制手部关键点
        drawHandLandmarks(landmarks);

        // 获取食指指尖位置（关键点8）
        const indexFingerTip = landmarks[8];

        // 处理音符
        processFingerPosition(indexFingerTip);
    } else {
        // 没有检测到手，停止播放
        stopCurrentNote();
        updateCurrentNoteDisplay('--');
        clearActiveNotes();
    }

    ctx.restore();
}

// ============ 绘制手部关键点 ============
function drawHandLandmarks(landmarks) {
    // 绘制所有关键点
    landmarks.forEach((landmark, index) => {
        const x = landmark.x * canvas.width;
        const y = landmark.y * canvas.height;

        // 食指指尖用特殊颜色标记
        if (index === 8) {
            ctx.fillStyle = '#ff4444';
            ctx.beginPath();
            ctx.arc(x, y, 12, 0, 2 * Math.PI);
            ctx.fill();

            // 绘制指针线
            ctx.strokeStyle = '#ff4444';
            ctx.lineWidth = 2;
            ctx.setLineDash([5, 5]);
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(canvas.width, y);
            ctx.stroke();
            ctx.setLineDash([]);
        } else {
            ctx.fillStyle = '#00ff00';
            ctx.beginPath();
            ctx.arc(x, y, 5, 0, 2 * Math.PI);
            ctx.fill();
        }
    });

    // 绘制连接线
    drawConnections(landmarks);
}

// ============ 绘制手指连接线 ============
function drawConnections(landmarks) {
    const connections = [
        [0, 1], [1, 2], [2, 3], [3, 4], // 拇指
        [0, 5], [5, 6], [6, 7], [7, 8], // 食指
        [0, 9], [9, 10], [10, 11], [11, 12], // 中指
        [0, 13], [13, 14], [14, 15], [15, 16], // 无名指
        [0, 17], [17, 18], [18, 19], [19, 20], // 小指
        [5, 9], [9, 13], [13, 17] // 手掌
    ];

    ctx.strokeStyle = '#00ff00';
    ctx.lineWidth = 2;

    connections.forEach(([start, end]) => {
        const startPoint = landmarks[start];
        const endPoint = landmarks[end];

        ctx.beginPath();
        ctx.moveTo(startPoint.x * canvas.width, startPoint.y * canvas.height);
        ctx.lineTo(endPoint.x * canvas.width, endPoint.y * canvas.height);
        ctx.stroke();
    });
}

// ============ 处理手指位置并映射到音符 ============
function processFingerPosition(fingerTip) {
    const y = fingerTip.y; // 归一化的Y坐标 (0-1)

    // 将Y坐标映射到音符（Y越小，音符越高）
    // 反转Y坐标，使手指越高，音符越高
    const noteIndex = Math.floor((1 - y) * NOTES.length);
    const clampedIndex = Math.max(0, Math.min(NOTES.length - 1, noteIndex));
    const note = NOTES[clampedIndex];

    // 防抖处理
    const currentTime = Date.now();
    if (note !== currentNote && currentTime - lastNoteTime > NOTE_DEBOUNCE_TIME) {
        playNote(note);
        lastNoteTime = currentTime;
    }
}

// ============ 播放音符 ============
function playNote(note) {
    // 停止当前音符
    stopCurrentNote();

    // 播放新音符
    const fullNote = note + currentOctave;
    synth.triggerAttack(fullNote);

    currentNote = note;
    updateCurrentNoteDisplay(note);
    highlightNote(note);

    updateStatus(`正在演奏: ${fullNote}`);
}

// ============ 停止当前音符 ============
function stopCurrentNote() {
    if (currentNote !== null) {
        synth.triggerRelease();
        currentNote = null;
    }
}

// ============ UI 更新函数 ============
function updateCurrentNoteDisplay(note) {
    document.getElementById('current-note').textContent = note;
}

function highlightNote(note) {
    // 清除所有高亮
    clearActiveNotes();

    // 高亮当前音符
    const noteLabels = document.querySelectorAll('.note-label');
    noteLabels.forEach(label => {
        if (label.dataset.note === note) {
            label.classList.add('active');
        }
    });
}

function clearActiveNotes() {
    const noteLabels = document.querySelectorAll('.note-label');
    noteLabels.forEach(label => label.classList.remove('active'));
}

function updateStatus(message) {
    document.getElementById('status-text').textContent = message;
}

// ============ 错误处理 ============
window.addEventListener('error', (event) => {
    console.error('运行时错误:', event.error);
    updateStatus('发生错误，请刷新页面重试');
});
