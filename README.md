# OMNIFORGE — Dynamic Multi-Service Startup Platform

A full-stack, database-driven creative and engineering startup platform built with **Next.js (App Router)**, **Tailwind CSS**, **Firebase Auth & Firestore**, **Cloudinary** (photos & videos), and **Gmail SMTP (Nodemailer)**.

Nothing on the public showcase is hardcoded—services, portfolio projects, media galleries, client logos, client reviews, and Admin/Member email access lists are managed directly through the Admin Dashboard.

---

## Architecture & Key Features

- **Obsidian Dark Theme**: High-contrast `#0B0C10` obsidian backdrop, crisp light-gray typography, and electric-violet (`#7C3AED`) interactive highlights.
- **Dynamic Role-Based Access Control (RBAC)**:
  - **Admin (`/admin`)**: Full CRUD for Services, Portfolio Projects (photos + videos), RBAC Email Lists (add/manage Admin & Member emails), Client Leads Inbox, Feedback Moderation & Project Linking, and Site Content / Client Logos.
  - **Member (`/member`)**: View assigned projects and client briefs, update milestone statuses, and upload work-in-progress Cloudinary previews.
  - **Client (`/client`)**: Track submitted "Hire Us" inquiries, submit new project briefs, and post project reviews (with optional Admin moderation before going live).
- **Automatic Role Routing**: Upon Firebase sign-in (Email/Password or Google), `/api/auth/session` checks `role_assignments/{email}` in Firestore and redirects Admins to `/admin`, Members to `/member`, and Clients to `/client`.
- **Dynamic Services Bento-Grid + Tabbed Explorer**: Services created in Firestore populate the asymmetric Bento Grid, the interactive Tabbed Explorer, and the "Hire Us" service selector.
- **Cloudinary Media Pipeline**: Supports both signed direct browser uploads (`/api/cloudinary/sign`) and server-proxied uploads (`/api/upload`) for photos and videos.
- **Gmail SMTP Notifications**: Submitting the "Hire Us" form persists the lead in Firestore (`leads`) and sends an HTML email via `nodemailer` to all active Admin emails.

---

## Local Setup & Next Steps for Deployment

### 1. Configure Environment Variables
Copy `.env.local.example` to `.env.local` and fill in your credentials:

```powershell
Copy-Item .env.local.example .env.local
```

1. **Firebase Project**:
   - Enable **Authentication** (`Email/Password` and `Google` providers) in Firebase Console.
   - Create a **Cloud Firestore** database.
   - Copy your Web App config values into `NEXT_PUBLIC_FIREBASE_*`.
   - Generate a **Service Account Private Key** (`Project Settings -> Service Accounts -> Generate New Private Key`) and set `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY` (or `FIREBASE_SERVICE_ACCOUNT_KEY`).
   - Optionally set `INITIAL_ADMIN_EMAILS=your-email@gmail.com` for automatic first-admin bootstrap.
   - Deploy the included Firestore security rules (`firestore.rules`) via Firebase Console or `firebase deploy --only firestore:rules`.

2. **Cloudinary**:
   - Copy your Cloud Name, API Key, and API Secret from the Cloudinary Console into `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET`.

3. **Gmail SMTP**:
   - Enable 2-Step Verification on your Google Account and generate an **App Password** (`https://myaccount.google.com/apppasswords`).
   - Set `GMAIL_USER` and `GMAIL_APP_PASSWORD`.

### 2. Run Locally & Claim First Admin
```powershell
npm run dev
```
1. Open `http://localhost:3000/setup` to verify environment status.
2. Sign in at `/login` with your Admin email (or claim the very first Admin role on `/setup` and optionally seed editable starter services into Firestore).
3. From `/admin`, add additional Admin emails, Member emails, services, projects, and client logos.

### 3. Production Deployment (Vercel)
1. Push the repository to GitHub/GitLab.
2. Import the project in **Vercel** (`Next.js` preset).
3. Add all variables from `.env.local` into **Vercel Project Settings -> Environment Variables** (set `NEXT_PUBLIC_APP_URL` to your production domain).
4. Add your production domain to **Firebase Console -> Authentication -> Settings -> Authorized domains** so Google Sign-In works in production.
5. Deploy!
