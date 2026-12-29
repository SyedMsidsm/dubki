# Dubki: spec

Written 27 December 2026, before the build.

## Goal

Find any of 500+ saved Instagram reels fast by typing what you remember, in English, Arabic or Urdu. It works on the laptop, and on an Android phone with the PC off. Share it as open source.

## Parts

| Part | What it does | Licence |
|---|---|---|
| `laptop-app/` | The window: search, import, progress, export for the phone | MIT (ours) |
| `engine/` | Stores the library, opens reels slowly, writes the cards | MIT (ours) |
| `phone-app/` | Installable web app that searches a copy of the cards, offline | MIT (ours) |
| `hikidashi/` | Fetches one reel at a time. A separate download at commit `1e467d1`, not in this repo | PolyForm Noncommercial (theirs) |

## Decisions made for the build

1. **Hikidashi runs as a separate program with no server.** `engine/hikidashi_bridge.py` starts in its own process and calls Hikidashi's fetcher. (The export is read by our own `export.js`, the same file in both apps.) This meets the safety settings in the handoff in the strictest way: no port is opened (so there is nothing to put a password on), nothing is fetched automatically, and the five vulnerable packages are never installed, because only Hikidashi's server uses them. Its own database is a temporary one, thrown away after each call.
2. **Hikidashi needs `fcntl`, which Windows lacks.** `engine/compat/fcntl.py` is a small stand-in of ours, so Hikidashi's own files stay unchanged and Docker is not needed.
3. **Its speech, on-screen text and sorting steps are not used.** They are English-only and have no "what it's for" line. Ours use Whisper large-v3 (speech) and Gemma 4 (`gemma4:e4b-it-qat`) in Ollama (on-screen text and the card). It wrote better Urdu than the smaller Qwen 3.5 in a side-by-side try. The two take turns on the graphics card. Everything runs on this PC, unless the user chooses an online AI (11).
4. **Urdu speech has its own model.** Whisper large-v3 says which language it is. When that is Urdu, or Hindi, which sounds the same and which the user reads as Urdu, `urdu-whisper-turbo` writes it down. In its maker's benchmark it got 13% of Urdu words wrong where Whisper large-v3 got 24%, and with English mixed in 15% against 47%. Its maker shares no file our speech library can read, so `engine/urdu.py` converts it once.
5. **The work runs while the Dubki window is open.** Closing the window pauses it, and opening it again carries on. The step in hand gets 20 seconds to finish.
6. **Slow means one reel about every 90 seconds** (60 to 120, at random). While it waits, it writes cards from the captions of reels it has not opened yet, so every reel is useful early.
7. **If Instagram refuses 4 reels in a row, it rests for an hour.** Private reels and second tries do not count. Each refused reel gets a card from its caption and is tried again later, up to 3 times.
8. **Videos are deleted after they are read.** Only the words are kept.
9. **The library is in `data/`**, which git ignores.
10. **Boxes (groups) are made by the AI, up to 14, and then "Other".** It reuses a box when one fits.
11. **The user can choose the AI that writes the cards:** ours, another Ollama model, or an online one with their own key (`engine/online.py`, OpenAI's format). Speech always stays on this PC. The key is in Windows Credential Manager, tied to one address, and is never sent on to another. An online AI stops after 10 cards and asks, and it writes no early cards from captions, because each one costs money. Ollama's own online models are refused under "on this PC".

## What must be true when it is done

### Import
- I1. Pick a zip or a folder on a clear screen. Read reels with caption, creator, date and hashtags.
- I2. Arabic, Urdu and emoji are right, including Instagram's double-encoded text.
- I3. Importing again adds only new reels. Cards already written, and names already changed, stay.
- I4. A plain message for: not a zip, a damaged zip, an HTML export, an export without Saved, and damaged JSON.
- I5. Every imported reel can be searched at once by caption, before the AI has read it.

- I6. Reel links can be pasted, alone or inside other text. An export brought in later adds only the missing reels and fills in the dates. (Added after the build.)

### Understanding
- U1. Oldest saves first, one at a time, with the delay above. No Instagram login or cookies.
- U2. Stop and carry on at any time without losing finished cards. Closing the window never leaves work running.
- U3. One card from caption, hashtags, speech and on-screen text: title, "What it is", "What it's for", its own words when not English, search words in English, Arabic and Urdu, and a box.
- U4. A reel that will not open still gets a card from its caption, and says so.
- U5. A box can be renamed. The name survives restarts, new imports and the export to the phone.
- U6. A missing tool (Hikidashi, Ollama, the model, ffmpeg) is named in a plain message, and **Get the AI** downloads what is missing, shows how far it is, and carries on after a stop. (Added with the installer.)

### Laptop app
- L1. The approved look and animations, running on the real library.
- L2. Import, progress, stop, carry on and errors, in the same design.
- L3. Samples only as a clearly marked demo.
- L4. The Desktop shortcut still works.
- L5. Reels open in the normal browser, not in the app window.
- L6. A search over 1,000 reels takes under 50 ms.
- L7. Only this laptop can reach it. Other websites cannot call it.

### Phone app
- P1. The same retro look, logo and animations, fitted to a phone.
- P2. Loads the file the laptop exports, or Instagram's own export, joins it with what is there, keeps it on the phone, and works with no internet after the first visit.
- P3. Loading a newer file replaces the cards and keeps names changed on the phone.
- P4. A wrong file gets a plain message and leaves the old cards alone.
- P5. Installable. Fonts are bundled.

### Everywhere
- E1. Reduced motion is honoured, and nothing needs the internet except opening reels.
- E2. README, tests, MIT licence for our code, and notices for other people's work.
- E3. No personal data, browser profile, model or secret in git.

## Not included

Moving a reel to another box by hand, thumbnails, and hosting the phone app.
