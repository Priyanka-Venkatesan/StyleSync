# StyleSync (first version)

AI styling and wardrobe assistant using Sarvam AI. Needs Node.js 18 or newer. No packages to install.

## Run on Windows (PowerShell)

```powershell
cd path\to\stylesync
# prints "set" or "not set" without showing the key
if ($env:SARVAM_API_KEY) { "set" } else { "not set" }
node server.js
```

Then open http://localhost:3000

If it says "not set":
- For this window only: `$env:SARVAM_API_KEY = "your-key"`
- If you saved it with `setx` or in System settings, open a **new** PowerShell window.

Never put the key in a file in this folder or share it.

## Settings (optional environment variables)

| Name | Default | Use |
|---|---|---|
| SARVAM_MODEL | gemma4 | Any Sarvam model that accepts images |
| PORT | 3000 | Local port |

## Layout

- `server.js`: local web server and API routes
- `lib/sarvam.js`: Sarvam client
- `lib/stylist.js`: outfit prompts and checks on AI answers
- `lib/chat.js`: chatbot prompt and reply handling
- `public/`: screens, styles, browser storage

## What works

Photo analysis, three looks with reasons, occasion, style and budget, wardrobe with owned items first, chatbot on every screen with store search links (closing it clears the chat), saved looks, recent sessions.

## Limits of this version

- Shop the Look opens searches on Amazon, Flipkart and Myntra. It does not show product photos or prices.
  The budget is added to the Amazon and Flipkart search words but is not a strict filter; Myntra gets no budget.
- Wardrobe and saved looks live in one browser. Clearing site data removes them.
- No sign-in. It runs on your computer only. Add accounts and rate limits before hosting it.
- Photos you upload are sent to Sarvam for analysis.

## Next steps

1. Live products from an authorised feed (retailer affiliate or partner API).
2. Database and accounts.
3. Editing of detected attributes.
