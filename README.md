# Shot Blasting Trolley Cooling & Coating Management System

Responsive web app starter for SKS FASTENERS LTD. It uses Next.js (web application and server API), TypeScript, and Neon Postgres. The synced `sources/` folder is reference material and is not used for app code.

## Rules implemented

- Cooling status updates from the entry time. A trolley is eligible to move only when elapsed time is **greater than 1 hour and less than 5 hours**. Exactly 1 hour and exactly 5 hours are not eligible.
- The report shows the image's 12 columns: ID, trolley number, paint type, date, time, elapsed time, five hour checkpoints, and status/actions.
- A checkpoint shows `Curing` until its hour threshold; at and after its threshold it shows `X Hrs Over`. Both labels use yellow with red text, following the written formatting requirement.
- Trolley numbers are unique in the database. Delete and Move actions are shown to all signed-in users and protected by server-side passwords.
- The first configured account is an administrator. The administrator can create and remove regular user accounts.
- Date and time display in the browser's local time zone. Neon stores timestamps as `TIMESTAMPTZ`.

## Development environment / applications

- **Visual Studio Code**: edit the project files.
- **Node.js LTS** and **npm**: install packages and run the application.
- **Neon**: hosted PostgreSQL database. Create a Neon project and copy its pooled connection string.
- **Git** (optional): keep a history of code changes.
- A current browser such as Chrome or Edge to open the web app.

## Setup steps

1. Install Node.js LTS, then open this project folder in Visual Studio Code.
2. In Neon, create a project and database. Copy the pooled connection string from the Neon dashboard. The app creates its tables the first time it connects; no separate SQL import is needed.
3. Copy `.env.example` to `.env.local` in the project root.
4. Edit `.env.local` and set:
   - `DATABASE_URL` to the Neon connection string.
   - `SESSION_SECRET` to a random private string of at least 32 characters.
   - `ADMIN_USERNAME` and `ADMIN_PASSWORD` to the first admin login. This account is created on first sign-in.
   - `DELETE_ACTION_PASSWORD=Delete@123` and `MOVE_ACTION_PASSWORD=Move@123` to use the requested action passwords. For a real deployment, replace these with private values and brief authorized users securely.
5. Open a terminal in the project folder and run `npm install`.
6. Run `npm run dev` and open `http://localhost:3000` in your browser.
7. Sign in using the admin username/password from `.env.local`. Use **Manage users** to create other sign-in accounts.
8. To publish the app, deploy the Next.js project to a hosting service that supports Next.js and add the same environment variables in that service's private settings. Use the production Neon connection string and a newly generated session secret.

## Change markers in the code

Search the project for the red-circle marker `🔴 CHANGE HERE`. Those markers highlight the common setup points: Neon configuration, first admin credentials, and the server-side Move/Delete passwords. Values belong in `.env.local` or the deployment's private environment settings, not in browser code. The app contains no real SKS logo artwork; the header uses a simple SKS text mark that can be replaced with the approved company logo.

## Important files

- `app/page.tsx` — dashboard, entry form, report, and action dialogs.
- `app/globals.css` — dark theme, responsive layout, and status colors.
- `app/api/` — sign-in, trolley records, movement, delete, and user-management endpoints.
- `lib/db.ts` — Neon connection and database table setup.
- `lib/auth.ts` — signed, HTTP-only session cookie.
- `.env.example` — environment variable template (copy to `.env.local`).
