const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const scoreElement = document.getElementById('score');
const gameOverScreen = document.getElementById('game-over');

//Restart the gamegit config user.name "Jean Guyot"
const restartBtn = document.getElementById('restart-btn');

// --- UI Elements Setup ---
const mainMenu = document.getElementById('main-menu');
const gameUi = document.getElementById('game-ui');
const playBtn = document.getElementById('play-btn');
const prevScoreDisplay = document.getElementById('prev-score-display');
const menuBtn = document.getElementById('menu-btn');
const muteBtn = document.getElementById('mute-btn');
const gameMusic = new GameMusic();

function updateMuteButton() {
    if (!muteBtn) return;
    muteBtn.innerText = gameMusic.muted ? '🔇' : '🔊';
}

// Account & Status Elements
const userStatusContainer = document.getElementById('user-status-container');
const userConnectedBadge = document.getElementById('user-connected-badge');
const playerNameDisplay = document.getElementById('player-name-display');
const logoutBtn = document.getElementById('logout-btn');

// Navigation & Auth Buttons
const authButtonsGroup = document.getElementById('auth-buttons-group');
const btnOpenRegister = document.getElementById('btn-open-register');
const btnOpenConnect = document.getElementById('btn-open-connect');
const rankingFeedback = document.getElementById('ranking-feedback');

// Register Modal Elements
const modalRegister = document.getElementById('modal-register');
const btnCloseRegister = document.getElementById('btn-close-register');
const registerUsernameInput = document.getElementById('register-username-input');
const registerPasswordInput = document.getElementById('register-password-input');
const registerSubmitBtn = document.getElementById('register-submit-btn');
const btnCancelRegister = document.getElementById('btn-cancel-register');
const registerFeedback = document.getElementById('register-feedback');

// Connect Modal Elements
const modalConnect = document.getElementById('modal-connect');
const btnCloseConnect = document.getElementById('btn-close-connect');
const btnCancelConnect = document.getElementById('btn-cancel-connect');
const connectIdentifierInput = document.getElementById('connect-identifier-input');
const connectPasswordInput = document.getElementById('connect-password-input');
const connectLoginBtn = document.getElementById('connect-login-btn');
const connectFeedback = document.getElementById('connect-feedback');

// Set the internal resolution of the canvas
canvas.width = 800;
canvas.height = 600;

// --- Game State Variables ---
let score = 0;
// A boolean flag to indicate if the game has ended (player died)
let isGameOver = false;
// Stores the ID returned by requestAnimationFrame, used to cancel/stop the game loop
let animationId;

// --- Input Handling ---
// An object storing the current state (pressed or not) of relevant keys
const keys = {
    ArrowLeft: false, // For moving left
    ArrowRight: false, // For moving right
    ArrowUp: false, // For jumping
    a: false, // Alternative left
    d: false, // Alternative right
    w: false, // Alternative jump
    ' ': false // Spacebar for jumping
};

// Listen for when a key is pressed down
window.addEventListener('keydown', (e) => {
    // Allow pressing 'M' to mute/unmute music when not typing in an input
    if ((e.key === 'm' || e.key === 'M') && document.activeElement.tagName !== 'INPUT') {
        gameMusic.toggleMute();
        updateMuteButton();
    }

    // If the key pressed is one we track in our 'keys' object, set its state to true (pressed)
    if (keys.hasOwnProperty(e.key)) {
        keys[e.key] = true;

        // Start the water countdown on the very first jump keypress
        if (!playerHasStarted && (e.key === 'ArrowUp' || e.key === 'w' || e.key === ' ')) {
            playerHasStarted = true;
            startTime = Date.now();
        }
    }
});

// Listen for when a key is released
window.addEventListener('keyup', (e) => {
    // If the key released is one we track, set its state to false (unpressed)
    if (keys.hasOwnProperty(e.key)) keys[e.key] = false;
});

// --- Entity Arrays and Global Variables ---
// The main player object
let player;
// Array holding all the platforms currently in the game
let platforms = [];
// Array holding all the collectable coins
let coins = [];
// Array holding all visual particle effects (e.g., when a coin is collected)
let particles = [];
// Array holding the decorative fish that swim underneath the water
let fishes = [];

// --- Rising Water Hazard Variables ---
// The current vertical position (Y coordinate) of the water level
let waterY;
// How fast the water is currently rising (pixels per frame)
let waterSpeed;
// Maximum speed where the water stabilizes to reduce player pressure
const MAX_WATER_SPEED = 1.0;
// Boolean flag indicating if the water has started rising yet
let waterHasRisen = false;
// Records the timestamp of the player's first keypress, used to delay the water
let startTime;
// Flag that becomes true the moment the player presses any key for the first time
let playerHasStarted = false;

// --- Game Initialization ---
// This function sets up a new game, resetting all variables and entities
function init() {
    // Create a new player instance (resetting position, velocity, etc.)
    player = new Player();

    // Clear out any existing entities from the previous game
    platforms = [];
    coins = [];
    particles = [];
    fishes = [];

    // Spawn 8 decorative fish to swim around
    for (let i = 0; i < 8; i++) {
        fishes.push(new Fish());
    }

    // Set the initial water level far below the screen so it's hidden
    waterY = canvas.height + 5000;
    // Set the starting speed of the rising water
    waterSpeed = 0.5;
    // Reset the water flag so it waits before rising
    waterHasRisen = false;
    // Reset the player-started flag so the countdown doesn't begin until first keypress
    playerHasStarted = false;
    startTime = null;

    // Reset score to 0 and update the UI
    score = 0;
    scoreElement.innerText = score;

    // Clear the game over state and hide the game over screen
    isGameOver = false;
    gameOverScreen.classList.add('hidden');

    // Create the very first platform at the bottom of the screen for the player to stand on
    platforms.push(new Platform(50, canvas.height - 50, 700, 20));

    // Procedurally generate the initial set of platforms going upwards
    generateLevel();

    // Start background music when the game starts
    updateMuteButton();
    gameMusic.start();

    // Kick off the main game loop
    gameLoop();
}

// --- Level Generation ---
// Generates a chunk of platforms above the current ones
function generateLevel() {
    // Start generating slightly above the bottom of the canvas
    let currentY = canvas.height - 50;

    // Loop to create 15 initial platforms
    for (let i = 0; i < 15; i++) {
        // Move the Y coordinate up by a random amount between 70 and 130 pixels
        currentY -= Math.random() * 60 + 70;

        // Pick a random width for the platform between 80 and 200 pixels
        const width = Math.random() * 120 + 80;

        // Pick a random X position so the platform fits entirely within the screen width
        const x = Math.random() * (canvas.width - width);

        // Add the newly created platform to our array
        platforms.push(new Platform(x, currentY, width, 15));

        // 60% chance to spawn a collectable coin on top of this platform
        if (Math.random() > 0.4) {
            // Place the coin in the middle of the platform, slightly above it
            coins.push(new Coin(x + width / 2, currentY - 30));
        }
    }
}

// --- Collision Detection ---
// Checks if the player is touching any uncollected coins
function checkCoinCollisions() {
    for (let coin of coins) {
        // Only check coins that haven't been collected yet
        if (!coin.collected) {
            // Calculate the absolute distance between the center of the player and the center of the coin
            const distX = Math.abs(player.x + player.width / 2 - coin.x);
            const distY = Math.abs(player.y + player.height / 2 - coin.y);

            // Simple Axis-Aligned Bounding Box (AABB) / Circle collision approximation
            if (distX < player.width / 2 + coin.radius && distY < player.height / 2 + coin.radius) {
                // Mark the coin as collected so it disappears
                coin.collected = true;

                // Increase the score by 10 and update the HTML text
                score += 10;
                scoreElement.innerText = score;

                // Spawn 10 visual particles at the coin's location for a burst effect
                for (let i = 0; i < 10; i++) {
                    particles.push(new Particle(coin.x, coin.y));
                }
            }
        }
    }
}

// --- Camera Logic ---
// Simulates a scrolling camera by moving everything downwards when the player goes too high
function updateCamera() {
    // Determine the threshold height; if the player goes above this, the camera moves
    const targetMiddle = canvas.height / 4;

    // Check if the player is higher up (smaller Y value) than the threshold
    if (player.y < targetMiddle) {
        // Calculate how far the player is above the threshold
        const diff = targetMiddle - player.y;

        // Push the player down to stay at the threshold line
        player.y += diff;

        // Move all platforms down by the same amount to create the illusion of upward movement
        for (let p of platforms) {
            p.y += diff;
        }
        // Move all coins down
        for (let c of coins) {
            c.originY += diff; // Update the origin so bobbing animation doesn't break
            c.y += diff;
        }
        // Move all particles down
        for (let p of particles) {
            p.y += diff;
        }

        // Also push the rising water down so it doesn't instantly catch up
        waterY += diff;
    }

    // --- Memory Management / Garbage Collection ---
    // Remove entities that have fallen below the screen to save memory
    platforms = platforms.filter(p => p.y < canvas.height + 50);
    // Remove collected coins AND coins that fell off the bottom
    coins = coins.filter(c => c.y < canvas.height + 50 && !c.collected);
    // Remove particles whose life has depleted
    particles = particles.filter(p => p.life > 0);

    // --- Infinite Generation ---
    // If we have fewer than 15 platforms, generate a new one at the very top
    if (platforms.length < 15) {
        // Find the platform with the smallest Y value (the highest one on screen)
        const highestPlatform = platforms.reduce((min, p) => p.y < min.y ? p : min, platforms[0]);

        // Calculate the position for the next platform above the current highest one
        const newY = highestPlatform.y - (Math.random() * 60 + 70);
        const width = Math.random() * 120 + 80;
        const x = Math.random() * (canvas.width - width);

        // Add the new platform
        platforms.push(new Platform(x, newY, width, 15));

        // 60% chance to add a coin to this new platform
        if (Math.random() > 0.4) {
            coins.push(new Coin(x + width / 2, newY - 30));
        }
    }
}


// --- Game Over Logic ---
// Called when the player dies (e.g., touches the rising water)
function endGame() {
    // Set flag to stop the game loop from updating logic
    isGameOver = true;

    // Stop the background music
    gameMusic.stop();

    // Show the Game Over screen and hide the in-game UI
    gameOverScreen.classList.remove('hidden');
    gameUi.classList.add('hidden');

    // Stop the animation frame loop completely
    cancelAnimationFrame(animationId);

    // Save the final score into localStorage so it persists across page reloads
    localStorage.setItem('gravityPrevScore', score);

    // Leaderboard score submission: only players with verified accounts can appear
    const username = localStorage.getItem('gravityUsername');
    if (!username) {
        if (rankingFeedback) {
            rankingFeedback.innerHTML = '⚠️ <em>No account linked. Create an account in the menu to join the Ranking!</em>';
            rankingFeedback.classList.remove('hidden');
        }
    } else {
        if (rankingFeedback) {
            rankingFeedback.innerText = 'Submitting score...';
            rankingFeedback.classList.remove('hidden');
        }

        fetch(`${window.API_BASE_URL}/api/scores`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: username, score: score })
        })
        .then(res => res.json())
        .then(data => {
            if (rankingFeedback) {
                if (data.id) {
                    rankingFeedback.innerHTML = '🏆 <strong>Top 10 High Score recorded!</strong>';
                } else if (data.message) {
                    rankingFeedback.innerText = data.message;
                } else if (data.error) {
                    rankingFeedback.innerText = data.error;
                }
            }
        })
        .catch(err => {
            console.warn('Could not save score to server:', err);
            if (rankingFeedback) rankingFeedback.classList.add('hidden');
        });
    }
}

// --- Main Game Loop ---
// This function runs every single frame to update the game logic and draw visuals
function gameLoop() {
    // If the game is over, stop updating and drawing entirely
    if (isGameOver) return;

    // 1. Clear the entire canvas from the previous frame to prepare for the new frame
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // 2. Update the logic for all entities
    player.update(platforms); // Update player physics and collision with platforms
    checkCoinCollisions();    // Check if player picked up coins
    updateCamera();           // Move the screen down if the player went too high

    // 3. Rising Water Logic
    if (!waterHasRisen) {
        // Only start the countdown once the player has pressed a key
        if (playerHasStarted && Date.now() - startTime >= 3000) {
            // Bring the water into view right at the bottom of the screen
            waterY = canvas.height - 20;
            // Mark the flag so it doesn't enter this block again
            waterHasRisen = true;
        }
    } else {
        // Advance the rising water upwards (subtracting from Y moves it up)
        waterY -= waterSpeed;

        // Accelerate water slowly until it stabilizes at MAX_WATER_SPEED
        if (waterSpeed < MAX_WATER_SPEED) {
            waterSpeed = Math.min(waterSpeed + 0.0005, MAX_WATER_SPEED);
        }

        // Prevent the water from ever falling below the screen again due to camera movement
        if (waterY > canvas.height - 20) {
            waterY = canvas.height - 20;
        }
    }

    // 4. Draw all game entities onto the canvas

    // Draw all platforms
    for (let p of platforms) {
        p.draw(ctx);
    }

    // Update animation and draw all uncollected coins
    for (let c of coins) {
        c.update();
        c.draw(ctx);
    }

    // Update life/physics and draw all explosion particles
    for (let p of particles) {
        p.update();
        p.draw(ctx);
    }

    // Draw the player character
    player.draw(ctx);

    // Update and draw the decorative fish underneath the water layer
    for (let f of fishes) {
        f.update();
        // The fish need to know the waterY so they only render below it
        f.draw(ctx, waterY);
    }

    // --- Draw the Rising Water Hazard ---
    // The water is drawn on top of the player and platforms to obscure them

    // Calculate a 'time' variable used to animate the sine waves continuously
    const time = Date.now() * 0.003;

    // Draw the background layer of the water (faint wave for depth effect)
    ctx.fillStyle = 'rgba(0, 150, 255, 0.2)'; // Transparent blue
    ctx.beginPath();
    ctx.moveTo(0, canvas.height + 500); // Start way below the screen

    // Draw the wavy top edge across the screen width
    for (let x = 0; x <= canvas.width; x += 20) {
        // Calculate the vertical offset using a sine wave formula
        let waveOffset = Math.sin(x * 0.015 + time * 0.7 + Math.PI) * 10;
        if (x === 0) ctx.lineTo(x, waterY - 8 + waveOffset);
        else ctx.lineTo(x, waterY - 8 + waveOffset);
    }
    // Complete the polygon by drawing down to the bottom right and left
    ctx.lineTo(canvas.width, canvas.height + 500);
    ctx.closePath();
    ctx.fill();

    // Draw the foreground main layer of the water
    ctx.fillStyle = 'rgba(0, 200, 255, 0.4)'; // Slightly darker transparent blue
    ctx.beginPath();
    ctx.moveTo(0, canvas.height + 500);

    for (let x = 0; x <= canvas.width; x += 20) {
        let waveOffset = Math.sin(x * 0.02 + time) * 6;
        if (x === 0) ctx.lineTo(x, waterY + waveOffset);
        else ctx.lineTo(x, waterY + waveOffset);
    }
    ctx.lineTo(canvas.width, canvas.height + 500);
    ctx.closePath();
    ctx.fill();

    // Draw a bright, glowing line at the very crest of the water wave
    ctx.strokeStyle = '#00e5ff'; // Cyan color
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    // Add a glowing shadow effect
    ctx.shadowBlur = 15;
    ctx.shadowColor = '#00e5ff';
    ctx.beginPath();

    for (let x = 0; x <= canvas.width; x += 20) {
        let waveOffset = Math.sin(x * 0.02 + time) * 6;
        if (x === 0) ctx.moveTo(x, waterY + waveOffset);
        else ctx.lineTo(x, waterY + waveOffset);
    }
    ctx.stroke();
    // Reset shadow blur so it doesn't affect other drawings in the next frame
    ctx.shadowBlur = 0;

    // Request the browser to call gameLoop again before the next repaint (~60 FPS)
    animationId = requestAnimationFrame(gameLoop);
}

// --- UI Event Listeners ---

// When the restart button is clicked on the Game Over screen
restartBtn.addEventListener('click', () => {
    cancelAnimationFrame(animationId); // Stop any lingering game loops
    gameOverScreen.classList.add('hidden'); // Hide the game over screen
    gameUi.classList.remove('hidden'); // Show the score UI again
    init(); // Restart the game from scratch
});

// When the 'Menu' button is clicked on the Game Over screen
menuBtn.addEventListener('click', () => {
    gameMusic.stop();
    gameOverScreen.classList.add('hidden'); // Hide game over screen
    // Load the previous score from local storage to display on the menu
    prevScoreDisplay.innerText = localStorage.getItem('gravityPrevScore') || 0;
    mainMenu.classList.remove('hidden'); // Show the main menu screen
});

// Toggle music mute/unmute from the HUD button
if (muteBtn) {
    muteBtn.addEventListener('click', () => {
        gameMusic.toggleMute();
        updateMuteButton();
        muteBtn.blur();
    });
}

// --- Account & Auth State Management ---

function showFeedback(el, message, type = 'error') {
    if (!el) return;
    el.innerText = message;
    el.className = `feedback-text ${type}`;
    el.classList.remove('hidden');
}

function clearFeedback(el) {
    if (!el) return;
    el.innerText = '';
    el.className = 'feedback-text hidden';
}

function setConnectedState(name) {
    if (userConnectedBadge) userConnectedBadge.classList.remove('hidden');
    if (playerNameDisplay) playerNameDisplay.innerText = name;
    if (authButtonsGroup) authButtonsGroup.classList.add('hidden');
}

function setDisconnectedState() {
    if (userConnectedBadge) userConnectedBadge.classList.add('hidden');
    if (authButtonsGroup) authButtonsGroup.classList.remove('hidden');
    if (playerNameDisplay) playerNameDisplay.innerText = '';
}

// ── Modal Open / Close Handlers ─────────────────────────────────────────────

function closeRegisterModal() {
    if (modalRegister) modalRegister.classList.add('hidden');
    if (mainMenu) mainMenu.classList.remove('hidden');
    if (registerUsernameInput) registerUsernameInput.value = '';
    if (registerPasswordInput) registerPasswordInput.value = '';
    clearFeedback(registerFeedback);
}

function closeConnectModal() {
    if (modalConnect) modalConnect.classList.add('hidden');
    if (mainMenu) mainMenu.classList.remove('hidden');
    if (connectIdentifierInput) connectIdentifierInput.value = '';
    if (connectPasswordInput) connectPasswordInput.value = '';
    clearFeedback(connectFeedback);
}

// Expose globally for HTML onclick attributes
window.closeRegisterModal = closeRegisterModal;
window.closeConnectModal = closeConnectModal;

// Open Create Account Modal
if (btnOpenRegister) {
    btnOpenRegister.addEventListener('click', () => {
        if (modalRegister) {
            modalRegister.classList.remove('hidden');
            clearFeedback(registerFeedback);
            if (registerUsernameInput) registerUsernameInput.focus();
        }
    });
}

// Close Create Account Modal
if (btnCloseRegister) btnCloseRegister.addEventListener('click', closeRegisterModal);
if (btnCancelRegister) btnCancelRegister.addEventListener('click', closeRegisterModal);

// Open Connect Modal
if (btnOpenConnect) {
    btnOpenConnect.addEventListener('click', () => {
        if (modalConnect) {
            modalConnect.classList.remove('hidden');
            clearFeedback(connectFeedback);
            if (connectIdentifierInput) connectIdentifierInput.focus();
        }
    });
}

// Close Connect Modal
if (btnCloseConnect) btnCloseConnect.addEventListener('click', closeConnectModal);
if (btnCancelConnect) btnCancelConnect.addEventListener('click', closeConnectModal);

// Close modals when clicking outside (on the backdrop)
if (modalRegister) {
    modalRegister.addEventListener('click', (e) => {
        if (e.target === modalRegister) closeRegisterModal();
    });
}

if (modalConnect) {
    modalConnect.addEventListener('click', (e) => {
        if (e.target === modalConnect) closeConnectModal();
    });
}

// Close modals with Escape key
window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        closeRegisterModal();
        closeConnectModal();
    }
});

// ── Register Flow ───────────────────────────────────────────────────────────

if (registerSubmitBtn) {
    registerSubmitBtn.addEventListener('click', async () => {
        clearFeedback(registerFeedback);
        const name = (registerUsernameInput.value || '').trim();
        const password = registerPasswordInput ? registerPasswordInput.value : '';

        if (!name || name.length < 2) {
            showFeedback(registerFeedback, 'Username must be at least 2 characters long.', 'error');
            registerUsernameInput.focus();
            return;
        }

        if (!password || password.length === 0) {
            showFeedback(registerFeedback, 'Please enter a password.', 'error');
            if (registerPasswordInput) registerPasswordInput.focus();
            return;
        }

        registerSubmitBtn.disabled = true;
        registerSubmitBtn.innerText = 'Creating...';

        try {
            const res = await fetch(`${window.API_BASE_URL}/api/auth/register`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name, password })
            });
            const data = await res.json();

            if (!res.ok) {
                showFeedback(registerFeedback, data.error || 'Could not create account.', 'error');
                return;
            }

            localStorage.setItem('gravityUsername', data.name);
            setConnectedState(data.name);
            closeRegisterModal();
        } catch (err) {
            showFeedback(registerFeedback, 'Server unreachable. Please check backend status.', 'error');
        } finally {
            registerSubmitBtn.disabled = false;
            registerSubmitBtn.innerText = 'Create Account';
        }
    });
}

if (registerUsernameInput) {
    registerUsernameInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && registerPasswordInput) registerPasswordInput.focus();
    });
}
if (registerPasswordInput) {
    registerPasswordInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && registerSubmitBtn) registerSubmitBtn.click();
    });
}

// ── Connect Flow ────────────────────────────────────────────────────────────

if (connectLoginBtn) {
    connectLoginBtn.addEventListener('click', async () => {
        clearFeedback(connectFeedback);
        const name = (connectIdentifierInput.value || '').trim();
        const password = connectPasswordInput ? connectPasswordInput.value : '';

        if (!name) {
            showFeedback(connectFeedback, 'Please enter your username.', 'error');
            connectIdentifierInput.focus();
            return;
        }

        if (!password || password.length === 0) {
            showFeedback(connectFeedback, 'Please enter your password.', 'error');
            if (connectPasswordInput) connectPasswordInput.focus();
            return;
        }

        connectLoginBtn.disabled = true;
        connectLoginBtn.innerText = 'Connecting...';

        try {
            const res = await fetch(`${window.API_BASE_URL}/api/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name, password })
            });
            const data = await res.json();

            if (!res.ok) {
                showFeedback(connectFeedback, data.error || 'Login failed.', 'error');
                return;
            }

            localStorage.setItem('gravityUsername', data.name);
            setConnectedState(data.name);
            closeConnectModal();
        } catch (err) {
            showFeedback(connectFeedback, 'Server unreachable. Please check connection.', 'error');
        } finally {
            connectLoginBtn.disabled = false;
            connectLoginBtn.innerText = 'Connect';
        }
    });
}

if (connectIdentifierInput) {
    connectIdentifierInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && connectPasswordInput) connectPasswordInput.focus();
    });
}

if (connectPasswordInput) {
    connectPasswordInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && connectLoginBtn) connectLoginBtn.click();
    });
}

// ── Disconnect ──────────────────────────────────────────────────────────────
if (logoutBtn) {
    logoutBtn.addEventListener('click', () => {
        localStorage.removeItem('gravityUsername');
        localStorage.removeItem('gravityEmail');
        setDisconnectedState();
    });
}

// ── Play Game Button ────────────────────────────────────────────────────────
playBtn.addEventListener('click', () => {
    mainMenu.classList.add('hidden'); // Hide the menu
    gameUi.classList.remove('hidden'); // Show the score UI
    init(); // Start the game!
});

// ── App Entry Point ─────────────────────────────────────────────────────────
window.onload = async () => {
    // Silently wake up free-tier backend while player views menu or plays
    if (window.API_BASE_URL) {
        fetch(`${window.API_BASE_URL}/api/health`).catch(() => {});
    }

    localStorage.removeItem('gravityEmail');
    const savedName = localStorage.getItem('gravityUsername');
    if (savedName) {
        try {
            const res = await fetch(`${window.API_BASE_URL}/api/players/check/${encodeURIComponent(savedName)}`);
            const data = await res.json();
            if (data.exists) {
                setConnectedState(savedName);
            } else {
                localStorage.removeItem('gravityUsername');
                setDisconnectedState();
            }
        } catch {
            setConnectedState(savedName);
        }
    } else {
        setDisconnectedState();
    }

    const prevScore = localStorage.getItem('gravityPrevScore');
    if (prevScore) {
        prevScoreDisplay.innerText = prevScore;
    }
};
