const gameArea = document.getElementById("gameArea");
const catcher = document.getElementById("catcher");
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlayTitle");
const overlayText = document.getElementById("overlayText");
const flash = document.getElementById("flash");
const webcamVideo = document.getElementById("webcamVideo");

const scoreEl = document.getElementById("score");
const livesEl = document.getElementById("lives");
const levelEl = document.getElementById("level");
const hudScoreEl = document.getElementById("hudScore");
const hudComboEl = document.getElementById("hudCombo");
const hudLivesEl = document.getElementById("hudLives");
const startBtn = document.getElementById("startBtn");
const restartBtn = document.getElementById("restartBtn");
const overlayRestartBtn = document.getElementById("overlayRestartBtn");

const healthyFood = ["🍎", "🥦", "🥕", "🍌", "🍏", "🍉"];
const junkFood = ["🍕", "🍟", "🍩", "🥤"];

const baseState = {
	score: 0,
	combo: 0,
	lives: 3,
	level: 1,
	isRunning: false,
	catcherX: 0,
	spawnTimer: 0,
	spawnEvery: 700,
	lastTime: 0
};

let state = { ...baseState };
let fallingItems = [];
let animationId = null;
let handTracker = null;
let webcamCamera = null;
let audioCtx = null;

function clamp(value, min, max) {
	return Math.max(min, Math.min(max, value));
}

function getAudioContext() {
	if (!window.AudioContext && !window.webkitAudioContext) {
		return null;
	}

	if (!audioCtx) {
		const Context = window.AudioContext || window.webkitAudioContext;
		audioCtx = new Context();
	}

	if (audioCtx.state === "suspended") {
		audioCtx.resume();
	}

	return audioCtx;
}

function playHealthyBeep() {
	const ctx = getAudioContext();
	if (!ctx) {
		return;
	}

	const now = ctx.currentTime;
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();

	osc.type = "sine";
	osc.frequency.setValueAtTime(400, now);
	osc.frequency.exponentialRampToValueAtTime(800, now + 0.09);

	gain.gain.setValueAtTime(0.0001, now);
	gain.gain.exponentialRampToValueAtTime(0.11, now + 0.01);
	gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);

	osc.connect(gain);
	gain.connect(ctx.destination);
	osc.start(now);
	osc.stop(now + 0.11);
}

function playJunkBuzz() {
	const ctx = getAudioContext();
	if (!ctx) {
		return;
	}

	const now = ctx.currentTime;
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();

	osc.type = "sawtooth";
	osc.frequency.setValueAtTime(150, now);
	osc.frequency.exponentialRampToValueAtTime(80, now + 0.16);

	gain.gain.setValueAtTime(0.0001, now);
	gain.gain.exponentialRampToValueAtTime(0.14, now + 0.012);
	gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.17);

	osc.connect(gain);
	gain.connect(ctx.destination);
	osc.start(now);
	osc.stop(now + 0.18);
}

function updateScoreboard() {
	scoreEl.textContent = state.score;
	livesEl.textContent = state.lives;
	levelEl.textContent = state.level;
	hudScoreEl.textContent = state.score;
	hudComboEl.textContent = `x${state.combo}`;
	hudLivesEl.textContent = state.lives;
}

function gameDimensions() {
	const areaRect = gameArea.getBoundingClientRect();
	const catcherRect = catcher.getBoundingClientRect();
	return {
		width: areaRect.width,
		height: areaRect.height,
		catcherWidth: catcherRect.width,
		catcherHeight: catcherRect.height
	};
}

function setCatcherPosition(x) {
	const dims = gameDimensions();
	state.catcherX = clamp(x, 0, dims.width - dims.catcherWidth);
	catcher.style.left = `${state.catcherX + dims.catcherWidth / 2}px`;
}

function getSpeedMultiplier() {
	const milestones = Math.floor(Math.max(0, state.score) / 100);
	return 1 + milestones * 0.2;
}

function createItem() {
	const isJunk = Math.random() < 0.2 + Math.min(0.2, state.level * 0.02);
	const emoji = isJunk
		? junkFood[Math.floor(Math.random() * junkFood.length)]
		: healthyFood[Math.floor(Math.random() * healthyFood.length)];

	const el = document.createElement("div");
	el.className = `food ${isJunk ? "bad" : ""}`;
	el.textContent = emoji;

	const dims = gameDimensions();
	const x = Math.random() * (dims.width - 34);
	const speed = (120 + Math.random() * 80) * getSpeedMultiplier();

	el.style.left = `${x}px`;
	gameArea.appendChild(el);

	fallingItems.push({
		el,
		x,
		y: -40,
		speed,
		isBad: isJunk
	});
}

function resetFlash() {
	flash.classList.remove("show");
	void flash.offsetWidth;
	flash.classList.add("show");
}

function loseLife() {
	state.lives -= 1;
	livesEl.style.color = "var(--bad)";
	setTimeout(() => {
		livesEl.style.color = "";
	}, 220);
	updateScoreboard();

	if (state.lives <= 0) {
		endGame(false);
	}
}

function handleCatch(item) {
	if (item.isBad) {
		state.combo = 0;
		state.score -= 20;
		playJunkBuzz();
		loseLife();
		scoreEl.style.color = "var(--bad)";
		setTimeout(() => {
			scoreEl.style.color = "";
		}, 220);
		resetFlash();
	} else {
		state.combo += 1;
		const points = state.combo >= 3 ? 20 : 10;
		state.score += points;
		playHealthyBeep();
		scoreEl.style.color = "var(--good)";
		setTimeout(() => {
			scoreEl.style.color = "";
		}, 220);
	}

	const nextLevel = Math.floor(Math.max(0, state.score) / 100) + 1;
	if (nextLevel > state.level) {
		state.level = nextLevel;
		state.spawnEvery = Math.max(240, 700 - (state.level - 1) * 55);
		resetFlash();
	}

	updateScoreboard();
}

function removeItem(index) {
	const [item] = fallingItems.splice(index, 1);
	if (item && item.el && item.el.parentNode) {
		item.el.remove();
	}
}

function updateItems(deltaSeconds) {
	const dims = gameDimensions();
	const catcherTop = dims.height - dims.catcherHeight - 16;

	for (let i = fallingItems.length - 1; i >= 0; i -= 1) {
		const item = fallingItems[i];
		item.y += item.speed * deltaSeconds;
		item.el.style.top = `${item.y}px`;

		const collisionY = item.y + 26 >= catcherTop;
		const collisionX = item.x + 22 >= state.catcherX && item.x <= state.catcherX + dims.catcherWidth;

		if (collisionY && collisionX) {
			handleCatch(item);
			removeItem(i);
			continue;
		}

		if (item.y > dims.height + 42) {
			removeItem(i);
		}
	}
}

function gameLoop(timestamp) {
	if (!state.isRunning) {
		return;
	}

	if (!state.lastTime) {
		state.lastTime = timestamp;
	}

	const deltaMs = timestamp - state.lastTime;
	state.lastTime = timestamp;
	state.spawnTimer += deltaMs;

	if (state.spawnTimer >= state.spawnEvery) {
		createItem();
		state.spawnTimer = 0;
	}

	updateItems(deltaMs / 1000);
	animationId = requestAnimationFrame(gameLoop);
}

function onHandResults(results) {
	if (!results.multiHandLandmarks || results.multiHandLandmarks.length === 0) {
		return;
	}

	const wrist = results.multiHandLandmarks[0][0];
	if (!wrist) {
		return;
	}

	const dims = gameDimensions();
	const mirroredX = 1 - wrist.x;
	const x = mirroredX * dims.width - dims.catcherWidth / 2;
	setCatcherPosition(x);
}

async function initHandTracking() {
	if (!window.Hands || !window.Camera || !navigator.mediaDevices) {
		return;
	}

	handTracker = new Hands({
		locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
	});
	handTracker.setOptions({
		maxNumHands: 1,
		modelComplexity: 1,
		minDetectionConfidence: 0.65,
		minTrackingConfidence: 0.6
	});
	handTracker.onResults(onHandResults);

	webcamCamera = new Camera(webcamVideo, {
		onFrame: async () => {
			if (handTracker) {
				await handTracker.send({ image: webcamVideo });
			}
		},
		width: 640,
		height: 360
	});

	try {
		await webcamCamera.start();
	} catch (error) {
		console.warn("Webcam access denied or unavailable.", error);
	}
}

function showOverlay(title, text, showRestartButton) {
	overlayTitle.textContent = title;
	overlayText.textContent = text;
	overlayRestartBtn.classList.toggle("hidden", !showRestartButton);
	overlay.classList.remove("hidden");
}

function hideOverlay() {
	overlay.classList.add("hidden");
}

function clearItems() {
	for (const item of fallingItems) {
		item.el.remove();
	}
	fallingItems = [];
}

function resetState() {
	state = { ...baseState };
	const dims = gameDimensions();
	setCatcherPosition((dims.width - dims.catcherWidth) / 2);
	clearItems();
	updateScoreboard();
}

function startGame() {
	resetState();
	state.isRunning = true;
	state.lastTime = 0;
	hideOverlay();

	if (animationId) {
		cancelAnimationFrame(animationId);
	}
	animationId = requestAnimationFrame(gameLoop);
}

function endGame(isQuit) {
	state.isRunning = false;
	if (animationId) {
		cancelAnimationFrame(animationId);
		animationId = null;
	}

	const title = isQuit ? "Game Paused" : "Game Over";
	const text = isQuit
		? "Press Start Game to play again."
		: `Final Score: ${state.score}. Click Restart to play again.`;
	showOverlay(title, text, !isQuit);
}

function moveByKeyboard(step) {
	const dims = gameDimensions();
	setCatcherPosition(state.catcherX + step * Math.max(26, dims.width * 0.05));
}

gameArea.addEventListener("mousemove", (event) => {
	const rect = gameArea.getBoundingClientRect();
	const dims = gameDimensions();
	const x = event.clientX - rect.left - dims.catcherWidth / 2;
	setCatcherPosition(x);
});

gameArea.addEventListener("touchmove", (event) => {
	event.preventDefault();
	const touch = event.touches[0];
	const rect = gameArea.getBoundingClientRect();
	const dims = gameDimensions();
	const x = touch.clientX - rect.left - dims.catcherWidth / 2;
	setCatcherPosition(x);
}, { passive: false });

window.addEventListener("keydown", (event) => {
	if (event.key === "ArrowLeft") {
		moveByKeyboard(-1);
	}
	if (event.key === "ArrowRight") {
		moveByKeyboard(1);
	}
	if (event.key.toLowerCase() === "p" && state.isRunning) {
		endGame(true);
	}
});

startBtn.addEventListener("click", startGame);
restartBtn.addEventListener("click", startGame);
overlayRestartBtn.addEventListener("click", startGame);

window.addEventListener("pointerdown", () => {
	getAudioContext();
}, { once: true });

window.addEventListener("resize", () => {
	const dims = gameDimensions();
	setCatcherPosition(clamp(state.catcherX, 0, dims.width - dims.catcherWidth));
});

resetState();
showOverlay("Ready to Play?", "Press Start Game to begin catching food.", false);
initHandTracking();
