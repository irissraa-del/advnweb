# ADVN Studio Builder

On this Mac, open **ADVN Studio Builder** from Finder → Applications. The app
starts the local editor and opens http://localhost:4190/ in your default browser.
It uses this project folder for the site and your saved drafts. If you move the
project, run `builder/macos/build-launcher.sh "$HOME/Applications"` from its new
location to rebuild the launcher.

You can also double-click **Start ADVN Builder.command** or run
`node builder/server.mjs` in the ADVN repository with Node.js 20 or later.

- Choose a page from the Page menu. Click a section to bring up its canvas toolbar.
  Double-click text to edit it in place. Enter saves the edit, Shift+Enter adds a
  line break, and Escape cancels it.
- Drag a section by its canvas handle or from Layers. Style has Move up and
  Move down for keyboard and touch. Hide section is reversible.
- Open Add to drag a block onto the page or click it to insert. The plus button
  in a section’s toolbar inserts after that section.
- Use Replace to choose existing media or upload an image or video. Settings has
  the full list of content fields, including links and alt text. Use Preview to
  try the site's navigation and project viewers.
- Use Style for section colors, spacing and alignment. The home hero and image
  wall also have a Scroll length control. Site styles and Page SEO have separate
  panels.
- Drafts and uploads are saved in this checkout's ignored `.advn-builder/`
  directory. Toolbar Undo and Redo work during the current editor session.
- Export website downloads a ZIP containing the edited `dist/`, the existing
  Vercel API code and Vercel configuration. Copying exported files into a Git
  repository or deploying them is a separate step. The ZIP has no credentials.
  An exported contact form uses the destination Vercel project's existing
  `RESEND_API_KEY`. Forms are disabled in the editor preview.

Set `ADVN_BUILDER_PORT` to change the default port. The editor listens on loopback
and is separate from the website's static preview.
