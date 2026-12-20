const app = require('../app');
const pool = require('../config/db');
const resetTestDatabase = require('./setup/reset-test-db');
const { login } = require('./helpers/session');

beforeAll(async () => {
	await resetTestDatabase();
});

beforeEach(async () => {
	await resetTestDatabase();
});

afterAll(async () => {
	await pool.end();
});

describe('protected route and queue behavior', () => {
	it('allows a student to open their own My Tickets page', async () => {
		const { agent } = await login(app, 'student1@test.local', 'testpass123');
		await agent.get('/queue/mine').expect(200).expect(/My queue tickets/);
	});

	it('allows a valid POST to create a queue ticket', async () => {
		const { agent } = await login(app, 'student1@test.local', 'testpass123');
		const dashboard = await agent.get('/dashboard').expect(200);
		const csrfToken = dashboard.text.match(/name="_csrf" value="([^"]+)"/)[1];
		const [services] = await pool.execute(
			"SELECT id FROM services WHERE name='Cashier'",
		);
		await agent
			.post('/queue/join')
			.type('form')
			.send({ _csrf: csrfToken, service_id: String(services[0].id) })
			.expect(302);
		const [tickets] = await pool.execute(
			'SELECT * FROM queue_tickets q JOIN users u ON u.id=q.student_id WHERE u.email=? AND q.service_id=?',
			['student1@test.local', services[0].id],
		);
		expect(tickets).toHaveLength(1);
	});

	it('rejects an invalid service selection', async () => {
		const { agent } = await login(app, 'student1@test.local', 'testpass123');
		const dashboard = await agent.get('/dashboard').expect(200);
		const csrfToken = dashboard.text.match(/name="_csrf" value="([^"]+)"/)[1];
		await agent
			.post('/queue/join')
			.type('form')
			.send({ _csrf: csrfToken, service_id: '999999' })
			.expect(302);
		const [tickets] = await pool.execute(
			'SELECT * FROM queue_tickets q JOIN users u ON u.id=q.student_id WHERE u.email=?',
			['student1@test.local'],
		);
		expect(tickets).toHaveLength(1);
	});

	it('redirects an anonymous visitor from protected pages', async () => {
		const request = require('supertest');
		await request(app).get('/dashboard').expect(302).expect('Location', '/login');
	});

	it('prevents Student 2 from cancelling Student 1 ticket', async () => {
		const { agent } = await login(app, 'student2@test.local', 'testpass123');
		const minePage = await agent.get('/queue/mine').expect(200);
		const csrfToken = minePage.text.match(/name="_csrf" value="([^"]+)"/)[1];
		const [rows] = await pool.execute(
			'SELECT q.id FROM queue_tickets q JOIN users u ON u.id=q.student_id WHERE u.email=?',
			['student1@test.local'],
		);
		await agent
			.post(`/queue/${rows[0].id}/cancel`)
			.type('form')
			.send({ _csrf: csrfToken })
			.expect(302);
		const [tickets] = await pool.execute(
			'SELECT status FROM queue_tickets WHERE id=?',
			[rows[0].id],
		);
		expect(tickets[0].status).toBe('waiting');
	});

	it('returns 403 when a student opens the staff queue', async () => {
		const { agent } = await login(app, 'student1@test.local', 'testpass123');
		await agent.get('/queue/staff').expect(403);
	});

	it('rejects a POST with a missing CSRF token', async () => {
		const { agent } = await login(app, 'student1@test.local', 'testpass123');
		await agent.post('/queue/join').type('form').send({ service_id: '1' }).expect(403);
	});
});
