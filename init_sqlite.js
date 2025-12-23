const sqlite3 = require('sqlite3');
const { open } = require('sqlite');

async function init() {
    const db = await open({
        filename: './database.sqlite',
        driver: sqlite3.Database
    });

    await db.exec(`
        CREATE TABLE IF NOT EXISTS branches (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            total_seats INTEGER NOT NULL,
            available_seats INTEGER NOT NULL,
            cutoff_score REAL DEFAULT 0.0
        );

        CREATE TABLE IF NOT EXISTS admins (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS students (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL,
            rank INTEGER NOT NULL,
            score REAL NOT NULL,
            branch_id INTEGER,
            status TEXT DEFAULT 'pending',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (branch_id) REFERENCES branches(id)
        );

        CREATE TABLE IF NOT EXISTS student_preferences (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER NOT NULL,
            branch_id INTEGER NOT NULL,
            priority INTEGER NOT NULL,
            FOREIGN KEY (student_id) REFERENCES students(id),
            FOREIGN KEY (branch_id) REFERENCES branches(id)
        );
    `);

    // Schema migrations for existing databases
    try {
        await db.exec('ALTER TABLE branches ADD COLUMN cutoff_score REAL DEFAULT 0.0');
    } catch (e) { }

    try {
        // First try the one with DEFAULT, if it fails, try the simple one
        await db.exec('ALTER TABLE students ADD COLUMN created_at DATETIME DEFAULT CURRENT_TIMESTAMP');
    } catch (e) {
        try {
            await db.exec('ALTER TABLE students ADD COLUMN created_at DATETIME');
            await db.run('UPDATE students SET created_at = CURRENT_TIMESTAMP WHERE created_at IS NULL');
        } catch (e2) { }
    }

    const branchesToSeed = [
        ['Computer Science Engineering', 120, 115, 95.5],
        ['Artificial Intelligence and Machine Learning', 60, 58, 94.0],
        ['Data Science', 60, 60, 93.0],
        ['Information Science Engineering', 60, 55, 92.0],
        ['Electronics and Communication Engineering', 100, 100, 88.0],
        ['Cyber Security', 60, 60, 91.5],
        ['Electrical and Electronics Engineering', 80, 80, 82.0],
        ['Mechanical Engineering', 80, 80, 78.0],
        ['Civil Engineering', 50, 50, 75.0],
        ['Biotechnology', 40, 40, 85.0],
        ['Chemical Engineering', 40, 40, 80.0]
    ];

    for (const [name, total, avail, cutoff] of branchesToSeed) {
        const existing = await db.get("SELECT * FROM branches WHERE name = ?", [name]);
        if (existing) {
            await db.run("UPDATE branches SET cutoff_score = ?, total_seats = ?, available_seats = ? WHERE name = ?", [cutoff, total, avail, name]);
        } else {
            await db.run("INSERT INTO branches (name, total_seats, available_seats, cutoff_score) VALUES (?, ?, ?, ?)", [name, total, avail, cutoff]);
        }
    }

    // Seed admin if empty
    const admin = await db.get('SELECT * FROM admins WHERE username = "admin"');
    if (!admin) {
        await db.run("INSERT INTO admins (username, password) VALUES ('admin', 'admin123')");
    }

    console.log("Database initialized with multi-preference support.");
    await db.close();
}

init().catch(err => {
    console.error(err);
    process.exit(1);
});
