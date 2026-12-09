# TaskFlow — Smart Task Management & Productivity Platform

**Tagline:** *Plan Smarter. Work Better. Achieve More.*

---

## 1. Project Overview

TaskFlow is a full-stack productivity and task management web application built for students, professionals, and individuals to organise daily deliverables, track deadlines on an interactive monthly calendar, manage custom colour-coded categories, and analyse productivity trends through live charts backed by a MySQL database.

Every account creation and password update is secured with a **4-digit Email OTP** delivered via **Nodemailer + Gmail SMTP**, with salted SHA-256 OTP hashing, 5-minute expiry, attempt limiting, and a 30-second resend cooldown.

---
---

## 2. System Architecture

```mermaid
flowchart TD
    U["User / Browser"]

    subgraph Frontend["Frontend Layer"]
        UI["HTML5 + CSS3"]
        JS["Vanilla JavaScript"]
        CH["Chart.js + Lucide Icons"]
    end

    subgraph Backend["Backend Layer - Node.js + Express"]
        API["REST API"]
        MW["Security Middleware<br/>JWT / CSRF / Rate Limiting"]
        CTRL["Controllers"]
        MODEL["Data Models"]
    end

    DB[("MySQL Database<br/>7 Relational Tables")]
    EMAIL["Nodemailer + Gmail SMTP<br/>Email OTP"]

    U --> UI
    UI --> JS
    JS --> CH
    JS <-->|"HTTP Requests / JSON"| API
    API --> MW
    MW --> CTRL
    CTRL --> MODEL
    MODEL <-->|"Parameterized SQL Queries"| DB
    CTRL -->|"OTP / Email Requests"| EMAIL
Architecture Flow:
1. Users interact with the frontend through their browser.
2. JavaScript communicates with the Express REST API.
3. Security middleware validates requests and authentication.
4. Controllers process application logic.
5. Data models interact with MySQL using parameterized queries.
6. Nodemailer sends verification and password-related emails through Gmail SMTP.

## 3. Key Features

- **Landing Page & Public Auth:** Modern SaaS landing page, Login, Registration with mandatory 4-digit Email OTP verification, and Password Recovery.
- **4-Digit Email OTP Authentication (Gmail SMTP):**
  - Account registration requires verifying a 4-digit OTP sent to the user's email before the account is created.
  - Password updates in Settings require verifying a 4-digit OTP sent to the user's registered email before saving the new bcrypt-hashed password.
  - 5-minute expiry, maximum 5 incorrect attempts, 30-second resend cooldown, salted SHA-256 OTP storage, single-use invalidation, branded HTML email templates, and zero OTP exposure in API responses.
- **Productivity Dashboard:** Real MySQL counts for Total, Completed, Pending, and Overdue tasks, completion percentage bar, weekly productivity bar chart, priority distribution doughnut chart, category breakdown, upcoming deadlines, and recent activity feed.
- **Task Management:** Create, view details, edit, delete, quick-complete, inline priority & status updates, start/due dates, category assignment, List and Grid views, multi-criteria search, status tabs, priority/category filtering, and sorting.
- **Interactive Monthly Calendar:** Previous/Next month & Today navigation, jump-to-date, current-day highlighting, priority-coded task indicators on due dates, task inspection modal, and quick add-task on selected date.
- **Category Management:** Default categories (`Personal`, `Academic`, `Work`, `Other`) created on registration, plus full create/edit/delete with hex colour swatches and per-category completion progress.
- **Productivity Analytics:** Five live Chart.js visualisations (Weekly Productivity, Monthly Completion, Completed vs Pending, Priority Distribution, Category Distribution) plus date-range presets (`7d`, `30d`, `90d`, `All`) and custom date filtering.
- **In-App Notifications:** Automatic approaching-deadline and overdue alerts plus task activity events, unread badge counter, mark-read, mark-all-read, and clear-all.
- **Profile & Settings:** Update name/email, OTP-verified password change, persistent Light/Dark theme switcher, notification preference toggles, and permanent account deletion.

---

## 4. Technology Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | HTML5, CSS3, Vanilla JavaScript (ES6+ Modules) |
| **Charts & Icons** | Chart.js (`chart.js`), Lucide Icons (`lucide`) |
| **Backend** | Node.js (v18+), Express.js, JavaScript ES Modules (`"type": "module"`) |
| **Database** | MySQL 8+ with `mysql2` (`mysql2/promise` connection pool & parameterized queries) |
| **Authentication** | `bcryptjs`, JSON Web Tokens (`jsonwebtoken`), Secure `HttpOnly` Cookies |
| **Email Delivery** | `nodemailer` via Gmail SMTP |
| **Security Middleware** | `helmet`, `cookie-parser`, `express-rate-limit`, CSRF header & origin checks |

---

## 5. Prerequisites

- **Node.js** v18.0 or higher (v20 LTS or v22 LTS recommended) with `npm`
- **MySQL Server** 8.0+ (MySQL Community Server / MySQL Workbench / XAMPP / WAMP)
- **Gmail Account** with **2-Step Verification** enabled and a **16-character Gmail App Password** for sending OTP emails

---

## 6. Windows Installation & MySQL Database Setup

### Step 1: Install Node.js & MySQL on Windows
1. Download and install **Node.js LTS** from [https://nodejs.org](https://nodejs.org). Verify in PowerShell or Command Prompt:
   ```powershell
   node -v
   npm -v
   ```
2. Download and install **MySQL Community Server** (and optionally **MySQL Workbench**) from [https://dev.mysql.com/downloads/installer/](https://dev.mysql.com/downloads/installer/).
3. During setup, set a MySQL `root` password and ensure the **MySQL Windows Service** (e.g., `MySQL80`) is running.

### Step 2: Import the TaskFlow MySQL Schema
Open PowerShell or Command Prompt inside the project root folder and import `database/schema.sql`:

**Option A — Using MySQL CLI (Command Prompt):**
```powershell
mysql -u root -p < database\schema.sql
```
*(If `mysql` is not in your Windows `PATH`, run it using the full path, for example: `"C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -p` and then execute `SOURCE database/schema.sql;`.)*

**Option B — Using MySQL Workbench:**
1. Connect to your local MySQL server.
2. Choose **File → Open SQL Script...** and select `database\schema.sql`.
3. Click the lightning bolt icon (**Execute**) to create the `taskflow_db` database and all 7 relational tables (`users`, `categories`, `tasks`, `activity_logs`, `notifications`, `email_otps`, `password_resets`) with foreign keys and indexes.

---

## 7. Gmail SMTP & App Password Configuration

TaskFlow sends 4-digit verification OTPs and password reset emails using **Nodemailer** over **Gmail SMTP**. Google blocks normal account passwords for SMTP, so you must create a **Gmail App Password**:

1. Sign in to your Google Account and visit [https://myaccount.google.com/security](https://myaccount.google.com/security).
2. Enable **2-Step Verification** if it is not already turned on.
3. Open **App Passwords** at [https://myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords).
4. Enter an app name such as `TaskFlow` and click **Create**.
5. Copy the generated **16-character App Password** (remove spaces if needed) and place it in `SMTP_PASS` inside your `.env` file.

---

## 8. Environment Variables

Copy `.env.example` to `.env` in the project root:

```powershell
copy .env.example .env
```

Edit `.env` with your local MySQL and Gmail SMTP values (never commit `.env` to Git):

```env
PORT=3000
NODE_ENV=development
APP_URL=http://localhost:3000

# Strong random secret (at least 32 characters) for signing JWT session cookies
JWT_SECRET=replace_with_a_long_random_secret_string

# MySQL Database Configuration
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_mysql_password
DB_NAME=taskflow_db

# Gmail SMTP Configuration (Nodemailer)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your_gmail_address@gmail.com
SMTP_PASS=your_16_char_gmail_app_password
SMTP_FROM="TaskFlow <your_gmail_address@gmail.com>"
```

---

## 9. Running the Application

1. Install dependencies:
   ```powershell
   npm install
   ```
2. Start the server:
   ```powershell
   npm run dev
   ```
   *(Or `npm start` for production.)*
3. Open your browser to:
   ```
   http://localhost:3000
   ```
4. Useful scripts:
   - `npm run lint` — Syntax-checks all backend, frontend, and script JavaScript files (`node --check`).
   - `npm run test` — Runs automated HTTP, asset, security header, and health verification checks against the running server.

---

## 10. REST API Documentation

All mutating requests (`POST`, `PUT`, `PATCH`, `DELETE`) must include the header `X-Requested-With: TaskFlow`. Authenticated endpoints require the `HttpOnly` `taskflow_token` cookie.

### Health
- `GET /api/health` — Returns service status, MySQL connection state, and SMTP configuration readiness.

### Authentication (`/api/auth`)
- `POST /api/auth/send-otp` — Sends a 4-digit registration OTP via Gmail SMTP (`{ email }`). Enforces 30s cooldown & 5-minute TTL.
- `POST /api/auth/verify-otp` — Verifies the 4-digit registration OTP (`{ email, otp }`). Max 5 attempts.
- `POST /api/auth/register` — Creates account only after verified OTP, seeds default categories, sets `HttpOnly` JWT cookie (`{ full_name, email, otp, password, confirm_password }`).
- `POST /api/auth/login` — Authenticates email & password (`{ email, password, remember_me }`).
- `POST /api/auth/logout` — Clears session cookie.
- `GET /api/auth/me` — Returns current authenticated user profile.
- `POST /api/auth/forgot-password` — Generates a 30-minute hashed reset token and sends a reset link via Gmail SMTP (`{ email }`).
- `POST /api/auth/reset-password` — Consumes reset token and updates password (`{ token, new_password }`).

### Tasks (`/api/tasks`, Protected)
- `GET /api/tasks` — List user tasks (`?search=&status=&priority=&category_id=&overdue=&month=YYYY-MM&sort=newest|oldest|due_date|priority|alphabetical`).
- `POST /api/tasks` — Create task (`{ title, description, category_id, priority, status, start_date, due_date }`).
- `GET /api/tasks/:id` — Get single task owned by the current user.
- `PUT /api/tasks/:id` — Update full task fields.
- `PATCH /api/tasks/:id/status` — Update task status (`{ status: "todo" | "in_progress" | "completed" }`).
- `PATCH /api/tasks/:id/priority` — Update task priority (`{ priority: "low" | "medium" | "high" | "urgent" }`).
- `DELETE /api/tasks/:id` — Permanently delete task.

### Categories (`/api/categories`, Protected)
- `GET /api/categories` — List user categories with live task and completion counts.
- `POST /api/categories` — Create category (`{ category_name, color }`).
- `PUT /api/categories/:id` — Update category name or colour.
- `DELETE /api/categories/:id` — Delete category (tasks remain with `category_id = NULL`).

### Dashboard & Analytics (Protected)
- `GET /api/dashboard/stats` — Live KPIs, completion percentage, 7-day breakdown, week-over-week comparison, priority & category distributions.
- `GET /api/dashboard/upcoming-tasks` — Incomplete tasks due within 30 days.
- `GET /api/dashboard/recent-activity` — Recent task activity log entries.
- `GET /api/analytics/weekly` — 7-day completed vs created series (`?range=7d|30d|90d|all` or `?start_date=&end_date=`).
- `GET /api/analytics/monthly` — 6-month completed vs created series.
- `GET /api/analytics/distribution` — Summary metrics, Completed vs Pending, Priority distribution, Category distribution.

### Notifications (`/api/notifications`, Protected)
- `GET /api/notifications` — Syncs deadline/overdue alerts and returns notifications with `unreadCount`.
- `PATCH /api/notifications/:id/read` — Mark a single notification as read.
- `PATCH /api/notifications/read-all` — Mark all notifications as read.
- `DELETE /api/notifications` — Clear all notifications.

### Profile & Settings (`/api/profile`, Protected)
- `GET /api/profile` — Fetch current user profile & preferences.
- `PUT /api/profile` — Update `full_name`, `email`, `theme_preference`, `notify_deadline`, `notify_overdue`, `notify_task_events`.
- `POST /api/profile/password/send-otp` — Send 4-digit OTP to registered email for password change.
- `POST /api/profile/password/verify-otp` — Verify 4-digit OTP for password change.
- `PUT /api/profile/password` — Update password after OTP verification (`{ current_password, new_password, confirm_password, otp }`).
- `DELETE /api/profile` — Permanently delete user account and cascade-delete all associated data (`{ confirmation: "DELETE" }`).

---

## 11. Security Highlights

- **Password Security:** Passwords hashed with `bcryptjs` (12 salt rounds) with strict complexity validation.
- **OTP Security:** Cryptographically random 4-digit codes (`crypto.randomInt`), stored only as salted SHA-256 hashes, verified via `crypto.timingSafeEqual`, 5-minute TTL, 30-second resend cooldown, max 5 failed attempts, single-use transactional consumption, and zero OTP exposure in any API response or UI preview.
- **Session & Transport Security:** Signed JWTs stored exclusively in `HttpOnly` cookies (`SameSite=Lax` on local HTTP, `Secure; SameSite=None; Partitioned` on HTTPS), Helmet security headers, CSRF custom-header + same-origin validation, and Express rate limiting on auth, OTP, and API routes.
- **Database Integrity:** 100% parameterized `mysql2` queries (`?` placeholders) preventing SQL injection, foreign-key constraints with cascading deletes, and strict `user_id = ?` ownership enforcement on every read and write.
- **XSS Protection:** All dynamic user content rendered in the Vanilla JS frontend is escaped via `escapeHtml()` or assigned via `textContent`.

## 12. Application Screenshots

Explore the TaskFlow application through the following screenshots.

### 1. Homepage
![TaskFlow Homepage](screenshots/homepage.png)

### 2. Login Page
![TaskFlow Login](screenshots/loginpage.png)

### 3. Dashboard
![TaskFlow Dashboard](screenshots/dashboard.png)

### 4. Task Management
![Task Management](screenshots/task.png)

### 5. Calendar
![TaskFlow Calendar](screenshots/calendar.png)

### 6. Analytics
![TaskFlow Analytics](screenshots/analytics.png)

### 7. Categories
![TaskFlow Categories](screenshots/categories.png)