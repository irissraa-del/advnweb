module.exports = async function contact(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({ error: 'Invalid enquiry.' });
  }
  // Ignore submissions that fill the hidden spam field.
  if (body._honey) return res.status(200).json({ ok: true });

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const idea = typeof body.idea === 'string' ? body.idea.trim() : '';
  const selected = Array.isArray(body.service) ? body.service : body.service ? [body.service] : [];
  const allowed = ['Brand development and franchising', 'Branding and visual identity', 'Content creation', 'Social media management', 'Web design and development'];
  if (!name || name.length > 120 || !email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !idea || idea.length > 2000 || selected.length > allowed.length || selected.some(item => !allowed.includes(item))) {
    return res.status(400).json({ error: 'Please check your enquiry details.' });
  }
  if (!process.env.RESEND_API_KEY) {
    return res.status(503).json({ error: 'Email delivery is temporarily unavailable.' });
  }

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: 'ADVN Digital <onboarding@resend.dev>',
        to: ['israa@advndigital.com'],
        reply_to: email,
        subject: 'New project enquiry — ADVN Digital',
        text: `Name or brand: ${name}\nEmail: ${email}\nServices: ${selected.join(', ') || 'General enquiry'}\n\nProject details:\n${idea}`
      }),
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) {
      const error = await response.json().catch(() => null);
      console.error('Resend rejected the enquiry', { status: response.status, code: error?.name });
      return res.status(502).json({ error: 'Email delivery is temporarily unavailable.' });
    }
    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error('Could not reach Resend', { type: error?.name });
    return res.status(502).json({ error: 'Email delivery is temporarily unavailable.' });
  }
};
