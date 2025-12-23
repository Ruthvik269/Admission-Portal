const sqlite3 = require('sqlite3');
const { open } = require('sqlite');

async function migrate() {
    const db = await open({
        filename: './database.sqlite',
        driver: sqlite3.Database
    });

    try {
        // 1. Try to add the column without the default
        await db.exec('ALTER TABLE students ADD COLUMN created_at DATETIME');
        console.log("Column added.");
    } catch (e) {
        if (e.message.includes("duplicate column name")) {
            console.log("Column already exists.");
        } else {
            console.error("Error adding column:", e.message);
        }
    }

    // 2. Update existing rows
    await db.run("UPDATE students SET created_at = CURRENT_TIMESTAMP WHERE created_at IS NULL");
    console.log("Rows updated.");

    await db.close();
}

migrate().catch(console.error);
