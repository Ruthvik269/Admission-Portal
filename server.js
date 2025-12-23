const express = require('express');
const bodyParser = require('body-parser');
const cookieParser = require('cookie-parser');
const session = require('express-session');
const path = require('path');
const setupDb = require('./db');
require('dotenv').config();

const app = express();
const port = process.env.PORT || 3000;

let db;

app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(session({
    secret: process.env.SESSION_SECRET || 'secret',
    resave: false,
    saveUninitialized: true,
    cookie: { secure: false }
}));

app.use(express.static('public'));

// --- Authentication Middleware ---
const isAuthenticated = (role) => {
    return (req, res, next) => {
        if (req.session.user && req.session.user.role === role) {
            return next();
        }
        res.status(401).json({ error: 'Unauthorized' });
    };
};

// --- Auth Routes ---

app.post('/api/register', async (req, res) => {
    const { name, email, password, rank, score } = req.body;
    try {
        await db.run(
            'INSERT INTO students (name, email, password, rank, score, created_at) VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)',
            [name, email, password, rank, score]
        );
        res.status(201).json({ message: 'Registration successful' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Email already exists or database error' });
    }
});


app.post('/api/login', async (req, res) => {
    const { email, password, role } = req.body;
    try {
        if (role === 'admin') {
            const row = await db.get('SELECT * FROM admins WHERE username = ? AND password = ?', [email, password]);
            if (row) {
                req.session.user = { id: row.id, role: 'admin', username: row.username };
                return res.json({ message: 'Login successful', role: 'admin' });
            }
        } else {
            const row = await db.get('SELECT * FROM students WHERE email = ? AND password = ?', [email, password]);
            if (row) {
                req.session.user = { id: row.id, role: 'student', name: row.name };
                return res.json({ message: 'Login successful', role: 'student' });
            }
        }
        res.status(401).json({ error: 'Invalid credentials' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Database error' });
    }
});

app.get('/api/logout', (req, res) => {
    req.session.destroy();
    res.json({ message: 'Logged out' });
});

// --- Student Routes ---

app.get('/api/branches', async (req, res) => {
    try {
        const rows = await db.all('SELECT * FROM branches');
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: 'Database error' });
    }
});

app.get('/api/student/status', isAuthenticated('student'), async (req, res) => {
    try {
        const student = await db.get('SELECT s.*, b.name as branch_name FROM students s LEFT JOIN branches b ON s.branch_id = b.id WHERE s.id = ?', [req.session.user.id]);
        const preferences = await db.all(`
            SELECT p.priority, b.name as branch_name, b.id as branch_id, b.cutoff_score
            FROM student_preferences p
            JOIN branches b ON p.branch_id = b.id
            WHERE p.student_id = ?
            ORDER BY p.priority ASC
        `, [req.session.user.id]);
        res.json({ ...student, preferences });
    } catch (err) {
        res.status(500).json({ error: 'Database error' });
    }
});

app.post('/api/student/choose-branch', isAuthenticated('student'), async (req, res) => {
    const { branchIds } = req.body; // Array of IDs in order: [P1, P2, P3]
    if (!Array.isArray(branchIds) || branchIds.length > 3) {
        return res.status(400).json({ error: 'Invalid preferences' });
    }

    try {
        const student = await db.get('SELECT score FROM students WHERE id = ?', [req.session.user.id]);

        await db.run('BEGIN TRANSACTION');
        await db.run('DELETE FROM student_preferences WHERE student_id = ?', [req.session.user.id]);

        let autoDeclinedAll = true;
        for (let i = 0; i < branchIds.length; i++) {
            const branchId = branchIds[i];
            const branch = await db.get('SELECT cutoff_score FROM branches WHERE id = ?', [branchId]);
            const priority = i + 1;

            await db.run('INSERT INTO student_preferences (student_id, branch_id, priority) VALUES (?, ?, ?)',
                [req.session.user.id, branchId, priority]);

            if (student.score >= branch.cutoff_score) {
                autoDeclinedAll = false;
            }
        }

        const status = autoDeclinedAll ? 'declined' : 'pending';
        // We still use branch_id in students to mean "Primary Requested Branch" for display, or we can just leave it NULL until accepted.
        // Let's set it to the first preference for now.
        await db.run('UPDATE students SET branch_id = ?, status = ? WHERE id = ?', [branchIds[0] || null, status, req.session.user.id]);

        await db.run('COMMIT');

        if (autoDeclinedAll) {
            res.json({ message: 'Preferences submitted, but your score is below all selected cutoffs. Automatically declined.', status: 'declined' });
        } else {
            res.json({ message: 'Branch preferences submitted successfully.', status: 'pending' });
        }
    } catch (err) {
        await db.run('ROLLBACK');
        console.error(err);
        res.status(500).json({ error: 'Database error' });
    }
});

// --- Admin Routes ---

app.get('/api/admin/branches', isAuthenticated('admin'), async (req, res) => {
    try {
        const rows = await db.all('SELECT * FROM branches');
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: 'Database error' });
    }
});

app.post('/api/admin/update-cutoff', isAuthenticated('admin'), async (req, res) => {
    const { branchId, cutoffScore } = req.body;
    try {
        await db.run('UPDATE branches SET cutoff_score = ? WHERE id = ?', [cutoffScore, branchId]);
        res.json({ message: 'Cutoff updated successfully' });
    } catch (err) {
        res.status(500).json({ error: 'Database error' });
    }
});

app.get('/api/admin/requests', isAuthenticated('admin'), async (req, res) => {
    try {
        const students = await db.all(`
            SELECT s.id, s.name, s.email, s.rank, s.score, s.status, s.branch_id
            FROM students s 
            WHERE s.status = 'pending'
        `);

        for (let student of students) {
            student.preferences = await db.all(`
                SELECT b.name as branch_name, b.id as branch_id, b.available_seats, p.priority, b.cutoff_score
                FROM student_preferences p
                JOIN branches b ON p.branch_id = b.id
                WHERE p.student_id = ?
                ORDER BY p.priority ASC
            `, [student.id]);
        }

        res.json(students);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Database error' });
    }
});

app.post('/api/admin/handle-request', isAuthenticated('admin'), async (req, res) => {
    const { studentId, action, branchId } = req.body; // action: 'accepted' or 'declined'
    try {
        if (action === 'accepted') {
            const branch = await db.get('SELECT available_seats FROM branches WHERE id = ?', [branchId]);
            if (branch.available_seats <= 0) {
                return res.status(400).json({ error: 'No seats available in this branch' });
            }

            await db.run('UPDATE branches SET available_seats = available_seats - 1 WHERE id = ?', [branchId]);
            await db.run('UPDATE students SET status = "accepted", branch_id = ? WHERE id = ?', [branchId, studentId]);
        } else {
            await db.run('UPDATE students SET status = "declined" WHERE id = ?', [studentId]);
        }
        res.json({ message: `Request ${action} successfully` });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Database error' });
    }
});

// --- Analytics Routes ---

app.get('/api/admin/analytics/summary', isAuthenticated('admin'), async (req, res) => {
    try {
        const branchStats = await db.all('SELECT name, total_seats, available_seats FROM branches');

        const statusRatio = await db.all('SELECT status, COUNT(*) as count FROM students GROUP BY status');

        const trends = await db.all(`
            SELECT strftime('%Y-%m-%d', created_at) as date, COUNT(*) as count 
            FROM students 
            GROUP BY date 
            ORDER BY date DESC 
            LIMIT 7
        `);

        const topStudents = await db.all('SELECT name, score, rank FROM students ORDER BY score DESC LIMIT 5');

        res.json({
            branchStats: branchStats || [],
            statusRatio: statusRatio || [],
            trends: (trends || []).reverse(),
            topStudents: topStudents || []
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Database error' });
    }
});

async function start() {
    db = await setupDb();
    app.listen(port, () => {
        console.log(`Server running at http://localhost:${port}`);
    });
}

start().catch(err => {
    console.error("Failed to start server:", err);
});
