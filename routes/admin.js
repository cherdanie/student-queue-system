const r = require('express').Router(),
  pool = require('../config/db'),
  { requireRole } = require('../middleware/auth'),
  { validateServiceName } = require('../lib/validation'),
  ah = require('../middleware/async');
r.get(
  '/services',
  requireRole('admin'),
  ah(async (q, s) => {
    const [services] = await pool.execute('SELECT * FROM services ORDER BY name');
    s.render('services', { title: 'Manage Services', services });
  }),
);
r.post(
  '/services',
  requireRole('admin'),
  ah(async (q, s) => {
    const nameResult = validateServiceName(q.body.name),
      description = String(q.body.description || '').trim();
    if (!nameResult.valid) {
      q.flash('error', nameResult.errors[0]);
      return s.redirect('/admin/services');
    }
    if (description.length > 255) {
      q.flash('error', 'Description must be 255 characters or fewer.');
      return s.redirect('/admin/services');
    }
    try {
      await pool.execute('INSERT INTO services(name,description) VALUES(?,?)', [
        nameResult.cleaned,
        description || null,
      ]);
      q.flash('success', 'Service added.');
    } catch (e) {
      if (e.code === 'ER_DUP_ENTRY') q.flash('error', 'Service already exists.');
      else throw e;
    }
    s.redirect('/admin/services');
  }),
);
r.post(
  '/services/:id/toggle',
  requireRole('admin'),
  ah(async (q, s) => {
    await pool.execute('UPDATE services SET is_active=IF(is_active=1,0,1) WHERE id=?', [
      Number(q.params.id),
    ]);
    q.flash('success', 'Service availability updated.');
    s.redirect('/admin/services');
  }),
);
module.exports = r;
