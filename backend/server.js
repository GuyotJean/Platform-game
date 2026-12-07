const express = require('express');
const path = require('path');
const crypto = require('crypto');
const pool = require('./db');
const { sendVerificationEmail } = require('./mailer');

const app = express();
const PORT = 3000;

// Parse JSON request bodies
app.use(express.json());

// Serve all static files from the frontend folder
app.use(express.static(path.join(__dirname, '..', 'frontend')));

// ── Password & Email Helpers ─────────────────────────────────────────────────
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

// POST /api/auth/send-code  →  Validate credentials and send a 6-digit verification code
app.post('/api/auth/send-code', async (req, res) => {
    const { name, email, password } = req.body;

    if (!name || typeof name !== 'string' || name.trim().length < 2) {
        return res.status(400).json({ error: 'Username must be at least 2 characters long.' });
    }
    if (name.trim().length > 30) {
        return res.status(400).json({ error: 'Username cannot exceed 30 characters.' });
    }
    if (!email || typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
        return res.status(400).json({ error: 'Please provide a valid email address.' });
    }
    if (typeof password !== 'string' || password.length === 0) {
        return res.status(400).json({ error: 'Please enter a password.' });
    }

    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();

    try {
        // 1. Check if username is already taken
        const [existingName] = await pool.execute(
            'SELECT id FROM players WHERE LOWER(name) = ?',
            [trimmedName.toLowerCase()]
        );
        if (existingName.length > 0) {
            return res.status(409).json({ error: 'This username is already taken. Please choose another.' });
        }

        // 2. Check if email is already registered
        const [existingEmail] = await pool.execute(
            'SELECT id FROM players WHERE LOWER(email) = ?',
            [trimmedEmail]
        );
        if (existingEmail.length > 0) {
            return res.status(409).json({ error: 'An account with this email already exists.' });
        }

        // 3. Generate 6-digit verification code
        const code = Math.floor(100000 + Math.random() * 900000).toString();
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

        // 4. Clean up any previous codes for this email and save new one
        await pool.execute('DELETE FROM email_verifications WHERE LOWER(email) = ?', [trimmedEmail]);
        await pool.execute(
            'INSERT INTO email_verifications (email, code, expires_at) VALUES (?, ?, ?)',
            [trimmedEmail, code, expiresAt]
        );

        // 5. Send verification email (and logs to terminal)
        await sendVerificationEmail(trimmedEmail, code);

        res.json({
            success: true,
            message: `Verification code sent to ${trimmedEmail}!`
        });
    } catch (err) {
        console.error('[auth/send-code] Error:', err.message);
        res.status(500).json({ error: 'Internal server error. Please try again.' });
    }
});

// POST /api/auth/verify-code  →  Verify code and finalize account creation
app.post('/api/auth/verify-code', async (req, res) => {
    const { name, email, password, code } = req.body;

    if (!name || !email || typeof password !== 'string' || password.length === 0 || !code) {
        return res.status(400).json({ error: 'Name, email, password, and verification code are required.' });
    }

    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedCode = String(code).trim();

    try {
        // 1. Validate code from email_verifications
        const [codeRows] = await pool.execute(
            'SELECT * FROM email_verifications WHERE LOWER(email) = ? AND code = ? AND expires_at > NOW() ORDER BY id DESC LIMIT 1',
            [trimmedEmail, trimmedCode]
        );

        if (codeRows.length === 0) {
            return res.status(400).json({ error: 'Invalid or expired verification code. Please request a new one.' });
        }

        // 2. Verify username or email hasn't been taken in the meantime
        const [existing] = await pool.execute(
            'SELECT id FROM players WHERE LOWER(name) = ? OR LOWER(email) = ?',
            [trimmedName.toLowerCase(), trimmedEmail]
        );
        if (existing.length > 0) {
            return res.status(409).json({ error: 'Username or email already in use.' });
        }

        // 3. Hash password and create the player account
        const passwordHash = hashPassword(password);
        const [insertResult] = await pool.execute(
            'INSERT INTO players (name, email, password_hash) VALUES (?, ?, ?)',
            [trimmedName, trimmedEmail, passwordHash]
        );

        // 4. Delete used verification codes
        await pool.execute('DELETE FROM email_verifications WHERE LOWER(email) = ?', [trimmedEmail]);

        console.log(`[auth] Account successfully verified and created: "${trimmedName}" (${trimmedEmail})`);

        res.status(201).json({
            id: insertResult.insertId,
            name: trimmedName,
            email: trimmedEmail
        });
    } catch (err) {
        console.error('[auth/verify-code] Error:', err.message);
        res.status(500).json({ error: 'Internal server error. Please try again.' });
    }
});

// POST /api/auth/login  →  Log in with username/email and password
app.post('/api/auth/login', async (req, res) => {
    const { identifier, password } = req.body;
    const trimmed = (identifier || '').trim();

    if (!trimmed || typeof password !== 'string' || password.length === 0) {
        return res.status(400).json({ error: 'Username/email and password are required.' });
    }

    try {
        const [rows] = await pool.execute(
            'SELECT id, name, email, password_hash FROM players WHERE LOWER(name) = ? OR LOWER(email) = ?',
            [trimmed.toLowerCase(), trimmed.toLowerCase()]
        );

        if (rows.length === 0) {
            return res.status(404).json({ error: 'No account found with this username or email.' });
        }

        const player = rows[0];

        // Legacy account created before passwords existed
        if (!player.password_hash) {
            return res.status(200).json({
                needsPasswordSetup: true,
                needsEmail: !player.email,
                playerName: player.name,
                message: 'This account does not have a password yet. Verify via email to set your password.'
            });
        }

        if (!verifyPassword(password, player.password_hash)) {
            return res.status(401).json({ error: 'Incorrect password.' });
        }

        console.log(`[auth] User logged in with password: "${player.name}"`);

        res.json({
            id: player.id,
            name: player.name,
            email: player.email
        });
    } catch (err) {
        console.error('[auth/login] Error:', err.message);
        res.status(500).json({ error: 'Internal server error. Please try again.' });
    }
});

// POST /api/auth/send-login-code  →  Send verification code to an existing player
app.post('/api/auth/send-login-code', async (req, res) => {
    const { identifier, email: fallbackEmail } = req.body;
    const trimmed = (identifier || '').trim();

    if (!trimmed) {
        return res.status(400).json({ error: 'Please enter your username or email.' });
    }

    try {
        const [rows] = await pool.execute(
            'SELECT id, name, email FROM players WHERE LOWER(name) = ? OR LOWER(email) = ?',
            [trimmed.toLowerCase(), trimmed.toLowerCase()]
        );

        if (rows.length === 0) {
            return res.status(404).json({ error: 'No account found with this username or email.' });
        }

        const player = rows[0];
        let targetEmail = player.email;

        // Handle legacy accounts without an email
        if (!targetEmail) {
            if (!fallbackEmail || !EMAIL_REGEX.test(fallbackEmail.trim())) {
                return res.status(200).json({
                    needsEmail: true,
                    playerName: player.name,
                    message: 'Please provide an email address to link to this account.'
                });
            }
            targetEmail = fallbackEmail.trim().toLowerCase();
        }

        const code = Math.floor(100000 + Math.random() * 900000).toString();
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

        await pool.execute('DELETE FROM email_verifications WHERE LOWER(email) = ?', [targetEmail.toLowerCase()]);
        await pool.execute(
            'INSERT INTO email_verifications (email, code, expires_at) VALUES (?, ?, ?)',
            [targetEmail.toLowerCase(), code, expiresAt]
        );

        await sendVerificationEmail(targetEmail, code);

        const atIdx = targetEmail.indexOf('@');
        const masked = targetEmail.length > 3 && atIdx > 1 
            ? targetEmail[0] + '***' + targetEmail.slice(atIdx - 1) 
            : targetEmail;

        res.json({
            success: true,
            message: `Login code sent to ${masked}!`,
            targetEmail: targetEmail,
            playerName: player.name
        });
    } catch (err) {
        console.error('[auth/send-login-code] Error:', err.message);
        res.status(500).json({ error: 'Internal server error. Please try again.' });
    }
});

// POST /api/auth/verify-login  →  Verify code and log into existing/legacy account
app.post('/api/auth/verify-login', async (req, res) => {
    const { identifier, email, password, code } = req.body;
    const trimmedId = (identifier || '').trim();
    const trimmedEmail = (email || '').trim().toLowerCase();
    const trimmedCode = (code || '').trim();

    if ((!trimmedId && !trimmedEmail) || !trimmedCode) {
        return res.status(400).json({ error: 'Identifier and verification code are required.' });
    }

    try {
        const [playerRows] = await pool.execute(
            'SELECT id, name, email, password_hash FROM players WHERE LOWER(name) = ? OR LOWER(email) = ?',
            [trimmedId.toLowerCase(), trimmedEmail.toLowerCase()]
        );

        if (playerRows.length === 0) {
            return res.status(404).json({ error: 'Player account not found.' });
        }

        const player = playerRows[0];
        const targetEmail = trimmedEmail || player.email;

        const [codeRows] = await pool.execute(
            'SELECT * FROM email_verifications WHERE LOWER(email) = ? AND code = ? AND expires_at > NOW() ORDER BY id DESC LIMIT 1',
            [targetEmail.toLowerCase(), trimmedCode]
        );

        if (codeRows.length === 0) {
            return res.status(400).json({ error: 'Invalid or expired verification code.' });
        }

        // If player had no email previously, save this verified email
        if (!player.email) {
            await pool.execute('UPDATE players SET email = ? WHERE id = ?', [targetEmail, player.id]);
            player.email = targetEmail;
        }

        // If player had no password previously and supplied one, save password_hash
        if (!player.password_hash && typeof password === 'string' && password.length > 0) {
            const passwordHash = hashPassword(password);
            await pool.execute('UPDATE players SET password_hash = ? WHERE id = ?', [passwordHash, player.id]);
        }

        await pool.execute('DELETE FROM email_verifications WHERE LOWER(email) = ?', [targetEmail.toLowerCase()]);

        console.log(`[auth] User logged in: "${player.name}" (${player.email})`);

        res.json({
            id: player.id,
            name: player.name,
            email: player.email
        });
    } catch (err) {
        console.error('[auth/verify-login] Error:', err.message);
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
            console.log(`[scores] Rejected score for "${playerName}" — no verified account`);
            return res.status(403).json({
                error: 'You must have a verified account to appear on the ranking.',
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
