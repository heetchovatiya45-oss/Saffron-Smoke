# Restaurant Website + Backend (Reservations, Contact, Admin, Menu)

## Run (Windows)

1. Open terminal in this folder
2. Install dependencies:

```bash
npm install
```

3. Start server:

```bash
npm run dev
```

## URLs

- Website: `http://localhost:3000/`
- Admin panel: `http://localhost:3000/admin/`

## Admin Login

On first run, the server auto-creates an admin account (printed in terminal).

For production, set these environment variables:

- `JWT_SECRET`
- `ADMIN_EMAIL`
- `ADMIN_PASSWORD`

You can copy `.env.example` to `.env` and set values (depending on your setup).

