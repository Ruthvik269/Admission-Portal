const sqlite3 = require('sqlite3');
const { open } = require('sqlite');

async function check() {
    const db = await open({
        filename: './database.sqlite',
        driver: sqlite3.Database
    });

    console.log("--- STUDENTS ---");
    const students = await db.all("SELECT * FROM students");
    console.log(JSON.stringify(students, null, 2));

    console.log("--- BRANCHES ---");
    const branches = await db.all("SELECT * FROM branches");
    console.log(JSON.stringify(branches, null, 2));

    console.log("--- ANALYTICS SUMMARY ---");
    const statusRatio = await db.all('SELECT status, COUNT(*) as count FROM students GROUP BY status');
    console.log("Status Ratio:", statusRatio);

    const trends = await db.all(`
        SELECT strftime('%Y-%m-%d', created_at) as date, COUNT(*) as count 
        FROM students 
        GROUP BY date 
    `);
    console.log("Trends:", trends);

    await db.close();
}

check().catch(console.error);
