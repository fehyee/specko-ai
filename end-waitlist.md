# End the waitlist

The homepage does not leave the waitlist on a date. Signup opens when `SIC_ACCESS_CODE` is removed from the API. The header, the hero, and the bottom card each have their own switch and do not follow that env var.

Do the API first, then the web, then redeploy both. Existing accounts can already log in. Collected waitlist emails stay in the database. Leave the waitlist module and `/go/[code]` in place.

## 1. Open signup

On the deployed API and in `apps/api/.env`, remove `SIC_ACCESS_CODE` or leave it empty, then restart the API.

`AuthService.inviteRequired()` is true only while that value is set (`apps/api/src/modules/auth/auth.service.ts`). After it is empty:

- `GET /api/v1/auth/access` returns `inviteRequired: false`.
- Email and Google signup no longer require `/go/<code>`.
- `/signup` shows the create-account form instead of the private-beta waitlist.
- The login page footer changes from “Join the waitlist” to “Sign up”.

`apps/web/src/components/auth/AuthForm.tsx` reads that API status. It does not need a code edit for this step.

## 2. Bottom card

In `apps/web/src/components/marketing/FinalCtaSection.tsx`, set `WAITLIST_CTA` to `false`.

The card keeps its heading and chain-link mark. The email form is replaced by:

- **Launch Specko Free Trial**, linking to `/app`
- **Launch Pro**, opening the Pro and Pro Auto comparison

## 3. Header

In `apps/web/src/components/marketing/SiteHeader.tsx`, replace both logged-out “Join the waitlist” links (`/#waitlist`).

Desktop, next to the nav:

- **Log In** (`variant="ghost"`, `size="sm"`) linking to `/login`
- **Launch Specko AI _{'>'}** linking to `/app`

Mobile menu:

- **Log In** (`variant="secondary"`, full width) linking to `/login`, and close the menu on click
- **Launch Specko _{'>'}** (full width) linking to `/app`, and close the menu on click

Signed-in header actions stay as they are: email, Log out, and Launch Specko AI.

## 4. Hero

In `apps/web/src/components/marketing/InvestigateSection.tsx`:

- Remove the “Private beta” block and its `WaitlistForm` (`source="landing-hero"`).
- In `submit()`, remove the branch that scrolls to `#waitlist` when there is no user. Go should send the query to `/app/investigations` again, which is what it did before the waitlist.
- Remove the `WaitlistForm` import. Remove `useAuth` as well if `user` is no longer used. `userTouchedRef` is separate and stays.

## 5. Check after deploy

- Homepage header shows Log In and Launch, not Join the waitlist.
- The hero has no email field under Try examples.
- The bottom card shows Launch Specko Free Trial and Launch Pro. Launch Pro opens the tier modal and Close dismisses it.
- `/signup` shows the account form. Accept still has to be chosen before Create account or Google.
- `/login` offers Sign up, and an existing user can still log in.
- `GET /api/v1/auth/access` returns `inviteRequired: false`.
