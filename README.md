# Etch PDF

Native Apple Pencil markup for Obsidian PDFs and images.

Etch PDF is a fork of [Etch](https://github.com/nickarrow/etch) by Nick
Aretakis with four differences.

- The size at which Preview gives way to the Files viewer is yours to set,
  and there is none until you set it. The original sends any file of 4 MB or
  more to the Files viewer even when Preview is chosen, because Preview has
  lost markup on long PDFs. Here the "Size limit for Preview" setting holds
  that line. With no limit every file goes where the route says, which
  leaves that risk with you; see Settings and Limitations.
- A file is handed off whichever way its name is stored. Obsidian shows a
  name with composed accents and ordinary spaces, while the disk may hold the
  accents as separate marks, or a no-break space. Vietnamese names and files
  that came from a Mac are often stored that way. The original declines such
  a file with "The resolved location does not point at ...".
- A setting, off by default, closes the file in Obsidian once it has been
  handed off. In the original the file always stays open. See Settings.
- A setting, off by default, hands a PDF off as soon as it is opened, and a
  bolt in each tab's header turns that setting on and off. In the original a
  handoff always starts with a tap. See Settings.

Everything else below is upstream's description of Etch 0.2.0. The plugin has
its own id, `etch-pdf`, so it installs beside Etch; keep only one of the two
enabled, or every PDF gets two pencils.

One tap opens a vault PDF or image for Apple Pencil markup. Draw with the
Pencil, tap the check mark, and the ink is in the same vault file: visible
everywhere the file appears, and it travels with the file when it syncs or
moves.

## Limitations

- iPad only. On iPhone and desktop the plugin loads inert and its commands
  stay hidden.
- Requires iPadOS 26 and Obsidian 1.13.4 or later. Tested on iPadOS 26.5.2
  with Obsidian 1.13.4. Etch rests on undocumented iPadOS behavior, so each
  new iPadOS major is unverified until it has been re-checked.
- Local vaults only ("On My iPad"). Files anywhere else, including iCloud
  Drive vaults, are declined with a notice.
- Apple's Preview app can lose Pencil markup on long PDFs, and this fork
  keeps large files away from it only once you set a size limit. On an iPad
  Pro running iPadOS 26.5.2,
  upstream saw an 18 MB and a 243 MB document, both several hundred pages,
  keep their markup through the Files viewer every time and lose it through
  Preview every time. The original Etch therefore sends any file of 4 MB or
  more to the Files viewer even when Preview is the chosen route. Etch PDF
  leaves that line to the "Size limit for Preview" setting, which starts at
  no limit: until you set one, every file goes to Preview when Preview is
  the route, whatever its size. When you mark up a long PDF through Preview,
  check that the ink is there when you return, and set a limit below the
  size of the documents where it is not. The Files viewer is still the
  default route.
- Apple Preview must be installed for the Preview route; iPadOS allows
  deleting it, per Apple's documentation. What happens if Preview is absent is
  unverified.
- PDF, PNG, JPG, and JPEG files. Other formats are left alone. HEIC and TIFF
  are not formats Obsidian displays, so they are out of reach. SVG is excluded
  for good, since it is text and what a markup tool writes back into one is
  unverified.
- The command works on an open file, so the mobile toolbar is not a usable
  place for it: Obsidian 1.13.4 does not show that toolbar over a PDF view.
  Use the pencil icon, the file menu, or the command palette.
- Buttons on files embedded inside a note are not in this release.
- In the Files viewer, markup saves when you tap the check mark. Leaving
  without that tap leaves the file unchanged until you return and tap it
  (observed on iPadOS 26.5.2 with Obsidian 1.13.4).

## Why a handoff

Drawing tools inside Obsidian work on a canvas in the webview, and the
webview is the boundary: PencilKit, the ink framework behind Apple's own
apps, is native UIKit, and no plugin can ship it. Etch gets PencilKit by
handing the file to a viewer that has it. Obsidian keeps the vault, iPadOS
brings the Pencil, and the markup lands in the PDF as ordinary annotations
that later sessions can re-edit or erase. Strokes on an image were also
re-editable in a later session on iPadOS 26.5.2, which is an observation
rather than a promise: how Preview stores them is unverified, and Etch does
not depend on it.

## How it works

Etch is only the bridge. A tap resolves the file's absolute on-disk path
from Obsidian's public API, validates it, percent-encodes it into a URL, and
navigates exactly once; iPadOS then opens the document in the Files viewer
(`shareddocuments://`, the default route) or in Preview (`file://`). Etch makes
no internal Obsidian API calls: both routes are ordinary web navigation, and
the path is parsed from what a public API returns. One disclosure applies:
how iPadOS handles these URLs from an app webview is undocumented behavior
with no API contract. If the OS or Obsidian ever changes any of this, Etch
shows an error notice and stays put; it never navigates on a path it could
not validate. In-place writes were established with hash-verified device
evidence; see `docs/spike/FINDINGS.md`.

## Usage

Three ways to start, all equivalent:

- tap the pencil icon on an open PDF or image,
- choose "Mark up with Pencil" from the file's long-press menu,
- run the "Mark up with Pencil" command from the command palette.

With the "Hand off on open" setting on, opening a PDF is a fourth: the handoff
starts by itself. The bolt in each tab's header switches that setting, so you
can choose while reading a note whether the PDF you are about to open stays in
Obsidian or goes to markup. See Settings.

The file opens in the Files viewer. Tap Markup, draw with the Pencil, then tap
the check mark, which is what saves. Switch back to Obsidian and the ink is in
the file. That viewer also offers "Open in Preview", which is worth avoiding
for the reason in Limitations.

On the Preview route instead, draw with the Pencil and switch back to
Obsidian; there is nothing to tap, and Preview writes the file about half a
second after you leave it (observed on iPadOS 26.5.2). With a size limit set,
a file over it opens in the Files viewer instead; with none, Preview is the
route for a file of any size.

After a markup, the PDF view and any
embeds of it refresh on their own (observed on iPadOS 26.5.2 with Obsidian
1.13.4; see `docs/spike/FINDINGS.md`). Images need help with that: Obsidian
keeps serving the picture it already cached, so Etch gives a changed image a
fresh address wherever it is drawn, which brings the new ink into view
without restarting the app (mechanism established on iPadOS 26.5.2; see
session 6 in `docs/spike/FINDINGS.md`). If Obsidian restarts while you are
away, Etch re-checks the file on the next launch and shows a notice if the
markup landed.

## Settings

- Handoff route. "Files viewer (default)" opens the file in the Files viewer,
  where Markup is one tap and the check mark saves. "Preview" opens it
  directly in Preview, which saves without a tap; Limitations has what
  Preview can do to long PDFs, and the size limit below can keep those out
  of it. If one route ever stops working after an OS update, the other is
  the fallback.
- Size limit for Preview. A number of megabytes, counted the way the Files
  app counts them, a million bytes each. With the Preview route, a file
  larger than the limit opens in the Files viewer instead, where the check
  mark saves; PDFs and images alike. 0, the default, means no limit, and an
  empty field is read as 0. The original Etch draws this line at 4 MB. A
  file whose size Obsidian cannot tell counts as over the limit. The Files
  viewer route is never affected, and no notice is shown when the limit
  applies. The field saves when you leave it, press Return or close
  Settings. Checked in Obsidian 1.16.2 on a Mac in tablet layout; not yet on
  an iPad.
- Hand off on open. Off by default, and then a handoff starts only with a
  tap, as in the original. When on, a PDF is handed off as soon as you open
  it, on the route chosen above: from the file list, from a link in a note,
  in a new tab, or by going back to it in a tab's history. A PDF that a tab
  already shows is not handed off again when you switch to that tab, split
  it or restart Obsidian, and tapping a PDF that is already in front opens
  nothing new; the pencil hands it off in all of those cases. Images, notes
  with a PDF embedded in them and cards on a canvas are not handed off this
  way. A PDF opened in a tab behind the one in front, or passed over with
  the arrow keys in the file list, is handed off when you first move to its
  tab. With "Close file after handoff" also on, the tab the PDF opened in
  closes, so a note whose link you tapped goes with it. Checked in Obsidian
  1.15.1 on a Mac in tablet layout, and reported working on an iPad on
  2026-12-10.
- The bolt in a tab's header. Every tab in the main area carries a bolt, to
  the left of the pencil and the "more" button. A tap on it turns "Hand off
  on open" on or off; it is the same setting as the one above, and the two
  always agree. Struck through, the setting is off and PDFs open in
  Obsidian. In the accent colour, it is on and PDFs are handed off as they
  open. A short notice says which at each tap. The bolt changes what the
  next PDF you open does: a PDF already in front stays where it is, and the
  pencil hands that one off. Checked in Obsidian 1.15.1 on a Mac in tablet
  layout, and reported working on an iPad on 2026-12-10.
- Close file after handoff. Off by default, and then the file stays open in
  Obsidian, as it does in the original. When on, every tab showing the file
  closes as the file opens for markup, tabs in the background included. A
  tab closes whole: a note the file was opened from, in that same tab,
  closes with it, and if the file was the only tab an empty one is left.
  Nothing closes when a handoff is declined. Checked in Obsidian 1.15.1 on
  a Mac in tablet layout, and reported working on an iPad on 2026-12-08.
- Debug logging. Writes a verbose log to the plugin folder and enables the
  "Verify last handoff" command, which re-hashes the last handed-off file
  and reports whether its content changed. When off, errors go to the
  console only. Verification reads the whole file to hash it, so on a very
  large file it can be unavailable; the handoff still happens, and a notice
  says the check was skipped.

## Data safety

Etch hands the viewer the real vault file, and the viewer rewrites it in
place. Obsidian's File Recovery does not snapshot binary attachments, so keep
your own backup of any file you cannot afford to lose. This matters more for an
image than for a PDF: PDF ink arrives as annotation objects a later session
can erase, while an image comes back as a new picture. Your markup never
lives in Etch: it is written into the file itself, readable in any app that
opens that format, so uninstalling Etch loses nothing. Etch itself only reads
your files: verification hashes bytes, and its settings and debug log live
in the plugin's own folder. Etch makes no network requests, which is
verifiable in the source.

## Install

Etch PDF is not in the community plugin directory.

- BRAT: install the BRAT community plugin and add `Tien3991/etch_pdf` as a
  beta plugin. BRAT installs the highest version published, release or
  pre-release.
- Manual: copy `main.js`, `manifest.json`, and `styles.css` from a release
  into `<vault>/.obsidian/plugins/etch-pdf/`, then enable Etch PDF under
  community plugins.

If the original Etch is installed, disable it while Etch PDF is enabled.

## License

0BSD. See `LICENSE`.
