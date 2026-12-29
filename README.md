<p align="center"><img src="docs/images/banner.png" alt="Dubki on a laptop and a phone. Find any Instagram reel you saved. Just type what you remember." width="100%"></p>

<p align="center"><a href="../../releases/latest/download/Dubki-Setup.exe"><img src="docs/images/download.png" alt="Download for Windows" width="300"></a></p>

<p align="center">Windows 10 and 11 · Free · No Instagram login · English, Arabic and Urdu<br>
<a href="#watch-how-it-works">Video</a> · <a href="#install-it">Install</a> · <a href="#bring-in-your-reels">Bring in your reels</a> · <a href="#put-it-on-your-phone">Phone</a> · <a href="#questions">Questions</a> · <a href="#for-developers">For developers</a></p>

You saved a reel months ago. Now you need it, and you can't find it. Open Dubki, type `tired dinner` or `leaking tap`, and the right reel comes up.

<img src="docs/images/laptop.png" alt="Searching for tired dinner finds a reel called One-pan garlic pasta, with a card that says what it is and what it is for" width="100%">

- **Search by any word you remember**: what it showed, what it was for, or who posted it.
- **A card for each reel**, if you want: an AI on your PC watches it and writes what it is, what it's for, and which box it belongs in.
- **Private.** Your reels stay on your PC, unless you choose an online AI. There is no account and no server.
- **On your phone too**, with your laptop off and no internet.

*Dubki* (ڈبکی) is Urdu for a quick dip. The reels in these pictures are made up.

## Watch how it works

<img src="docs/images/how-to.gif" alt="How to use Dubki: download it, try the sample reels, get your saves from Instagram, then type what you remember to find a reel" width="100%">

85 seconds, with captions. The picture above has no sound. To hear the voice, [download the video](docs/dubki.mp4?raw=1). Voice by [ElevenLabs](https://elevenlabs.io).

## Install it

1. Press **[Download for Windows](../../releases/latest/download/Dubki-Setup.exe)** and open the file. It needs no administrator.
2. Windows may say that it does not know who made it, because Dubki is not signed yet. Press **More info**, then **Run anyway**.
3. Open **Dubki** from the Start menu. Press **Look around with 20 sample reels** to try it, or bring in your own.

That is all you need to search. The AI is extra, and you can add it later:

| You have | You can |
|---|---|
| Any Windows 10 or 11 PC | Search the captions of everything you saved |
| 16 GB of memory and 20 GB of free space | Also press **Get the AI**, which writes a card for each reel. An NVIDIA card with 8 GB makes it much faster |
| Only a phone, or a Mac | Use the [phone app](#put-it-on-your-phone) in the browser |

To remove Dubki, use Windows Settings, then **Apps**. It asks before it deletes your library.

## Bring in your reels

1. In Dubki, press **Use my Instagram export**. It shows each step with a picture, and opens Instagram's export page for you.
2. On that page, choose *Export to device*, only **Saved**, **All time**, and format **JSON**.
3. When Instagram emails you, download the zip and pick it in Dubki. You can search right away.
4. If you have the AI, press **Start reading**. It watches the reels one by one and writes the cards.

**Don't want to wait for the export?** Choose **Paste reel links** and paste links you copied in Instagram (**Share**, then **Copy link**). A whole chat with links in it works too. Nothing is added twice, so the export can still come later. To add more, open **Settings**, then **Bring in more reels**.

**Before you press Start reading:** this opens public reels without a login. [Instagram's rules](https://www.facebook.com/help/581066165581870) do not allow automatic collecting, even when logged out. It is your choice to use it.

## Put it on your phone

<img src="docs/images/phone.png" alt="The phone app: all reels, a search for leaking tap, and the card it finds" width="100%">

The phone app is the `phone-app` folder: plain files with none of your reels in them. A phone installs a web app only from an `https` address, so for now you have to host the folder once yourself, for example on GitHub Pages, Netlify or Cloudflare Pages.

1. Open its address on your phone. In Chrome, open the menu and choose **Add to Home screen**. On an iPhone, use Safari's Share button, then open Dubki from the Home Screen **before** you bring in your reels: it keeps them apart from Safari.
2. **Without a laptop:** press **Use my Instagram export** and pick the zip as it is.
3. **With cards from your laptop:** there, open **Settings**, then **Save the file for your phone**. Send yourself that file, and on the phone press **Open the file from my laptop**.

You can do both, and again later. The files hold your saved reels, so send them only to yourself. They are read on the phone and never uploaded.

## Questions

<details>
<summary><b>How long does the reading take?</b></summary>

It is slow on purpose: one reel about every 90 seconds, oldest first, so 500 reels take about 13 hours. It takes longer if many reels will not open, because each is tried up to 3 times. It runs only while the Dubki window is open, and carries on where it stopped. Keep the laptop plugged in and awake. While it waits, it writes cards from the captions of the reels it has not opened yet.

</details>

<details>
<summary><b>How big is the AI, and will my PC manage it?</b></summary>

With an NVIDIA graphics card about 16 GB arrives, without one about 10 GB. You can stop the download and carry on later. An NVIDIA card with 8 GB is best. Without one the AI is much slower, and it hears Arabic less well. For a smaller PC, choose `qwen3.5:4b` first, as shown in the next answer. That model is half the size, and its Urdu is weaker.

</details>

<details>
<summary><b>Can I use another AI, or my own API key?</b></summary>

Open **Settings** and look under **Which AI?**. Dubki tries your choice on a made-up picture before it uses it. Cards you already have stay as they are.

| Choice | Good for | Know this |
|---|---|---|
| **Dubki's AI** | Most people | Free and private |
| **My own AI on this PC** | Trying other models | Any [Ollama](https://ollama.com) model that can see pictures. Free and private |
| **My API key (online)** | A PC too weak for the AI | Pictures, captions and spoken words from your reels go to that company, and it charges you |

For an online AI you need its address, a model that can see pictures, and your key. It must use OpenAI's format, as OpenAI and OpenRouter do. Whisper still listens on your PC, so the sound is not sent, and the download is about 8 GB smaller. After 10 cards Dubki stops and asks, so you can check the cards and the price first. Windows keeps the key in its Credential Manager: it is never in your library, the logs or the phone file.

</details>

<details>
<summary><b>Something went wrong. What now?</b></summary>

| What you see | What to do |
|---|---|
| Many reels will not open | Instagram may be blocking your internet address for a while. Dubki rests for an hour by itself. Dubki updates its reel fetcher once a week. |
| "… is missing on this PC" | Press **Get the AI**. It brings back only what is missing. |
| Your online AI does not accept the key, or has no credit left | Put that right on the company's website, or paste a new key in **Settings**, then press **Try again**. No reel is lost. |
| A card is wrong | The AI makes mistakes, most of all with names, numbers and song lyrics. Search also looks in the caption and the speech, so the reel can still be found. |

Your library is in `%LOCALAPPDATA%\Dubki\data`. Copy that folder to back it up. (If you run Dubki from its code, it is the `data` folder there.)

</details>

<details>
<summary><b>Are there keyboard shortcuts?</b></summary>

Type any letter to search. <kbd>↑</kbd> <kbd>↓</kbd> move through the reels, <kbd>Enter</kbd> opens one in your normal browser, and <kbd>Esc</kbd> goes back to all of them.

</details>

## For developers

<details>
<summary><b>The folders, running it from the code, and the tests</b></summary>

```
engine/       the library, the reading step and the cards (Python)
laptop-app/   the window: maachis.pyw serves web/ to this PC only
phone-app/    the web app for the phone, with no build step
installer/    build.py makes dist/Dubki-Setup.exe (needs Python 3.12 and NSIS)
tests/        npm test (needs Node 22 or newer and Python)
docs/         the spec, and the pictures and video on this page
```

- To run it from the code, install Python 3.12 and run `powershell -ExecutionPolicy Bypass -File setup.ps1`. It puts Dubki on your Desktop.
- `python tests/made_up_export.py 1000 out.zip` makes an export with 1,000 made-up reels in Instagram's real format.
- `python tests/serve.py 5179 some-folder` opens the laptop app in a normal browser, with a library of its own.
- After changing `phone-app/`, run `npm run stamp`, so phones fetch the new version. `styles.css`, `art.js`, `dig.js`, `export.js`, `steps.js`, `search.js`, `reels.js` and the fonts are the same files in both apps.
- The app was called Maachis at first. The code still uses that name where a change would break what people already have: `maachis.pyw`, `data/maachis.db`, `MAACHIS_MODEL` and the phone file.
- All the drawings are our own, made in `art.js`.

</details>

## Licence

Our code is [MIT](LICENSE). Fetching reels is done by [Hikidashi](https://github.com/spanthetree/hikidashi), a separate project that is free **for noncommercial use only**. It is not included here: **Get the AI** downloads it. Without the AI, nothing of it is used. See [NOTICE.md](NOTICE.md).
