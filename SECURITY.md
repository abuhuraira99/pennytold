# Security

Pennytold handles other people's sales. If you find a way to reach a client's figures without the passphrase, to see one client's figures while another is open, or to make the page send anything anywhere, please don't open an issue. Use "Report a vulnerability" in the Security tab of this repository.

Say what you did, what you saw, and which version. You get an answer within a week.

## What is promised

- The page sends nothing. The policy in every page forbids it (`connect-src 'none'`).
- Kept clients are encrypted with AES-256-GCM, each with its own random key. The keys are locked with your passphrase.
- Deleting a client deletes its key first and then its data.

[Privacy](docs/privacy.md) says what this doesn't protect against.

Only the newest version gets fixes.
