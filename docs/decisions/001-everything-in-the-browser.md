# 1. Everything runs in the browser

Settlement files hold order numbers and the whole income of a business. The easiest way to keep them safe is never to have them. So Pennytold has no server. Files are read, worked out and, for agencies, stored encrypted on the user's own computer.

This costs something. Two people in one agency can't look at the same client at the same moment; they have to pass on the original files. A lost passphrase can't be reset. Both are written on the page where it matters.

A shared version would need a server that keeps ciphertext only. The vault already encrypts each client with its own key, so that step stays open.
