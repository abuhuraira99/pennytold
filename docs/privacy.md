# Privacy

Settlement files contain order numbers. Pennytold treats them as private.

## The January check and the single shop

Everything is worked out in your browser. The page has no server to send anything to, and its security policy forbids requests (`connect-src 'none'`). A test opens the page, reads files with a marker in them, and fails if anything at all goes out after the page has loaded.

Nothing is kept unless you ask for it.

## An agency's clients

The agency view keeps its data in the browser of the agency's own computer, encrypted.

- Each client has a database of its own and a random key of its own. There is no shared table, so a forgotten filter can't show one client's figures to another.
- The client keys are locked with a key made from your passphrase (PBKDF2 with SHA-256, 600,000 rounds). The data is locked with AES-256-GCM.
- The passphrase isn't stored. If you lose it, the data can't be read any more. Keep the original files.
- When you delete a client, its key is deleted first and then its database. Browsers don't wipe a disk, so somebody with your passphrase and the skill to recover deleted blocks could still find both.
- A client can be open in one tab at a time. Locking in one tab locks all of them.
- Each client has a sealed list of its files. If one is missing or was changed, you are told. Somebody who can put back an old copy of the whole browser storage can't be noticed.
- No SKU or client name is written into the address, because browsers keep a history.

A client gets one file from you, the letter. It has no script in it, loads nothing, and they need no account.

If a file shares no product with the client it is added to, Pennytold asks whether it is the right client before you go on.

## What this doesn't protect against

Someone who sits at the unlocked computer, a harmful browser extension, or a passphrase that is easy to guess. Browsers may delete the storage of sites that are rarely visited, so keep the original files.
