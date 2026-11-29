# Toolbox

A lightweight local toolbox with browser-based tools. The tools are designed to keep the workflow simple while processing files locally wherever possible.
## Tools

### YouTube → MP3

- Paste a YouTube link and select **Convert to MP3**. The converter uses 320 kbps MP3 output and a 70-minute maximum.
- The local Node server runs yt-dlp and FFmpeg. The server prints the installed versions when it starts.
- If conversion reports an HTTP 404 from YouTube, update yt-dlp, stop and restart the Toolbox server, inspect the video again, then retry. For the standalone executable use `yt-dlp -U`; for a Python installation use `python -m pip install -U "yt-dlp[default]"`.
- If the MP3 endpoint itself returns 404, the browser is talking to an older local server. Update the Toolbox files and restart using `node server/server.js`.

### Bible DB3 → JSON

- Select a Bible SQLite database and convert it to a JSON list of `{ book, chapter, verse, text }` records.
- The converter checks the required schema and rejects malformed records rather than silently exporting partial or invalid verse data.
- SQL.js is downloaded from cdnjs on first use; an internet connection is required for that initial load.

### Text Translator

- Enter text, choose the source and target languages, acknowledge the disclosure checkbox, then select **Translate with Google**.
- Google Translate opens in a new tab and displays the result there. Toolbox does not need a second translation-output box and does not embed or retrieve Google's results.

### Browser Transcriber

- Whisper runs locally in a browser worker after its model weights are downloaded and cached.
- WebGPU is used when available, with WASM as a compatibility fallback. Large models require substantial memory; performance depends on the device and browser.
- Language detection is an estimate, not a calibrated probability. Review the transcript and language selection for important recordings.

## Notes

This project is designed to run locally in a browser. It does not promise cloud hosting, unlimited translation, instant conversion, or permanent retention of browser-cached models.
