# چی داریم؟

A Persian family meal planner built with Next.js and SQLite.

## Getting Started

For a fresh local checkout, use Node.js 24 and run these commands from the project root in PowerShell.

```powershell
npm ci
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
```

Check that `.env.local` points to the local development database (`DATABASE_PATH=./family-dev.sqlite`) and that your shell does not override it. Run the migrations to create the database and seed the four family profiles before starting Next.js.

```bash
npm run migrate
npm run dev
```

Restart the development server if it was already running when you created `.env.local`. [The users endpoint](http://localhost:3000/api/users) should return four profiles. A missing database path or uninitialized database can cause HTTP 500 here.

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

The app serves Vazirmatn directly from `public/fonts/vazirmatn/`. The font files and their SIL Open Font License are included in the repository.

## Install on a phone

Open the app over HTTPS on your private network. On Android, choose **Install app** or **Add to Home screen** from the browser menu. On iPhone, open Safari and choose **Share → Add to Home Screen**.

The installed app opens in its own window and needs a connection to the family server to load or save data.
