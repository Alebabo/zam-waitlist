# Zam

- `/` Landingpage mit Warteliste, `/warteliste` Live-Zähler
- `/app` Pilot-App: Gruppen, Terminsuche, Buchung, Kasse
- `/app/demo` klickbare Demo ohne Server, mit erfundenen Daten
- `/g/<code>` Einladungslink einer Gruppe, mit eigener Vorschau für WhatsApp

## Pilot-App

| Datei | Aufgabe |
| --- | --- |
| `app/domain.js` | Alle Spielregeln als reine Funktionen: Terminsuche, Preis, Absagen, Warteliste, Rechte. Läuft auf dem Server und in der Demo. |
| `api/app.js` | Anmeldung per E-Mail-Code, Sitzungen, Speichern unter Row-Lock |
| `api/share.js` | Einladungsseite `/g/<code>` mit Link-Vorschau und das öffentliche Gruppenbild |
| `api/_lib/db.js` | Postgres. Legt das Schema `zam` beim ersten Aufruf selbst an. |
| `api/_lib/letter.js` | Form aller Mails: normaler Text mit fett, kursiv, Emojis, ohne Layout |
| `api/_lib/mail.js` | Mails der App über Resend |
| `app/app.js`, `app/app.css`, `app/courts.js`, `app/balls.js` | Oberfläche (Preact, ohne Build-Schritt) |

### Umgebungsvariablen

| Name | Pflicht | Bedeutung |
| --- | --- | --- |
| `DATABASE_URL` oder `POSTGRES_URL` | ja | Postgres, z. B. Neon über Vercel Storage |
| `RESEND_API_KEY` | ja | Versand der Codes und Benachrichtigungen |
| `RESEND_FROM` | nein | Absender, Standard `Zam <noreply@zamspielen.de>` |
| `RESEND_REPLY_TO` | nein | Adresse für Antworten, Standard `alessandro@zamspielen.de` |
| `ZAM_ADMIN_EMAILS` | nein | Komma-Liste. Wenn gesetzt, dürfen nur diese Adressen Gruppen anlegen. |

Hallen zum Buchen stehen in `VENUES` in `app/domain.js`. Ein Foto kommt als `image: '/app/…jpg'` dazu, sobald die Nutzungsrechte geklärt sind.

### Lokal

```bash
DATABASE_URL=postgres://localhost/zam npm run dev
```

Ohne `RESEND_API_KEY` steht der Anmeldecode in der Konsole.

```bash
TEST_DATABASE_URL=postgres://localhost/zam_test npm test
```

Der API-Test löscht vorher das Schema `zam`, also nur mit einer Wegwerf-Datenbank starten.
