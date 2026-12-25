# Using the workbench where e-Office runs

The Secretariat Instructions 2021 (Appendix G, para 25) say the computer running e-Office shall not
be connected with the internet. Get approval from Finance Division IT before putting either copy
below on such a computer or on the government intranet. Neither copy has been approved.

## Offline copy (one file)

`make offline` writes `apps/web/dist-offline/cf-workbench-offline.html`. Open it in the browser.
It needs no server, installation or network.

- It does not update itself. The date it was made is shown at the top; replace the file when the data changes.
- Saved documents stay in that browser, without encryption. Some browsers let any page opened from a
  file read them. Add only public or unclassified material.
- Tested only in Chromium. Test it on the browser actually used before relying on it.

## Intranet copy

`make intranet` writes `apps/web/cf-workbench-intranet.zip`. Unpack it into any folder of a web server.

- Use HTTPS. Without it, browsers switch off the encrypted backup and the installable offline mode.
- There is no login, server code or database. Each user's documents stay in their own browser.
- Someone must own updates: the figures and documents are as of the day the package was made.
