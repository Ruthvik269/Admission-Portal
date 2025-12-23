CREATE DATABASE IF NOT EXISTS college_portal;
USE college_portal;

CREATE TABLE IF NOT EXISTS branches (
    id INT PRIMARY KEY AUTO_INCREMENT,
    name VARCHAR(100) NOT NULL,
    total_seats INT NOT NULL,
    available_seats INT NOT NULL
);

CREATE TABLE IF NOT EXISTS admins (
    id INT PRIMARY KEY AUTO_INCREMENT,
    username VARCHAR(100) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL
);

CREATE TABLE IF NOT EXISTS students (
    id INT PRIMARY KEY AUTO_INCREMENT,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(100) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL,
    rank INT NOT NULL,
    score FLOAT NOT NULL,
    branch_id INT,
    status ENUM('pending', 'accepted', 'declined') DEFAULT 'pending',
    FOREIGN KEY (branch_id) REFERENCES branches(id)
);

-- Seed branches
INSERT INTO branches (name, total_seats, available_seats) VALUES
('Computer Science Engineering', 120, 120),
('Information Science Engineering', 60, 60),
('Electronics and Communication Engineering', 100, 100),
('Mechanical Engineering', 80, 80),
('Civil Engineering', 50, 50)
ON DUPLICATE KEY UPDATE name=name;

-- Seed default admin (Initial login: admin/admin123)
-- In a real app, passwords should be hashed. For this demo, we'll use simple text or assume hashing logic in code.
INSERT INTO admins (username, password) VALUES ('admin', 'admin123')
ON DUPLICATE KEY UPDATE username=username;
