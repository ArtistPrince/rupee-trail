# My Expense Diary

A private expense tracker. Each person makes an account and sees only their own payments. It reads bank messages from an iPhone and PDF or Excel statements, counts each payment once, and shows each month by category and by bank.

The setup guide (PDF) has every step in order. This page is the short version.

## Put it online

1. Make a free Postgres database at Neon and copy its connection string.
2. Upload this folder, or its zip, at vercel.com/drop.
3. In the Vercel project, add these environment variables, then redeploy:

| Name | Value |
|---|---|
| `DATABASE_URL` | the Neon connection string |
| `MAIL_USER` | optional, for forgotten passwords: the Gmail address the codes are sent from |
| `MAIL_PASS` | an app password for it, made at myaccount.google.com/apppasswords. Not your Gmail password |

The tables are made by themselves the first time the app opens. Then choose Sign up and enter an email and a password.

## Accounts

- Anyone who has the address can make an account. Each account has its own set of tables, a separate Postgres schema, and a phone key that fills only that account.
- Emails are not checked when someone signs up.
- "Forgot password?" emails a 6-digit code. It appears once `MAIL_USER` and `MAIL_PASS` are set.
- Only a salted scrypt hash of each password is stored. Whoever runs the app can open its database.

**Coming from a version with one password?** Keep `APP_PASSWORD` in Vercel until you have done this: choose Sign in and enter your email and that same password. Everything you had becomes your account, and the iPhone key keeps working. Everyone else uses Sign up. After that, `APP_PASSWORD` can be removed.

## Replace a version that is already online

If GitHub is connected to the Vercel project, every push to `main` goes live by itself. Otherwise:

Download the spreadsheet from Settings first, as a safety copy. Then unzip the new version and drop the folder onto the same project in the Vercel dashboard. Payments, labels, accounts and phone keys stay, because they are in the database. Dropping it at vercel.com/drop would make a second project instead.

## Themes

The app has 20 themes, under Settings, then Theme. The choice is saved in the database, so every device follows it and an update keeps it. Nothing else changes with the theme.

## Try it on a computer first

Needs Node 22 or newer. The sample payments are made up and disappear when you stop it.

```
npm install
npm run demo
```

Open http://localhost:4310 and sign in as `demo@example.com` with `demo-password`.

To use your own database from your computer, put the values above in a file called `.env`, then run `npm run build` and `npm start`. Never share that file.

## Where things are

| Folder | What it holds |
|---|---|
| `src/` | the screens |
| `server/` | the database, sign in, totals, dues and reminders |
| `shared/` | reading messages and statements, automatic labels, matching repeats |
| `android/` | the Android app, built with `node scripts/android.js` |
| `api/` | the one function Vercel runs |
| `tests/` | the checks, with made-up statements |

Good places to start a change:

- Shop names and their categories: `shared/labels.js`
- The list of categories: `shared/categories.js` (used only when the database is first made; after that, change them in Settings)
- Banks and their message names: `shared/banks.js`
- How a message is read: `shared/sms.js`
- How two records are judged to be one payment: `shared/match.js`
- Themes: names, groups and order in `shared/themes.js`, and the small pictures in `public/themes/`. Classic's colours are at the top of `src/styles.css`. The other nine of the first ten have their colours and shapes in `src/themes.css` and the top of their dashboard in `src/heroes.jsx`.
- The newer ten each have two files of their own in `src/looks/`, which a phone downloads only when that theme is chosen. To add one, copy a pair, add it to `shared/themes.js` and to the list called `LATER` in `src/heroes.jsx`, and put a picture in `public/themes/`.

## Check it still works

```
npm test
```

## How amounts count

- Money in is an earning unless it is a refund, a cleared due, a shared bill payment, or has been cancelled against an expense.
- Money in placed under a spending category lowers that category.
- Money lent to a friend waits in Dues and is not spending.
- A move between two of your accounts is not counted while both are shown.
- Saved = earned − spent − invested.

## What is stored

Payments, labels, dues and references. Not stored: message texts, statement files, statement passwords, and account numbers beyond the last 4 digits. Two exceptions: the bank's own description line from a statement is kept until you mark that month done, and a message that looks like a payment but could not be read waits for you for up to 60 days.
