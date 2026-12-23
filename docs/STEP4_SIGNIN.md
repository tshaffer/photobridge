# Pilot step 4: sign-in

**Ted's decisions (2026-12-20): A1 and A2 as recommended (sign-in stays on this Mac; a passphrase). A3 declined: tokens stay at 4 hours.** Change 5 below is therefore dropped. **Built and tested the same day: see STATUS.md, "Pilot step 4".**

## How sign-in works today
PhotoBridge runs its own small sign-in service on this Mac (Stage B, E1b). It's the standard OAuth flow ChatGPT uses:
1. ChatGPT registers itself through the tunnel.
2. It opens a sign-in page in your browser. That page is at `127.0.0.1`, so it opens only on this Mac.
3. You click **Approve**, and ChatGPT receives a token that lasts 4 hours.

Every tool call checks the token's signature, issuer, audience, expiry, scope and user. The signing key exists only in memory, so stopping the service cancels every token.

**What's weak:**
- **Anyone can register a new ChatGPT connector.** Anyone who knows the address can register a connector, from any ChatGPT account.
- **Approve asks for nothing.** One click on this Mac is enough. If someone else started a sign-in from their own ChatGPT and got you to open the link, your click would give their ChatGPT access to PhotoBridge. Nothing would show it isn't your request.
- **Nothing limits attempts, and the only way to cancel access is to stop the service.**

## Proposed improvements (all on this Mac, no outside account or cost)
| # | Change | What it stops |
|---|---|---|
| 1 | **Registration closed by default.** You open it for 10 minutes with a command (`pnpm signin open`) only when connecting ChatGPT for the first time. ChatGPT keeps its registration after that. | Other ChatGPT accounts can't register a connector at all. This is the main fix. |
| 2 | **A passphrase on Approve.** You choose it once, by typing it in Terminal (`pnpm signin passphrase`); it is never shown or stored as text, only as a salted hash in a file only you can read. Claude Code never sees it. | Approving needs something only you know, not just a click on this Mac. |
| 3 | **Lockout:** after 5 wrong passphrases, Approve is refused until the service is restarted. | Guessing. |
| 4 | **The Approve page shows which registered connector is asking, and when it registered.** | Helps you notice a request you didn't start. |
| 5 | **Shorter tokens:** 2 hours instead of 4. | Limits how long a stolen token works. A session takes about 15 minutes; you'd sign in again after 2 hours. |
| 6 | **`pnpm signin forget`**: removes every registered connector. Stopping the service still cancels every token. | A way to start clean. |

## Tests (on this Mac, with no tunnel)
The tests show both that your sign-in works and that unauthorized access is refused:
- **Your sign-in works:** registration while open, then Approve with the passphrase, then a token, then a tool call.
- **Refused:**
  - registering while closed, or with a redirect address that isn't ChatGPT's;
  - an unknown connector;
  - Approve with no passphrase or the wrong one;
  - lockout after 5 wrong tries;
  - reusing a code, or a wrong PKCE verifier;
  - a tool call with no token, a forged token, an expired token, or a token for another address;
  - a token from before a restart.

**Not covered by the tests:** the test suite uses a test passphrase. Signing in through ChatGPT for real, with your own passphrase, is your step before Phase 1.

## Decisions for Ted
| # | Question | Recommendation |
|---|---|---|
| A1 | Keep sign-in on this Mac rather than using a hosted provider (an outside account) for the pilot? | Yes. Stage B showed ChatGPT accepts it, and the pilot uses one Mac and one person. |
| A2 | Passphrase, or Touch ID (a passkey)? | Passphrase. Touch ID is nicer to use, but it needs a new library, and it protects no better here: in both cases you would approve on the same page. |
| A3 | Tokens of 2 hours? | Yes. |
