require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env.test') });

const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');

async function resetTestDatabase() {
	if (process.env.DB_NAME !== 'student_queuing_system_test') {
		throw new Error('Refusing to reset: DB_NAME must be student_queuing_system_test');
	}

	const connection = await mysql.createConnection({
		host: process.env.DB_HOST || 'localhost',
		port: Number(process.env.DB_PORT || 3306),
		user: process.env.DB_USER || 'root',
		password: process.env.DB_PASSWORD || '',
		database: process.env.DB_NAME,
	});

	try {
		await connection.query('SET FOREIGN_KEY_CHECKS = 0');
		await connection.query('DROP TABLE IF EXISTS queue_tickets');
		await connection.query('DROP TABLE IF EXISTS services');
		await connection.query('DROP TABLE IF EXISTS users');
		await connection.query('SET FOREIGN_KEY_CHECKS = 1');

		await connection.query(`
			CREATE TABLE users (
				id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
				full_name VARCHAR(120) NOT NULL,
				email VARCHAR(190) NOT NULL UNIQUE,
				password_hash VARCHAR(255) NOT NULL,
				role ENUM ('admin','staff','student') NOT NULL,
				student_number VARCHAR(40) NULL UNIQUE,
				is_active TINYINT(1) NOT NULL DEFAULT 1,
				created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
			)
		`);
		await connection.query(`
			CREATE TABLE services (
				id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
				name VARCHAR(100) NOT NULL UNIQUE,
				description VARCHAR(255),
				is_active TINYINT(1) NOT NULL DEFAULT 1,
				created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
			)
		`);
		await connection.query(`
			CREATE TABLE queue_tickets (
				id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
				ticket_number VARCHAR(20) NOT NULL,
				student_id INT UNSIGNED NOT NULL,
				service_id INT UNSIGNED NOT NULL,
				status ENUM ('waiting','called','serving','completed','cancelled','no_show') NOT NULL DEFAULT 'waiting',
				created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
				called_at DATETIME NULL,
				called_by INT UNSIGNED NULL,
				FOREIGN KEY (student_id) REFERENCES users(id),
				FOREIGN KEY (service_id) REFERENCES services(id),
				FOREIGN KEY (called_by) REFERENCES users(id),
				INDEX idx_service_created (service_id, created_at, status),
				INDEX idx_student_created (student_id, created_at)
			)
		`);

		const passwordHash = await bcrypt.hash('testpass123', 4);
		const [studentOne] = await connection.execute(
			'INSERT INTO users(full_name,email,password_hash,role,student_number) VALUES(?,?,?,?,?)',
			['Student Test One', 'student1@test.local', passwordHash, 'student', 'TEST-0001'],
		);
		const [studentTwo] = await connection.execute(
			'INSERT INTO users(full_name,email,password_hash,role,student_number) VALUES(?,?,?,?,?)',
			['Student Test Two', 'student2@test.local', passwordHash, 'student', 'TEST-0002'],
		);
		await connection.execute(
			'INSERT INTO users(full_name,email,password_hash,role,student_number) VALUES(?,?,?,?,?)',
			['Queue Test Staff', 'staff@test.local', passwordHash, 'staff', null],
		);
		await connection.execute(
			'INSERT INTO users(full_name,email,password_hash,role,student_number) VALUES(?,?,?,?,?)',
			['Admin Test', 'admin@test.local', passwordHash, 'admin', null],
		);

		const [registrar] = await connection.execute(
			'INSERT INTO services(name,description,is_active) VALUES(?,?,1)',
			['Registrar', 'Enrollment and academic records'],
		);
		const [cashier] = await connection.execute(
			'INSERT INTO services(name,description,is_active) VALUES(?,?,1)',
			['Cashier', 'Tuition and campus payments'],
		);
		await connection.execute(
			'INSERT INTO queue_tickets(ticket_number,student_id,service_id,status) VALUES(?,?,?,?)',
			['Q001', studentOne.insertId, registrar.insertId, 'waiting'],
		);
		await connection.execute(
			'INSERT INTO queue_tickets(ticket_number,student_id,service_id,status) VALUES(?,?,?,?)',
			['Q002', studentTwo.insertId, cashier.insertId, 'waiting'],
		);
	} finally {
		await connection.end();
	}
}

if (require.main === module) {
	resetTestDatabase()
		.then(() => {
			console.log('Test database reset complete.');
		})
		.catch((error) => {
			console.error(error.message);
			process.exit(1);
		});
}

module.exports = resetTestDatabase;
