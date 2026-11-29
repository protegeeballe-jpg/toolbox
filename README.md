# Toolbox

A lightweight local toolbox with browser-based tools and a small Node.js server for YouTube audio conversion.

## Run the toolbox

1. Install Node.js 18 or later.
2. Install **yt-dlp** and **FFmpeg** (including the `libmp3lame` MP3 encoder) and make sure both commands are available on your PATH.
3. From the repository folder, run:

   ```bash
   node server/server.js
   ```

4. Open [http://localhost:3000](http://localhost:3000).

The server binds to `127.0.0.1` and is intended for local use. It has no npm package dependencies. Keep yt-dlp current with `yt-dlp -U` because YouTube changes its delivery formats periodically.

## Tools

### Whisper Transcriber

- Uses Transformers.js and the `onnx-community/whisper-large-v3-turbo` model by default.
- WebGPU uses a Q8 encoder and Q4F16 decoder (about 840 MB of ONNX weights). The WASM fallback uses Q8 weights (about 1.1 GB).
- `whisper-small` is available as a lighter alternative (about 250 MB of ONNX weights).
- The model is downloaded on first use and cached by the browser. The app requests persistent browser storage, but the browser can still clear cached data. Keep using the same browser and site origin to reuse the cache.
- The first model download still requires a reliable internet connection. After the model and runtime files are cached, audio processing runs locally in the browser.
- Audio up to the Transcriber's existing two-hour processing window is supported. Speed and accuracy depend on the selected model and the computer's CPU/GPU and available memory.

### YouTube → MP3

- Uses yt-dlp to retrieve the best available audio and FFmpeg/libmp3lame to encode MP3.
- Supports 128, 192, 256 and 320 kbps output, with a 70-minute maximum.
- A recent video metadata lookup is reused for the conversion that follows it, and yt-dlp can fetch fragmented streams concurrently.
- Conversion time depends on video length, source availability, internet speed and CPU performance. A 15–30 second completion time cannot be guaranteed for every video or connection.
- MP3 re-encoding cannot restore audio detail that was not present in the source.

### Bible DB3 → JSON

- Select a SQLite `.db3` / `.sqlite` file using the schema in the supplied converter.
- Exports rows from `bcv`, `book` and `content` as JSON objects with `book`, `chapter`, `verse` and `text` fields.
- SQL.js is loaded from cdnjs the first time this tool is used; the initial engine load requires internet access.

### Text Translator

- Uses a user-initiated external link to the official Google Translate website; Toolbox does not call an unofficial endpoint or Google translation API.
- Select a source and target language from the Toolbox list, or choose additional languages directly on Google Translate.
- The text is sent to Google only when the user acknowledges the disclosure and clicks **Open Google Translate**. The text is included in the destination URL, so it may also appear in the browser's address/history.
- Google Translate opens in a separate tab. The user copies the translated result from Google and pastes it back into Toolbox; the app does not scrape, embed, or automatically retrieve Google's page content.
- Google’s Terms of Service and Privacy Policy apply to the text submitted to Google. Do not submit passwords, personal identifiers, confidential information, or text that you do not have the right to share. Use by children should be guided by a parent or guardian.
- Toolbox is independent and is not affiliated with or endorsed by Google. Google's language support, limits, quality and availability may change.


## Notes

This project is designed to run locally in a browser. It does not promise cloud hosting, unlimited translation, instant conversion, or permanent retention of browser-cached models.
