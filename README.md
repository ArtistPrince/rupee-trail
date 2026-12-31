<p align="center"><img src="docs/banner.webp" alt="My Expense Diary on a computer and a phone, showing what was spent in December" width="100%"></p>

<p align="center">
  <b>An expense tracker for India that fills itself in from your bank messages and statements.</b><br>
  Every payment is counted once, sorted, and shown month by month.
</p>

<p align="center">
  <a href="https://my-expense-diary.vercel.app"><b>Open the app</b></a> &nbsp;·&nbsp;
  <a href="#on-android">Android</a> &nbsp;·&nbsp;
  <a href="#on-iphone">iPhone</a> &nbsp;·&nbsp;
  <a href="#run-it-on-your-computer">Run it yourself</a> &nbsp;·&nbsp;
  <a href="#contributing">Contribute</a>
</p>

## See it in 35 seconds

<p align="center"><a href="docs/demo.mp4"><img src="docs/demo.webp" alt="Demo: a bank message becomes a payment, the month by category, a shared bill, cancelling money that came back, and the themes" width="760"></a></p>
<p align="center"><a href="docs/demo.mp4"><b>▶ Watch it with sound</b></a><br>The preview above is silent. All names and amounts are made up.</p>

## What it does

- **Reads bank messages.** A payment appears by itself, with a name and a category. It knows 24 Indian banks.
- **Reads statements.** PDF, Excel or CSV from banks, Google Pay, PhonePe and Paytm, including files with a password.
- **Counts each payment once**, even when it is in a message, a bank statement and a UPI app.
- **Shows where the month went**, by category, by bank and by day, next to the months before.
- **Keeps track of friends.** What they owe you, what you owe them, and shared bills like Spotify that tick themselves when a friend pays.
- **Cancels money that came back** against the expense it was for, in full or in part.
- **Logs where each payment came from:** a message, a statement or by hand.
- **Has 20 themes**, and works on a phone and a computer.

<table>
  <tr>
    <td align="center"><img src="docs/home.webp" width="250" alt="Home, with the month's spending"><br><b>The month</b></td>
    <td align="center"><img src="docs/payments.webp" width="250" alt="List of payments by day"><br><b>Payments</b></td>
    <td align="center"><img src="docs/calendar.webp" width="250" alt="Calendar with each day's total"><br><b>Calendar</b></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/split.webp" width="250" alt="A shared Spotify bill, showing who has paid"><br><b>Shared bills</b></td>
    <td align="center"><img src="docs/cancel.webp" width="250" alt="Choosing how much of a payment to cancel"><br><b>Cancel out</b></td>
    <td align="center"><img src="docs/logs.webp" width="250" alt="Log of where each payment came from"><br><b>Logs</b></td>
  </tr>
</table>

<details>
<summary><b>See some of the themes</b></summary>
<br>
<table>
  <tr>
    <td align="center"><img src="docs/theme-marigold.webp" width="250" alt="Marigold theme"></td>
    <td align="center"><img src="docs/theme-terminal.webp" width="250" alt="Terminal theme"></td>
    <td align="center"><img src="docs/theme-truck.webp" width="250" alt="Truck art theme"></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/theme-kites.webp" width="250" alt="Kites theme"></td>
    <td align="center"><img src="docs/theme-dial.webp" width="250" alt="Month dial theme"></td>
    <td align="center"><img src="docs/theme-metro.webp" width="250" alt="Metro theme"></td>
  </tr>
</table>
</details>

## Set it up on your phone

| | Android | iPhone |
|---|---|---|
| How you install it | Download the APK | Add it to the Home Screen from Safari |
| How bank messages arrive | Tap **Turn on** once | Set up four short automations |
| Needs | Android 10 or newer | The Shortcuts app |

First [open the app](https://my-expense-diary.vercel.app), choose **Sign up**, and make an account.

### On Android

1. On your phone, download **My-Expense-Diary.apk** from the [latest release](../../releases/latest).
2. Open the file. If Android asks, allow your browser to install apps, then tap **Install**.
3. Open the app and sign in.
4. Tap **Turn on** next to "Save bank messages by themselves", then **Continue**, and allow SMS.

If Android says the SMS setting is restricted, open the phone's **Settings → Apps → My Expense Diary**, tap the three dots, choose **Allow restricted settings**, and try step 4 again.

The app never reads messages already on the phone. Messages from people and one-time codes stay on the phone.

### On iPhone

An APK can't be installed on an iPhone. Use the website as an app instead:

1. Open the app in **Safari**, tap **Share**, then **Add to Home Screen**.
2. Open it from the Home Screen, sign in, and go to **Settings → iPhone messages**.
3. Tap **Make a key** and copy it. It is shown only once. Keep it private.
4. In the **Shortcuts** app, make a **Message** automation that sends bank messages to your account. The page in step 2 gives every tap in order, with the text to copy.
5. Repeat it for each of the four words on that page: `debited`, `credited`, `Rs.` and `INR`.

iPhones sometimes skip an automation. **Logs** shows when the last message arrived, and you can paste a missed one under **Add payments**.

## Run it on your computer

Needs [Node 22](https://nodejs.org) or newer. No database or account is needed for the demo.

```
git clone https://github.com/ArtistPrince/rupee-trail.git
cd rupee-trail
npm install
npm run demo
```

Open http://localhost:4310 and sign in as `demo@example.com` with `demo-password`. The sample payments are made up and vanish when you stop it.

## Put your own copy online

The app is one website, one function and one Postgres database. It is made for Vercel and Neon, and both have a free plan.

1. Make a Postgres database at [Neon](https://neon.com) and copy its connection string.
2. Fork this repository and import it at [vercel.com/new](https://vercel.com/new).
3. Add these environment variables in Vercel, then deploy:

| Name | Value |
|---|---|
| `DATABASE_URL` | the Neon connection string |
| `MAIL_USER` | optional, for forgotten passwords: the Gmail address that sends the codes |
| `MAIL_PASS` | optional: a Google app password for it, not your Gmail password |

The tables are made the first time the app opens. After that, every push to `main` goes live.

<details>
<summary><b>Build the Android app for your own copy</b></summary>
<br>

The APK in Releases talks only to my-expense-diary.vercel.app. For your own address:

1. Change `HOST` in `android/src/app/expensediary/Diary.java`.
2. Set `ANDROID_HOME` (with build-tools 36.0.0 and platform android-34) and `JAVA_HOME`.
3. Run `node scripts/android.js`.

The APK and a signing key are made next to the project folder, not inside it. Keep the key safe and never commit it: a phone accepts an update only if it is signed with the same key.
</details>

<details>
<summary><b>Coming from the version with one password</b></summary>
<br>

Keep `APP_PASSWORD` in Vercel, choose **Sign in**, and enter your email with that same password. Everything you had becomes your account, and the iPhone key keeps working. After that, `APP_PASSWORD` can be removed.
</details>

## Your privacy

- Each account has its own set of tables. Nobody else who signs in can see them.
- **Whoever runs a copy can open its database.** Use a copy run by someone you trust, or run your own.
- Statement files and their passwords are opened on your device and never sent.
- Message texts are not kept. The one exception is a message that looks like a payment but couldn't be read: it waits for you for up to 60 days.
- Account numbers are cut to the last 4 digits. The bank's description line from a statement is kept until you mark that month done.
- Passwords are stored only as salted scrypt hashes. Email addresses are not checked at sign-up.

## How amounts count

- Money in is an earning unless it is a refund, a cleared due, a share of a shared bill, or was cancelled against an expense.
- Money lent to a friend waits in Dues and is not spending.
- A move between two of your own accounts is not counted while both are shown.
- Saved = earned − spent − invested.

## Contributing

**This project is open for contributions.** You don't need to know the whole app. Good first changes:

| To do this | Start here |
|---|---|
| Add a shop and its category | `shared/labels.js` |
| Add a bank | `shared/banks.js` |
| Teach it a new message format | `shared/sms.js` |
| Read a new statement layout | `shared/statement.js` |
| Make a theme | `shared/themes.js` and `src/looks/` |

Read [CONTRIBUTING.md](CONTRIBUTING.md) for the steps. Found a problem or have an idea? [Open an issue](../../issues). Please never post a real bank message or statement.

<details>
<summary><b>How the code is laid out</b></summary>
<br>

| Folder | What it holds |
|---|---|
| `src/` | the screens (React and Vite) |
| `server/` | sign-in, database, totals, dues and reminders (Express and Postgres) |
| `shared/` | reading messages and statements, labels, and matching repeats |
| `android/` | the Android app, in plain Java |
| `api/` | the one function Vercel runs |
| `tests/` | the checks, with made-up messages and statements |
| `docs/` | the pictures and video on this page |
</details>
