# Toolbox

A lightweight local toolbox with browser-based tools
## Tools

### YouTube → MP3 troubleshooting

- The local Node server runs yt-dlp and FFmpeg. The server prints the installed versions when it starts.
- If conversion reports an HTTP 404 from YouTube, update yt-dlp, stop and restart the Toolbox server, inspect the video again, then retry. For the standalone executable use `yt-dlp -U`; for a Python installation use `python -m pip install -U "yt-dlp[default]"`.
- If the MP3 endpoint itself returns 404, the browser is talking to an older local server. Update the Toolbox files and restart using `node server/server.js`.

### Text Translator

- Enter text, choose the source and target languages, acknowledge the disclosure checkbox, then select **Translate with Google**.
- Google Translate opens in a new tab and displays the result there. Toolbox does not need a second translation-output box and does not embed or retrieve Google's results.

## Notes

This project is designed to run locally in a browser. It does not promise cloud hosting, unlimited translation, instant conversion, or permanent retention of browser-cached models.
