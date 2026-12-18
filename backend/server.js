const express = require('express');
const path = require('path');
const crypto = require('crypto');
const pool = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

// Allow cross-origin requests from the deployed static frontend
app.use((req, res, next) => {
    const allowed = process.env.FRONTEND_URL;
    const origin = req.headers.origin;
    if (!allowed || allowed === '*') {
        res.header('Access-Control-Allow-Origin', origin || '*');
    } else {
        const list = allowed.split(',').map(s => s.trim());
        if (origin && list.includes(origin)) {
            res.header('Access-Control-Allow-Origin', origin);
        }
    }
    res.header('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
});

// Parse JSON request bodies
app.use(express.json());

// Serve all static files from the frontend folder
app.use(express.static(path.join(__dirname, '..', 'frontend')));

// Health check / wake-up ping endpoint
app.get('/api/health', (req, res) => {
    res.json({ status: 'ok' });
});

// ── Password Helpers ─────────────────────────────────────────────────────────
function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
    return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
    if (!storedHash || !storedHash.includes(':')) return false;
    const [salt, keyHex] = storedHash.split(':');
    const keyBuffer = Buffer.from(keyHex, 'hex');
    const derived = crypto.scryptSync(String(password), salt, 64);
    if (keyBuffer.length !== derived.length) return false;
    return crypto.timingSafeEqual(keyBuffer, derived);
}

// ── API Routes ──────────────────────────────────────────────────────────────

// POST /api/auth/register  →  Create a new account with username and password
app.post('/api/auth/register', async (req, res) => {
    const { name, password } = req.body;

    if (!name || typeof name !== 'string' || name.trim().length < 2) {
        return res.status(400).json({ error: 'Username must be at least 2 characters long.' });
    }
    if (name.trim().length > 30) {
        return res.status(400).json({ error: 'Username cannot exceed 30 characters.' });
    }
    if (typeof password !== 'string' || password.length === 0) {
        return res.status(400).json({ error: 'Please enter a password.' });
    }

    const trimmedName = name.trim();

    try {
        // Check if username is already taken
        const [existingName] = await pool.execute(
            'SELECT id FROM players WHERE LOWER(name) = ?',
            [trimmedName.toLowerCase()]
        );
        if (existingName.length > 0) {
            return res.status(409).json({ error: 'This username is already taken. Please choose another.' });
        }

        // Hash password and create the player account
        const passwordHash = hashPassword(password);
        const [insertResult] = await pool.execute(
            'INSERT INTO players (name, password_hash) VALUES (?, ?)',
            [trimmedName, passwordHash]
        );

        console.log(`[auth] Account created: "${trimmedName}"`);

        res.status(201).json({
            id: insertResult.insertId,
            name: trimmedName
        });
    } catch (err) {
        console.error('[auth/register] Error:', err.message);
        res.status(500).json({ error: 'Internal server error. Please try again.' });
    }
});

// POST /api/auth/login  →  Log in with username and password
app.post('/api/auth/login', async (req, res) => {
    const { name, identifier, password } = req.body;
    const trimmed = (name || identifier || '').trim();

    if (!trimmed || typeof password !== 'string' || password.length === 0) {
        return res.status(400).json({ error: 'Username and password are required.' });
    }

    try {
        const [rows] = await pool.execute(
            'SELECT id, name, password_hash FROM players WHERE LOWER(name) = ? OR LOWER(email) = ?',
            [trimmed.toLowerCase(), trimmed.toLowerCase()]
        );

        if (rows.length === 0) {
            return res.status(404).json({ error: 'No account found with this username.' });
        }

        const player = rows[0];

        // Legacy account created before passwords existed: set password on first login
        if (!player.password_hash) {
            const passwordHash = hashPassword(password);
            await pool.execute('UPDATE players SET password_hash = ? WHERE id = ?', [passwordHash, player.id]);
            console.log(`[auth] Password set on first login for legacy user: "${player.name}"`);
            return res.json({
                id: player.id,
                name: player.name
            });
        }

        if (!verifyPassword(password, player.password_hash)) {
            return res.status(401).json({ error: 'Incorrect password.' });
        }

        console.log(`[auth] User logged in: "${player.name}"`);

        res.json({
            id: player.id,
            name: player.name
        });
    } catch (err) {
        console.error('[auth/login] Error:', err.message);
        res.status(500).json({ error: 'Internal server error. Please try again.' });
    }
});

// GET /api/players/check/:name  →  Check if a player account exists
app.get('/api/players/check/:name', async (req, res) => {
    const name = (req.params.name || '').trim();
    if (!name) return res.status(400).json({ error: 'Name is required' });

    try {
        const [rows] = await pool.execute(
            'SELECT id, name FROM players WHERE LOWER(name) = ?',
            [name.toLowerCase()]
        );
        if (rows.length === 0) {
            return res.status(404).json({ exists: false });
        }
        res.json({ exists: true, player: rows[0] });
    } catch (err) {
        console.error('[players/check] Error:', err.message);
        res.status(500).json({ error: 'Database error' });
    }
});

// GET /api/players  →  List all registered players
app.get('/api/players', async (req, res) => {
    try {
        const [rows] = await pool.execute('SELECT id, name, created_at FROM players ORDER BY id');
        res.json(rows);
    } catch (err) {
        console.error('[players] Error:', err.message);
        res.status(500).json({ error: 'Database error' });
    }
});

// POST /api/scores  →  Save a score entry ONLY for verified accounts, keep top 10
app.post('/api/scores', async (req, res) => {
    const { name, score } = req.body;
    if (!name || score === undefined) {
        return res.status(400).json({ error: 'name and score are required' });
    }

    const playerName = String(name).trim();
    const playerScore = Number(score);

    if (isNaN(playerScore) || playerScore < 0) {
        return res.status(400).json({ error: 'Invalid score value' });
    }

    try {
        // ENFORCE: Only players with an existing account can appear on the ranking
        const [playerRows] = await pool.execute(
            'SELECT id, name FROM players WHERE LOWER(name) = ?',
            [playerName.toLowerCase()]
        );

        if (playerRows.length === 0) {
            console.log(`[scores] Rejected score for "${playerName}" — no account`);
            return res.status(403).json({
                error: 'You must have an account to appear on the ranking.',
                requiresAccount: true
            });
        }

        const canonicalName = playerRows[0].name;

        // Check if this score is high enough to enter the top 10
        const [countRows] = await pool.execute('SELECT COUNT(*) AS total FROM scores');
        const total = countRows[0].total;

        if (total >= 10) {
            // Find the lowest score in the current top 10
            const [minRows] = await pool.execute(
                'SELECT MIN(score) AS min_score FROM scores'
            );
            const minScore = minRows[0].min_score;

            // If the new score isn't higher than the current lowest, don't insert
            if (playerScore <= minScore) {
                console.log(`[scores] ${canonicalName} scored ${playerScore} — not in top 10`);
                return res.status(200).json({
                    message: 'Score not high enough for top 10',
                    score: playerScore
                });
            }
        }

        // Insert the new score
        const [result] = await pool.execute(
            'INSERT INTO scores (name, score) VALUES (?, ?)',
            [canonicalName, playerScore]
        );

        const entry = {
            id: result.insertId,
            name: canonicalName,
            score: playerScore
        };

        console.log(`[scores] ${canonicalName} scored ${playerScore} (Leaderboard updated)`);

        // Prune: keep only the top 10 scores
        await pool.execute(`
            DELETE FROM scores
            WHERE id NOT IN (
                SELECT id FROM (
                    SELECT id FROM scores ORDER BY score DESC LIMIT 10
                ) AS top
            )
        `);

        res.status(201).json(entry);
    } catch (err) {
        console.error('[scores] Error:', err.message);
        res.status(500).json({ error: 'Database error' });
    }
});

// GET /api/scores  →  Return the top 10 scores (only verified players), highest first
app.get('/api/scores', async (req, res) => {
    try {
        const [rows] = await pool.execute(`
            SELECT s.id, s.name, s.score, s.played_at
            FROM scores s
            INNER JOIN players p ON LOWER(s.name) = LOWER(p.name)
            ORDER BY s.score DESC
            LIMIT 10
        `);
        res.json(rows);
    } catch (err) {
        console.error('[scores] Error:', err.message);
        res.status(500).json({ error: 'Database error' });
    }
});

// Catch-all: serve index.html for any unknown route
app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'frontend', 'index.html'));
});

// ── Start server ─────────────────────────────────────────────────────────────
app.listen(PORT, async () => {
    try {
        // Test database connection on startup
        await pool.execute('SELECT 1');
        console.log('✓ Connected to MySQL database');
    } catch (err) {
        console.error('✗ MySQL connection failed:', err.message);
    }
    console.log(`Neon Gravity server running → http://localhost:${PORT}`);
});
