# My Expense Diary

A private expense tracker for one person. It reads bank messages from an iPhone and PDF or Excel statements, counts each payment once, and shows each month by category and by bank.

The setup guide (PDF) has every step in order. This page is the short version.

## Put it online

1. Make a free Postgres database at Neon and copy its connection string.
2. Upload this folder, or its zip, at vercel.com/drop.
3. In the Vercel project, add two environment variables, then redeploy:

| Name | Value |
|---|---|
| `DATABASE_URL` | the Neon connection string |
| `APP_PASSWORD` | the password you will sign in with, at least 12 characters |

The tables are made by themselves the first time the app opens.

## Try it on a computer first

Needs Node 22 or newer. The sample payments are made up and disappear when you stop it.

```
npm install
npm run demo
```

Open http://localhost:4310 and sign in with `demo-password`.

To use your own database from your computer, put the two values above in a file called `.env`, then run `npm run build` and `npm start`. Never share that file.

## Where things are

| Folder | What it holds |
|---|---|
| `src/` | the screens |
| `server/` | the database, sign in, totals, dues and reminders |
| `shared/` | reading messages and statements, automatic labels, matching repeats |
| `api/` | the one function Vercel runs |
| `tests/` | the checks, with made-up statements |

Good places to start a change:

- Shop names and their categories: `shared/labels.js`
- The list of categories: `shared/categories.js` (used only when the database is first made; after that, change them in Settings)
- Banks and their message names: `shared/banks.js`
- How a message is read: `shared/sms.js`
- How two records are judged to be one payment: `shared/match.js`
- Colours: the top of `src/styles.css`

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
