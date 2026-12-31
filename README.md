# Twenty Sunsets: An Island Survival Game

You're stranded on a deserted island. Can you last twenty sunsets?

This is the phone version of our family's board game, for 2 to 4 players. We made up the game, wrote the rules, and are learning how to turn it into a real app.

## How to play

Each day, every player takes a turn:

1. **Roll** the die 2 times to collect wood, rock, fish or coconuts.
2. **Build** up to 2 things, like a Shelter or a Water Collector.
3. **Draw** an event card. Watch out for monkeys!
4. **Eat and drink.** Use 1 fish and 1 coconut, or make soup.

Stay alive until the end of Day 20 to win. Survive with a Signal Fire and you're a top winner. If you run out of hearts, you become a ghost, with blessings and curses to use on the survivors.

## What works now

- Real rooms for 2 to 4 friends, each on their own phone
- The full game with all 62 event cards
- Ghosts, magic and the fish race
- A practice game with pretend friends

## What's next

- [x] The rules in their own file, with tests, so a server can be the referee
- [x] The server that runs the rooms
- [x] Real rooms, so friends can play on their own phones
- [x] Only people with the room code can ask to join, and the room maker lets them in
- [x] A 2-minute turn timer with an "Are you still there?" warning
- [x] No chat, and no playing with strangers
- [x] A limit on how many rooms one home can make in a minute
- [ ] Block bad words in names

## What's in this folder

| Folder or file | What it is |
|---|---|
| `public/rules.js` | The referee: every rule and all 62 cards |
| `public/bots.js` | How the pretend friends decide what to do |
| `public/online.js` | The phone line to the server |
| `public/index.html` | The screens: what you see and tap |
| `server/room.js` | One room: who is in it, whose turn it is, and the turn timer |
| `server/worker.js` | The server: sends messages between the phones and the rooms |
| `test/` | Tests for the rules, the rooms and the server |
| `wrangler.jsonc` | Tells Cloudflare how to run it all |
| `.github/workflows/deploy.yml` | The robot helper that runs the tests and puts new versions online |
| `public/art/` | All the pictures |
| `public/fonts/` | The letter style (Fira Sans Condensed, a free font) |
| `public/manifest.json` and icons | Lets you put the game on a phone's home screen |

## Try it on a computer

To practice with pretend friends, open `public/index.html` in a browser. There's nothing to install.

To try real rooms, install [Node.js](https://nodejs.org), then run `npm install` and `npm run dev`.

## Check the rules

If you have [Node.js](https://nodejs.org), run this in the project's folder:

```
npm test
```

To test the real server too, run `npm install` once, then `npm run test:server`.

The tests check things like "a Fence stops the monkeys" and plays 2,000 games by itself to look for mistakes.

## Words we learned

- **Repo:** a project's folder, kept safely online
- **Commit:** a save point with a note about what changed
- **Deploy:** put the newest version on the internet
- **Server:** the computer that sends out the files
- **Referee (or "authoritative server"):** the one copy of the game everybody trusts
- **WebSocket:** a phone line between your phone and the server that stays open
- **Test:** code that checks other code
- **Branch:** a copy where you can try changes safely
- **CI/CD:** a robot helper that tests every change, then deploys it if the tests pass
- **Secret:** a password for robots, kept locked up in GitHub's settings and never in the code
- **Pull request:** asking to add your branch's changes to the real version
