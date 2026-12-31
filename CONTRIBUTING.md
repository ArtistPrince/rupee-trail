# Contributing

Thank you for helping. Small changes are welcome, and so are questions.

## Before you start

For anything bigger than a small fix, [open an issue](../../issues) first and say what you want to change. That way nobody does the same work twice.

## Make a change

1. Fork the repository on GitHub, then get your copy:

   ```
   git clone https://github.com/YOUR-NAME/rupee-trail.git
   cd rupee-trail
   npm install
   ```

2. Make a branch: `git checkout -b add-my-bank`
3. Run the app with made-up payments: `npm run demo`, then open http://localhost:4310. Sign in as `demo@example.com` with `demo-password`.
4. Make your change. Add or update a test in `tests/` if it changes how something is read or counted.
5. Run the checks: `npm test`
6. Push your branch and open a pull request to `main`. Add a screenshot if the look changed, at phone width and computer width.

`npm run demo` builds the app once. Stop it and run it again to see a change.

## Never share real money data

- No real bank messages, statements, names, UPI IDs, or account and reference numbers, in code, tests, issues or screenshots.
- To report a message that is read wrongly, keep its wording and change every name and number.
- Never commit `.env`, a database address, a password, or an Android signing key.

## Good to know

- **Database:** changes go in `server/schema.js`, as a new step at the end of `STEPS`. Never edit an old step, because it has already run on real databases.
- **Amounts** are whole paise, so ₹30 is `3000`.
- **Totals** are worked out in one place, `COUNTED` in `server/summary.js`.
- **Words on screen** are short, plain English.
- **A new theme** needs a pair of files in `src/looks/`, an entry in `shared/themes.js` and in `LATER` in `src/heroes.jsx`, and a picture in `public/themes/`.

## What happens next

The owner reads each pull request and may ask for changes. Merging to `main` puts it on the live app, so only the owner merges.
