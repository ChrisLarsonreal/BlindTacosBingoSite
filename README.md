# BlindTaco's Bingo Site

A static site with no build step: `index.html` (your boards, saved lists, new board form) and `board.html` (one board).

## Put it on GitHub Pages

1. Create a new GitHub repository and upload everything in this folder, keeping the `css` and `js` folders.
2. In the repository, open Settings, then Pages.
3. Under Build and deployment, choose "Deploy from a branch", pick `main` and `/ (root)`, and save.
4. After a minute your site is at `https://<your-username>.github.io/<repo-name>/`.

Cloudflare Pages and Netlify also work: drag the folder in and you are done.

## Where your data lives

Boards, lists and photos are saved in the browser you use, on that device only. They are not on GitHub and do not sync between your phone and PC. Clearing the site's data in your browser deletes them. To keep a copy or move to another device, open Settings and use "Download backup", then "Restore from backup" on the other one. Discord webhooks are left out of the backup file.

## Post to Discord

The "Post to Discord" button on a confirmed board sends a message and a picture of the board to a Discord channel through a webhook.

1. In Discord, open the channel's settings (gear icon), then Integrations, then Webhooks, then New Webhook.
2. Name it, check the channel, and click Copy Webhook URL.
3. On a board, click Post to Discord and paste the link. It is saved in that browser only, never in the site's files, so it is not exposed on GitHub.

A webhook is used instead of a bot token on purpose: everything on a GitHub Pages site is public, so a bot token placed in it could be stolen and abused. A webhook can post a message with a picture but can't do anything else. Each person who uses the site pastes their own link once per browser. If a webhook link ever leaks, delete it in Discord's Webhooks settings and make a new one.

The message is filled in for you with your name (from Settings), the square and the board. You can edit it before you post.

Each board has its own webhook. Pick it when you make the board, or change it under Board settings. Choosing another one in the post window only affects that post.

The picture has a title above the board with your name from Settings.

## Drafts

Previous and Next flip back through earlier layouts before you confirm. Confirm board takes two clicks because it locks the board. To give a draft the new items from a saved list, use Board settings.

## Swap one square

Tap a square and press "Swap this square" to replace just that one with a random item from the board's list that isn't already on it. It only works while the board is a draft, and not on the free space or a custom middle square. It doesn't count toward a reshuffle limit.

## Scoreboarder

On a confirmed board, "Copy /add" and "Copy /show" copy the Scoreboarder commands so you can paste them into Discord. The scoreboard and user are saved per board (change them under Board settings), and the points are your last points change.

## Changing the code

When you change a file in `css` or `js`, raise the `?v=` number after it in `index.html` and `board.html`, so browsers load the new version instead of an old saved copy.
