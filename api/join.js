import { createHmac } from 'node:crypto';
import { b, i, letter } from './_lib/letter.js';

const API = 'https://api.resend.com';
const SITE = 'https://zamspielen.de';
const sign = (value) => createHmac('sha256', process.env.RESEND_API_KEY).update(value).digest('hex');

function confirmationEmail(email) {
  const expires = String(Date.now() + 24 * 60 * 60 * 1000);
  const payload = `${email}:${expires}`;
  const sig = sign(payload);
  const link = `${SITE}/api/confirm?email=${encodeURIComponent(email)}&expires=${expires}&sig=${sig}`;
  return letter({
    lines: ['Schön, dass du bei Zam dabei sein willst! 🎉', `Bestätige kurz deine E-Mail, dann steht dein Platz auf der ${b('Warteliste')}.`],
    link: { text: 'E-Mail bestätigen', url: link },
    after: [i('Der Link gilt 24 Stunden. Du hast dich nicht angemeldet? Dann ignorier diese Mail einfach.')],
  });
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return res.status(400).json({ error: 'Bitte eine gültige E-Mail eingeben.' });
  }
  if (!process.env.RESEND_API_KEY) {
    console.error('Missing RESEND_API_KEY or RESEND_FROM');
    return res.status(500).json({ error: 'Die Bestätigungsmail ist gerade nicht verfügbar.' });
  }

  const headers = {
    Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
    'Content-Type': 'application/json',
  };

  try {
    const existingResponse = await fetch(`${API}/contacts/${encodeURIComponent(email)}`, { headers });
    if (existingResponse.ok) {
      const contact = await existingResponse.json();
      if (contact.unsubscribed === false) {
        return res.status(200).json({ ok: true, existing: true });
      }
    } else if (existingResponse.status === 404) {
      const created = await fetch(`${API}/contacts`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          email,
          // Pending contacts stay unsubscribed until the verification link is clicked.
          unsubscribed: true,
          ...(process.env.RESEND_SEGMENT_ID && { segments: [{ id: process.env.RESEND_SEGMENT_ID }] }),
        }),
      });

      if (!created.ok && created.status !== 409) {
        console.error('Resend contact error', created.status, await created.text());
        return res.status(500).json({ error: 'Anmeldung fehlgeschlagen. Bitte versuche es erneut.' });
      }
    } else {
      console.error('Resend lookup error', existingResponse.status, await existingResponse.text());
      return res.status(500).json({ error: 'Anmeldung fehlgeschlagen. Bitte versuche es erneut.' });
    }

    const mail = confirmationEmail(email);
    const sent = await fetch(`${API}/emails`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        from: process.env.RESEND_FROM || 'Zam <noreply@zamspielen.de>',
        reply_to: process.env.RESEND_REPLY_TO || 'alessandro@zamspielen.de',
        to: email,
        subject: 'Noch ein Klick: Bestätige deine E-Mail für Zam 👋',
        text: mail.text,
        html: mail.html,
      }),
    });

    if (!sent.ok) {
      console.error('Resend confirmation email error', sent.status, await sent.text());
      return res.status(502).json({ error: 'Die Bestätigungsmail konnte nicht versendet werden. Bitte versuche es später erneut.' });
    }

    return res.status(200).json({ ok: true, confirmationRequired: true });
  } catch (error) {
    console.error('Waitlist signup error', error);
    return res.status(500).json({ error: 'Anmeldung fehlgeschlagen. Bitte versuche es erneut.' });
  }
}
