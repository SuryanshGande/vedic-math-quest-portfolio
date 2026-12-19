# Vedic Math Quest: student login and admin platform

A kids' mental-maths learning app with a **secure student login system and an admin dashboard**, built from scratch with plain Node.js (no frameworks, no npm dependencies).

**Live demo:** https://vedic-math-quest-1.onrender.com/  (demo login: demo383 / password: zkxgpme6)

> This public repo contains the full login and admin system plus **3 sample missions**. The complete 24-mission curriculum is kept in a private repo because it is the paid content.

## What it does
- **Student login.** Each student has their own username and password. The lessons are only sent to logged-in students.
- **Admin dashboard (`/admin`).**
  - Bulk-create accounts from a list of names, with generated passwords.
  - Copy ready-to-send WhatsApp messages or download a CSV.
  - Pause, resume, reset a password, delete, or set an access end date (subscription expiry).
  - See last login, login count and star progress per student.
- **Stops account sharing.** Only one device can be signed in per account. A new login signs the old one out, and the admin sees a "device switches" count that flags shared logins.
- **Progress syncs.** Stars are saved per student on the server, so they follow the child between devices.
- **Kid-friendly lessons.** Every step shows the maths, a plain-English caption and arrows to the next step.

## How it is built
| Area | Choice |
|---|---|
| Backend | Node.js (built-in `http`, `crypto`, `fs` only; zero dependencies) |
| Passwords | `scrypt` with a unique salt per student, compared in constant time |
| Sessions | Random 192-bit tokens in `HttpOnly`, `SameSite=Lax` cookies (`Secure` over HTTPS), 30-day expiry |
| Abuse protection | Login rate limiting (5 failed tries per 10 minutes, per IP and username, for students and admin) |
| Storage | Free Upstash Redis over its REST API in production, JSON file locally |
| Hosting | Render free web service |
| Frontend | Plain HTML, CSS and JavaScript, accessible (labels, focus outlines, live regions) |

## Run it locally
1. Install Node.js 18 or newer.
2. In this folder, set an admin password and start the server:
   - Mac/Linux: `ADMIN_PASSWORD="choose-a-long-password" node server.js`
   - Windows PowerShell: `$env:ADMIN_PASSWORD="choose-a-long-password"; node server.js`
3. Open `http://localhost:3000/admin`, add a student, then log in at `http://localhost:3000/`.

To use Upstash instead of a local file, also set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`.

## Files
- `server.js`: the whole backend (auth, sessions, admin API, storage)
- `login.html`, `admin.html`, `app.html`: the three pages
